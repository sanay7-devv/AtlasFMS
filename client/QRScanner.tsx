import { useRef, useState, useEffect, type ChangeEvent } from 'react';
import jsQR from 'jsqr';

type BarcodeDetectorLike = {
  detect: (source: ImageBitmap | HTMLImageElement | HTMLCanvasElement) => Promise<{ rawValue?: string }[]>;
};
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const idleLabels = {
  coupon: 'Scan a QR coupon',
  pass: 'Scan an entry pass',
  vendor: 'Scan a vendor payment QR',
} as const;

type LoadedImage = {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  close: () => void;
};

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => bitmap.close(),
        };
      } catch {
        // Fall through to HTMLImageElement loader.
      }
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function drawAndScan(
  image: LoadedImage,
  maxSide: number,
  options?: { padRatio?: number; cropCenter?: number; contrast?: boolean },
): string | null {
  const cropRatio = options?.cropCenter ?? 1;
  const srcSide = Math.min(image.width, image.height);
  const sx = cropRatio < 1 ? Math.max(0, Math.round((image.width - srcSide * cropRatio) / 2)) : 0;
  const sy = cropRatio < 1 ? Math.max(0, Math.round((image.height - srcSide * cropRatio) / 2)) : 0;
  const sw = cropRatio < 1 ? Math.max(1, Math.round(srcSide * cropRatio)) : image.width;
  const sh = cropRatio < 1 ? Math.max(1, Math.round(srcSide * cropRatio)) : image.height;

  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const pad = Math.max(0, Math.round(Math.max(dw, dh) * (options?.padRatio ?? 0.08)));

  const canvas = document.createElement('canvas');
  canvas.width = dw + pad * 2;
  canvas.height = dh + pad * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Fill with white first so transparent PNGs and tightly cropped screenshots keep a valid quiet zone.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image.source, sx, sy, sw, sh, pad, pad, dw, dh);

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (options?.contrast) {
    const data = pixels.data;
    let sum = 0;
    const count = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    }
    const avg = count > 0 ? sum / count : 128;
    const threshold = Math.min(200, Math.max(70, avg * 0.92));
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
      const v = lum >= threshold ? 255 : 0;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }

  const qr = jsQR(pixels.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
  return qr?.data ?? null;
}

async function decodeImageQR(file: File): Promise<string> {
  const image = await loadImage(file);
  try {
    // 1. Prefer native BarcodeDetector when available (stronger on angled/blurry mobile photos).
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (Detector) {
      try {
        const detector = new Detector({ formats: ['qr_code'] });
        const found = await detector.detect(image.source);
        const raw = found.find(item => typeof item.rawValue === 'string' && item.rawValue.trim())?.rawValue;
        if (raw) return raw;
      } catch {
        // Fall through to jsQR multi-pass decoding.
      }
    }

    // 2. Multi-pass jsQR with white background, quiet-zone padding, scaling, contrast, and center crop.
    const passes: Array<[number, { padRatio?: number; cropCenter?: number; contrast?: boolean }]> = [
      [1200, { padRatio: 0.08 }],
      [800, { padRatio: 0.1, contrast: true }],
      [1600, { padRatio: 0.06 }],
      [1000, { padRatio: 0.08, cropCenter: 0.7 }],
      [900, { padRatio: 0.1, cropCenter: 0.7, contrast: true }],
    ];
    for (const [maxSide, opts] of passes) {
      const value = drawAndScan(image, maxSide, opts);
      if (value) return value;
    }

    throw new Error('NO_QR_FOUND');
  } finally {
    image.close();
  }
}

export function QRScanner({
  onCode,
  disabled = false,
  kind = 'coupon',
}: {
  onCode: (text: string) => void;
  disabled?: boolean;
  kind?: 'coupon' | 'pass' | 'vendor';
}) {
  const [active, setActive] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const epoch = useRef(0);
  const frame = useRef(0);
  const callback = useRef(onCode);
  callback.current = onCode;

  function release() {
    epoch.current++;
    cancelAnimationFrame(frame.current);
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }

  function stop() {
    release();
    setActive(false);
  }

  useEffect(() => () => release(), []);

  function decoded(code: string) {
    stop();
    setError('');
    callback.current(code);
  }

  async function start() {
    stop();
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera requires HTTPS or localhost. Use image upload or manual entry.');
      return;
    }
    const attempt = ++epoch.current;
    setActive(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (epoch.current !== attempt) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = media;
      const player = video.current;
      if (!player) {
        stop();
        return;
      }
      player.srcObject = media;
      await player.play();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable');
      let last = 0;
      const tick = (time: number) => {
        if (epoch.current !== attempt) return;
        if (time - last > 120 && player.readyState >= 2 && player.videoWidth) {
          last = time;
          const width = Math.min(player.videoWidth, 640);
          const height = Math.round((player.videoHeight * width) / player.videoWidth);
          canvas.width = width;
          canvas.height = height;
          ctx.drawImage(player, 0, 0, width, height);
          const pixels = ctx.getImageData(0, 0, width, height);
          const qr = jsQR(pixels.data, width, height, { inversionAttempts: 'attemptBoth' });
          if (qr) {
            decoded(qr.data);
            return;
          }
        }
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } catch {
      if (epoch.current !== attempt) return;
      stop();
      setError('Camera unavailable or permission denied. Use image upload or manual entry.');
    }
  }

  async function fromImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stop();
    setError('');
    if (file.size > 8 * 1024 * 1024) {
      setError('Choose an image smaller than 8 MB.');
      return;
    }
    const attempt = epoch.current;
    setDecoding(true);
    try {
      const value = await decodeImageQR(file);
      if (epoch.current === attempt) decoded(value);
    } catch (err) {
      if (epoch.current !== attempt) return;
      const code = err instanceof Error ? err.message : '';
      if (code === 'IMAGE_DECODE_FAILED') {
        setError('Could not open that image format. Try a PNG or JPG screenshot, or paste the code manually.');
      } else {
        setError('No readable QR code found in that image. Try a clearer, well-lit screenshot or paste the code manually.');
      }
    } finally {
      setDecoding(false);
    }
  }

  useEffect(() => {
    if (disabled) {
      release();
      setActive(false);
    }
  }, [disabled]);

  const busy = disabled || decoding;

  return (
    <div className="scan-box">
      <div className="camera-view">
        <video ref={video} autoPlay playsInline muted hidden={!active} aria-label="Live camera preview" />
        {!active && <p>{decoding ? 'Scanning image…' : idleLabels[kind]}</p>}
      </div>
      <div className="wallet-actions">
        {active ? (
          <button type="button" className="secondary" onClick={stop}>
            Stop camera
          </button>
        ) : (
          <button type="button" className="primary" disabled={busy} onClick={() => void start()}>
            Start camera
          </button>
        )}
        <label className="image-upload secondary">
          {decoding ? 'Scanning image…' : 'Scan QR image'}
          <input
            type="file"
            aria-label="Scan QR image"
            accept="image/*"
            disabled={busy}
            onChange={e => void fromImage(e)}
          />
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="fine">Camera and image decoding happen on this device. The server must verify every code.</p>
    </div>
  );
}

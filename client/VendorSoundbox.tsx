import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toDataURL } from 'qrcode';
import { api, message } from './api';
import { showInstant } from './booking-time';
import { rupees, toPaise } from './money';
import { EmptyState, MetricCard, PageHeader } from './ui';
import './soundbox.css';
import './vendor-workspace.css';

type QrPayload = {
  qrId: string;
  code: string;
  mode: 'static' | 'order';
  vendorName: string;
  amountPaise?: number;
  note?: string | null;
  expiresAt?: string;
};

type PaymentLineItem = {
  itemName: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
};

type SoundboxPayment = {
  id: string;
  verificationCode?: string;
  amountPaise: number;
  note: string | null;
  payerName: string;
  paidAt: string;
  items?: PaymentLineItem[];
};

type QuickMenuItem = {
  id: string;
  name: string;
  pricePaise: number;
  available: boolean;
};

type VendorPaymentsData = {
  totalPaise: string;
  count: number;
  legacyTotalPaise: string;
  legacyCount: number;
  items: SoundboxPayment[];
};

const AUDIO_KEY = 'atlas.soundbox.audio';

function playSoundboxChime(amountPaise: number, payerName: string) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.001, now + start);
        gain.gain.exponentialRampToValueAtTime(0.28, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + duration + 0.02);
      };
      // Crisp Paytm-style ascending two-tone chime.
      playTone(659.25, 0, 0.18);
      playTone(987.77, 0.16, 0.28);
      window.setTimeout(() => void ctx.close(), 900);
    }
  } catch {
    // Ignore autoplay errors gracefully.
  }

  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const amtRupees = Math.round(amountPaise / 100);
      const utter = new SpeechSynthesisUtterance(
        `Payment received. ${amtRupees} rupees from ${payerName} on ATLAS.`,
      );
      utter.rate = 1.02;
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    }
  } catch {
    // Ignore if speech synthesis unavailable.
  }
}

export function VendorPaymentQR() {
  const [mode, setMode] = useState<'static' | 'order'>('static');
  const [qr, setQr] = useState<QrPayload | null>(null);
  const [qrImg, setQrImg] = useState('');
  const [amount, setAmount] = useState('120');
  const [note, setNote] = useState('');
  const [menuItems, setMenuItems] = useState<QuickMenuItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [audioOn, setAudioOn] = useState(() => {
    try { return localStorage.getItem(AUDIO_KEY) !== 'off'; } catch { return true; }
  });
  const [alertPayment, setAlertPayment] = useState<SoundboxPayment | null>(null);
  const sinceRef = useRef<string | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const audioOnRef = useRef(audioOn);
  audioOnRef.current = audioOn;

  function toggleAudio() {
    const next = !audioOn;
    setAudioOn(next);
    try { localStorage.setItem(AUDIO_KEY, next ? 'on' : 'off'); } catch { /* ignore */ }
    if (next) playSoundboxChime(10000, 'test');
  }

  async function renderCode(payload: QrPayload) {
    setQr(payload);
    const img = await toDataURL(payload.code, { width: 320, margin: 3, errorCorrectionLevel: 'M' });
    setQrImg(img);
  }

  async function loadStaticQR() {
    setBusy(true);
    setError('');
    try {
      const payload = await api<QrPayload>('/vendor/payment-qr/static', {});
      await renderCode(payload);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function createOrderQR(e: FormEvent) {
    e.preventDefault();
    const paise = toPaise(amount);
    if (paise === null) {
      setError('Enter an order amount between ₹1 and ₹10,000.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = await api<QrPayload>('/vendor/payment-qr/order', {
        amountPaise: paise,
        note: note.trim() || undefined,
      });
      await renderCode(payload);
      setNote('');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadStaticQR();
  }, []);

  useEffect(() => {
    let active = true;
    async function loadMenu() {
      try {
        const res = await api<{ items: QuickMenuItem[] }>('/vendor/items');
        if (active) setMenuItems(res.items.filter(item => item.available));
      } catch {
        // Optional helper: leave empty if menu fetch fails.
      }
    }
    void loadMenu();
    return () => { active = false; };
  }, []);

  // Poll every 2s for new confirmed payments to fire the full-screen green Soundbox overlay.
  useEffect(() => {
    let active = true;
    async function poll() {
      if (!active || document.hidden) return;
      try {
        const qs = sinceRef.current ? `?since=${encodeURIComponent(sinceRef.current)}` : '';
        const res = await api<{ payments: SoundboxPayment[]; serverTime: string }>(`/vendor/soundbox/latest${qs}`);
        if (!active) return;
        sinceRef.current = res.serverTime;
        const fresh = res.payments.filter(p => !seenIds.current.has(p.id));
        if (fresh.length > 0) {
          fresh.forEach(p => seenIds.current.add(p.id));
          const latest = fresh[fresh.length - 1]!;
          setAlertPayment(latest);
          if (audioOnRef.current) playSoundboxChime(latest.amountPaise, latest.payerName);
        }
      } catch {
        // Silent retry on next interval.
      }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Auto-dismiss green Soundbox overlay after 6 seconds.
  useEffect(() => {
    if (!alertPayment) return;
    const timer = window.setTimeout(() => setAlertPayment(null), 6000);
    return () => window.clearTimeout(timer);
  }, [alertPayment]);

  return (
    <div className="soundbox-page">
      <PageHeader
        eyebrow="VENDOR · COLLECT & SOUNDBOX"
        title="Collect payment"
        description="Display your stall QR or create a locked order QR. Students scan with their camera and pay directly from their wallet."
      />

      <div className="soundbox-toolbar">
        <span className="soundbox-status-pill">
          <i className={audioOn ? 'soundbox-dot on' : 'soundbox-dot'} aria-hidden="true" />
          Soundbox {audioOn ? 'ON (listening every 2s)' : 'MUTED'}
        </span>
        <div className="soundbox-toolbar-actions">
          <button type="button" className="secondary" onClick={toggleAudio}>
            {audioOn ? 'Mute soundbox' : 'Enable soundbox audio'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              const sample: SoundboxPayment = {
                id: 'test-' + Date.now(),
                amountPaise: 12000,
                note: 'Soundbox test',
                payerName: 'Demo test',
                paidAt: new Date().toISOString(),
              };
              setAlertPayment(sample);
              if (audioOn) playSoundboxChime(sample.amountPaise, sample.payerName);
            }}
          >
            Test soundbox
          </button>
        </div>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="soundbox-grid">
        <section className="panel wallet-section">
          <div className="booking-days" role="group" aria-label="QR mode">
            <button
              type="button"
              className="secondary"
              aria-pressed={mode === 'static'}
              onClick={() => { setMode('static'); void loadStaticQR(); }}
            >
              Static stall QR
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={mode === 'order'}
              onClick={() => setMode('order')}
            >
              Dynamic order QR
            </button>
          </div>

          {mode === 'static' ? (
            <div className="wallet-stack">
              <h2>Permanent stall QR</h2>
              <p className="muted">
                Keep this QR displayed at your counter. Students scan it and type the amount they want to pay.
              </p>
              <button type="button" className="secondary" disabled={busy} onClick={() => void loadStaticQR()}>
                Refresh static QR
              </button>
            </div>
          ) : (
            <form className="wallet-stack" onSubmit={e => void createOrderQR(e)}>
              <h2>New order QR (single use · 5 min)</h2>
              <div className="preset-row" role="group" aria-label="Quick order amounts">
                {['50', '100', '120', '250', '500'].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    className="secondary preset-chip"
                    aria-pressed={amount === preset}
                    onClick={() => setAmount(preset)}
                  >
                    ₹{preset}
                  </button>
                ))}
              </div>
              <label>Order amount (₹)
                <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required />
              </label>
              {menuItems.length > 0 && (
                <div className="soundbox-menu-picks" role="group" aria-label="Quick pick from menu">
                  <small className="muted">Quick pick from your menu</small>
                  <div className="soundbox-menu-picks-row">
                    {menuItems.slice(0, 8).map(item => (
                      <button
                        key={item.id}
                        type="button"
                        className="soundbox-menu-pick"
                        onClick={() => {
                          setAmount(String(item.pricePaise / 100));
                          setNote(item.name.slice(0, 120));
                        }}
                      >
                        {item.name} · {rupees(item.pricePaise)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <label>Order note (optional)
                <input maxLength={120} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. 2 Cold coffees" />
              </label>
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Generating…' : 'Generate order QR'}
              </button>
            </form>
          )}
        </section>

        <section className="soundbox-qr-card" aria-label="Displayed payment QR">
          <p className="eyebrow">{qr?.mode === 'order' ? 'ORDER QR · SINGLE USE' : 'STATIC STALL QR'}</p>
          <h2>{qr?.vendorName ?? 'Your stall'}</h2>
          {qr?.mode === 'order' && qr.amountPaise && (
            <strong className="soundbox-qr-amount text-money">{rupees(qr.amountPaise)}</strong>
          )}
          {qr?.note && <p className="muted">{qr.note}</p>}
          {qrImg ? (
            <img src={qrImg} alt="Vendor payment QR code" />
          ) : (
            <p role="status">Loading payment QR…</p>
          )}
          {qr?.expiresAt && <small className="muted">Expires {showInstant(qr.expiresAt)} IST</small>}
          {qr && (
            <label style={{ width: '100%', textAlign: 'left' }}>
              Manual payment code
              <input readOnly value={qr.code} onFocus={e => e.target.select()} aria-label="Manual payment code" />
            </label>
          )}
        </section>
      </div>

      {alertPayment && (
        <div
          className="soundbox-overlay"
          role="alertdialog"
          aria-live="assertive"
          aria-label="Payment received"
          onClick={() => setAlertPayment(null)}
        >
          <div className="soundbox-overlay-inner" onClick={e => e.stopPropagation()}>
            <div className="soundbox-check" aria-hidden="true">
              <svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <p className="soundbox-overlay-label">Payment received</p>
            <strong className="soundbox-overlay-amount">{rupees(alertPayment.amountPaise)}</strong>
            <p className="soundbox-overlay-payer">From {alertPayment.payerName}</p>
            {alertPayment.verificationCode && (
              <span className="soundbox-overlay-code">Code #{alertPayment.verificationCode}</span>
            )}
            {alertPayment.items && alertPayment.items.length > 0 && (
              <ul className="soundbox-overlay-items">
                {alertPayment.items.map((line, idx) => (
                  <li key={`${line.itemName}-${idx}`}>
                    <span>{line.quantity}× {line.itemName}</span>
                    <strong>{rupees(line.lineTotalPaise)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {alertPayment.note && <p className="soundbox-overlay-meta">Note: {alertPayment.note}</p>}
            <p className="soundbox-overlay-meta">{showInstant(alertPayment.paidAt)} IST</p>
            <button type="button" className="soundbox-dismiss" onClick={() => setAlertPayment(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function VendorPaymentsHistory() {
  const [data, setData] = useState<VendorPaymentsData | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setData(await api<VendorPaymentsData>('/vendor/payments'));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="soundbox-page">
      <PageHeader
        eyebrow="VENDOR · PAYMENTS"
        title="Payment history"
        description="Confirmed payments received via your stall and order QR codes."
        actions={<button type="button" className="secondary" onClick={() => void load()}>Refresh</button>}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? (
        !error && <p role="status">Loading payments…</p>
      ) : (
        <>
          <div className="admin-metrics-grid">
            <MetricCard label="Total collected" value={rupees(data.totalPaise)} hint="Mock stall revenue" tone="accent" />
            <MetricCard label="Payments" value={data.count} hint="Confirmed transactions" tone="success" />
            {data.legacyCount > 0 && (
              <MetricCard label="Legacy coupons" value={rupees(data.legacyTotalPaise)} hint={`${data.legacyCount} prior redemptions`} />
            )}
          </div>
          <section className="panel">
            <h2>Recent payments</h2>
            {data.items.length === 0 ? (
              <EmptyState title="No payments yet" description="Once a student scans your QR and pays, it will appear here immediately." />
            ) : (
              <div className="table-wrap">
                <table className="numeric-table">
                  <thead>
                    <tr><th>Code</th><th>Payer</th><th>Items / note</th><th>Paid (IST)</th><th>Amount</th></tr>
                  </thead>
                  <tbody>
                    {data.items.map(item => (
                      <tr key={item.id}>
                        <td>
                          {item.verificationCode ? (
                            <span className="vendor-code-pill">#{item.verificationCode}</span>
                          ) : '—'}
                        </td>
                        <td><strong>{item.payerName}</strong></td>
                        <td>
                          {item.items && item.items.length > 0 ? (
                            <div className="vendor-order-summary">
                              <span>{item.items.map(line => `${line.quantity}× ${line.itemName}`).join(', ')}</span>
                              {item.note && <small className="muted">Note: {item.note}</small>}
                            </div>
                          ) : (
                            item.note ?? '—'
                          )}
                        </td>
                        <td>{showInstant(item.paidAt)} IST</td>
                        <td>{rupees(item.amountPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

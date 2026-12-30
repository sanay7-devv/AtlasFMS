export type VoiceLike = {
  name: string;
  lang: string;
  voiceURI: string;
  localService?: boolean;
  default?: boolean;
};

let activeCtx: AudioContext | null = null;
let speechDelayTimer: number | null = null;
let closeCtxTimer: number | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;

function hasWindow(): boolean {
  return typeof window !== 'undefined';
}

function loadVoices(): SpeechSynthesisVoice[] {
  if (!hasWindow() || !('speechSynthesis' in window)) return [];
  const list = window.speechSynthesis.getVoices();
  if (list.length > 0) cachedVoices = list;
  if (!voicesListenerBound) {
    voicesListenerBound = true;
    try {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        const next = window.speechSynthesis.getVoices();
        if (next.length > 0) cachedVoices = next;
      });
    } catch {
      // Older browsers may not support addEventListener on speechSynthesis.
    }
  }
  return list.length > 0 ? list : cachedVoices;
}

export function warmSoundboxVoices(): void {
  loadVoices();
}

export function formatPaymentAnnouncement(amountPaise: number, payerName: string): string {
  const safePaise = Math.max(0, Math.round(amountPaise));
  const wholeRupees = Math.floor(safePaise / 100);
  const remPaise = safePaise % 100;
  const cleanedPayer = payerName.replace(/\s+/g, ' ').trim();

  const rupeeWord = wholeRupees === 1 ? 'rupee' : 'rupees';
  const amountPart =
    remPaise > 0
      ? `${wholeRupees} ${rupeeWord} and ${remPaise} paise`
      : `${wholeRupees} ${rupeeWord}`;

  if (!cleanedPayer) {
    return `Received ${amountPart}.`;
  }
  return `Received ${amountPart} from ${cleanedPayer}.`;
}

export function rankVoice(voice: VoiceLike): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase().replace('_', '-');

  const isEnIn = lang === 'en-in';
  const isEnGb = lang === 'en-gb';
  const isEnUs = lang === 'en-us';
  const isEn = lang.startsWith('en-') || lang === 'en';
  if (!isEn) return -1;

  const isNatural = /\b(natural|neural|online|wavenet|studio)\b/.test(name);
  const isGoogle = /\bgoogle\b/.test(name);
  const isMicrosoft = /\bmicrosoft\b/.test(name);

  if (isEnIn && isNatural) return 100;
  if (isEnIn && isGoogle) return 95;
  if (isEnIn && isMicrosoft) return 70;
  if (isNatural && (isEnGb || isEnUs)) return 85;
  if (isNatural) return 80;
  if (isGoogle && (isEnGb || isEnUs)) return 75;
  if (isGoogle) return 68;
  if (isEnIn) return 65;
  if (isEnGb || isEnUs) return 50;
  return 30;
}

export function pickBestVoice<T extends VoiceLike>(voices: readonly T[], preferredUri?: string | null): T | null {
  if (preferredUri) {
    const preferred = voices.find(v => v.voiceURI === preferredUri);
    if (preferred) return preferred;
  }

  let best: T | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    const score = rankVoice(voice);
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }
  return best;
}

export function stopSoundboxAudio(): void {
  if (!hasWindow()) return;

  if (speechDelayTimer !== null) {
    window.clearTimeout(speechDelayTimer);
    speechDelayTimer = null;
  }
  if (closeCtxTimer !== null) {
    window.clearTimeout(closeCtxTimer);
    closeCtxTimer = null;
  }
  if (activeCtx) {
    const ctx = activeCtx;
    activeCtx = null;
    try {
      void ctx.close();
    } catch {
      // Ignore already-closed AudioContext.
    }
  }
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore if speech synthesis is unavailable.
  }
}

export function playSoundboxAlert(amountPaise: number, payerName: string): void {
  if (!hasWindow()) return;

  // Cancel any prior chime or queued utterance before starting a new alert.
  stopSoundboxAudio();

  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      activeCtx = ctx;
      const now = ctx.currentTime;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.32, now);
      master.connect(ctx.destination);

      const playBellNote = (freq: number, start: number, duration: number, volume: number) => {
        // Warm fundamental (triangle) layered with a subtle harmonic overtone (sine).
        const fundamental = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const noteGain = ctx.createGain();
        const overtoneGain = ctx.createGain();

        fundamental.type = 'triangle';
        fundamental.frequency.setValueAtTime(freq, now + start);

        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, now + start);

        noteGain.gain.setValueAtTime(0.0001, now + start);
        noteGain.gain.linearRampToValueAtTime(volume, now + start + 0.014);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

        overtoneGain.gain.setValueAtTime(0.0001, now + start);
        overtoneGain.gain.linearRampToValueAtTime(volume * 0.18, now + start + 0.01);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration * 0.65);

        fundamental.connect(noteGain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(noteGain);
        noteGain.connect(master);

        fundamental.start(now + start);
        overtone.start(now + start);
        fundamental.stop(now + start + duration + 0.03);
        overtone.stop(now + start + duration + 0.03);
      };

      // Warm ascending major-triad chime (E5 -> G#5 -> B5).
      playBellNote(659.25, 0.0, 0.24, 0.72);
      playBellNote(830.61, 0.11, 0.28, 0.80);
      playBellNote(987.77, 0.22, 0.42, 0.92);

      closeCtxTimer = window.setTimeout(() => {
        if (activeCtx === ctx) {
          activeCtx = null;
          closeCtxTimer = null;
          void ctx.close().catch(() => undefined);
        }
      }, 950);
    }
  } catch {
    // Ignore autoplay errors gracefully.
  }

  // Wait for the chime to finish its main attack before speaking so voice and tones don't clash.
  speechDelayTimer = window.setTimeout(() => {
    speechDelayTimer = null;
    try {
      if (!('speechSynthesis' in window)) return;
      const voices = loadVoices();
      const bestVoice = pickBestVoice(voices);
      const utter = new SpeechSynthesisUtterance(formatPaymentAnnouncement(amountPaise, payerName));
      if (bestVoice) {
        utter.voice = bestVoice;
        utter.lang = bestVoice.lang;
      } else {
        utter.lang = 'en-IN';
      }
      utter.rate = 0.96;
      utter.pitch = 1.0;
      utter.volume = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore if speech synthesis is unavailable.
    }
  }, 420);
}

const MUTE_KEY = 'ma_sfx_muted';

let ctx: AudioContext | null = null;
let muted = typeof window !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx?.state === 'suspended') {
    void ctx.resume();
  }
  return ctx;
}

export function isSfxMuted(): boolean {
  return muted;
}

export function toggleSfxMute(): boolean {
  muted = !muted;
  if (typeof window !== 'undefined') {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  }
  return muted;
}

function tone(freq: number, duration: number, type: OscillatorType = 'triangle', gainVal = 0.08, delay = 0): void {
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, c.currentTime + delay);
  gain.gain.setValueAtTime(gainVal, c.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + delay + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(c.currentTime + delay);
  osc.stop(c.currentTime + delay + duration);
}

export const sfx = {
  click: () => tone(520, 0.05, 'square', 0.04),
  draft: () => {
    tone(440, 0.08, 'triangle', 0.07, 0);
    tone(660, 0.11, 'triangle', 0.07, 0.06);
  },
  roll: () => {
    tone(240, 0.04, 'square', 0.05, 0);
    tone(320, 0.04, 'square', 0.05, 0.045);
    tone(480, 0.08, 'triangle', 0.07, 0.09);
  },
  power: () => {
    tone(587, 0.08, 'sawtooth', 0.05, 0);
    tone(880, 0.14, 'triangle', 0.07, 0.07);
  },
  trip: () => {
    tone(220, 0.12, 'sawtooth', 0.06, 0);
    tone(140, 0.18, 'sawtooth', 0.06, 0.09);
  },
  finish: () => {
    tone(523, 0.1, 'triangle', 0.09, 0);
    tone(659, 0.1, 'triangle', 0.09, 0.09);
    tone(784, 0.12, 'triangle', 0.09, 0.18);
    tone(1046, 0.28, 'triangle', 0.1, 0.28);
  },
};

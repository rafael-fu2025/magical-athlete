const MUTE_KEY = 'ma_sfx_muted';

let ctx: AudioContext | null = null;
let muted = typeof window !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainVal = 0.08,
  delay = 0,
  endFreq?: number,
): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

function noiseBurst(duration: number, gainVal = 0.05, delay = 0, filterFreq = 1800): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const sampleCount = Math.max(1, Math.floor(c.sampleRate * duration));
  const buffer = c.createBuffer(1, sampleCount, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
  }
  const src = c.createBufferSource();
  src.buffer = buffer;

  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);

  const gain = c.createGain();
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);
  src.start(now);
}

export const sfx = {
  click: () => {
    tone(560, 0.045, 'triangle', 0.045);
    noiseBurst(0.02, 0.025, 0, 2600);
  },
  cardFlip: () => {
    noiseBurst(0.05, 0.045, 0, 2400);
    tone(380, 0.06, 'triangle', 0.04, 0.01, 620);
  },
  draft: () => {
    noiseBurst(0.04, 0.035, 0, 2200);
    tone(440, 0.08, 'triangle', 0.07, 0);
    tone(660, 0.12, 'triangle', 0.075, 0.06);
  },
  roll: () => {
    // Slow, weighty 3D dice bounces timed to 1700ms roll
    const clacks = [0.05, 0.22, 0.42, 0.66, 0.88, 1.18, 1.44];
    clacks.forEach((d, i) => {
      noiseBurst(0.04, Math.max(0.02, 0.06 - i * 0.005), d, 1300 + i * 190);
      tone(200 + i * 38, 0.04, 'square', 0.025, d);
    });
    // Final settle pop right when die stops
    tone(520, 0.11, 'triangle', 0.075, 1.66, 760);
  },
  hop: (stepIndex = 0) => {
    const base = 360 + Math.min(stepIndex, 10) * 38;
    tone(base, 0.075, 'sine', 0.065, 0, base * 1.38);
  },
  warp: () => {
    tone(260, 0.22, 'sine', 0.075, 0, 1080);
    tone(520, 0.18, 'triangle', 0.05, 0.07, 1440);
  },
  star: () => {
    tone(784, 0.08, 'triangle', 0.075, 0);
    tone(1046, 0.11, 'triangle', 0.08, 0.06);
    tone(1318, 0.16, 'sine', 0.075, 0.13);
  },
  power: () => {
    tone(587, 0.08, 'sawtooth', 0.045, 0, 698);
    tone(880, 0.14, 'triangle', 0.07, 0.07);
  },
  trip: () => {
    tone(260, 0.12, 'sawtooth', 0.06, 0, 120);
    tone(160, 0.2, 'triangle', 0.065, 0.09, 85);
    noiseBurst(0.07, 0.04, 0.02, 700);
  },
  finish: () => {
    tone(523, 0.11, 'triangle', 0.09, 0);
    tone(659, 0.11, 'triangle', 0.09, 0.09);
    tone(784, 0.13, 'triangle', 0.095, 0.18);
    tone(1046, 0.32, 'triangle', 0.11, 0.28);
    tone(1318, 0.36, 'sine', 0.07, 0.32);
  },
};

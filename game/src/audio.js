// audio.js — synthesized WebAudio sound effects. No audio files anywhere:
// every sound is built from oscillators and filtered noise at play time.
// The context is created lazily on the first user gesture so browsers that
// block autoplay never throw.
let ctx = null;
let muted = false;

function audioCtx() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function unlockAudio() {
  const c = audioCtx();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

export function setMuted(value) {
  muted = !!value;
}

function noiseBuffer(c, seconds) {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * seconds)), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function burst({ freq, endFreq, dur, type, gain, noise, noiseFreq }) {
  if (muted) return;
  const c = audioCtx();
  if (!c) return;
  try {
    const t0 = c.currentTime;
    const out = c.createGain();
    out.gain.setValueAtTime(gain, t0);
    out.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    out.connect(c.destination);
    if (freq) {
      const osc = c.createOscillator();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
      osc.connect(out);
      osc.start(t0);
      osc.stop(t0 + dur);
    }
    if (noise) {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c, dur);
      const filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = noiseFreq || 1200;
      src.connect(filt);
      filt.connect(out);
      src.start(t0);
      src.stop(t0 + dur);
    }
  } catch {
    // Sound is garnish: a failed blip must never break the game.
  }
}

// A dull knock whose depth follows the impact strength (0..1).
export function sfxThud(strength) {
  const s = Math.min(1, Math.max(0.05, strength || 0.3));
  burst({ freq: 140 + 60 * s, endFreq: 55, dur: 0.12 + 0.08 * s, type: 'sine', gain: 0.25 * s + 0.08, noise: true, noiseFreq: 500 });
}

// A short wooden crack when a beam snaps.
export function sfxSnap() {
  burst({ freq: 900, endFreq: 180, dur: 0.09, type: 'square', gain: 0.12, noise: true, noiseFreq: 2600 });
}

// A deep explosion for bombs.
export function sfxBoom() {
  burst({ freq: 120, endFreq: 28, dur: 0.7, type: 'sine', gain: 0.5, noise: true, noiseFreq: 900 });
  burst({ freq: 60, endFreq: 24, dur: 0.9, type: 'triangle', gain: 0.3 });
}

// A rising three-note chime for a win.
export function sfxWin() {
  if (muted) return;
  const c = audioCtx();
  if (!c) return;
  try {
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const t0 = c.currentTime + i * 0.14;
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + 0.55);
    });
  } catch {
    // ignore
  }
}

export function sfxClick() {
  burst({ freq: 660, endFreq: 440, dur: 0.05, type: 'sine', gain: 0.08 });
}

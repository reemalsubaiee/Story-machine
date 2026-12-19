/*
 * Composes Moonbeam's background music: one short, seamlessly looping piece for
 * each mood the storyteller can detect (src/lib/story.ts → MOODS).
 *
 *   node scripts/make-music.mjs
 *
 * Everything is synthesized here from simple sine-wave instruments (pads, music-box
 * bells, plucks, a soft drum), so the music is original and needs no key or download.
 * Writes assets/audio/mood-<mood>.wav (mono, 22 kHz, 16-bit).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'audio');

// ---- Helpers --------------------------------------------------------------------

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "C4", "F#3", "Bb2" → frequency in Hz. */
function hz(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  const semis = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((semis - 69) / 12);
}

/** A small seeded random, so the same music comes out every time. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A loop of `seconds`; notes that run past the end wrap round to the start, so it loops seamlessly. */
function loop(seconds) {
  const n = Math.round(seconds * RATE);
  const buf = new Float32Array(n);
  const add = (startSec, durSec, fn) => {
    const start = Math.round(startSec * RATE);
    const len = Math.round(durSec * RATE);
    for (let i = 0; i < len; i++) buf[(start + i) % n] += fn(i / RATE);
  };
  return { buf, add };
}

// ---- Instruments ----------------------------------------------------------------

const TAU = Math.PI * 2;

/** A soft, warm held chord note: slow swell in and out, with a gentle shimmer. */
function pad(L, freq, start, dur, amp = 0.08, bright = 0.25) {
  const attack = Math.min(1.6, dur / 3);
  const release = 1.8;
  L.add(start, dur + release, (t) => {
    const env = t < attack ? t / attack : t < dur ? 1 : Math.max(0, 1 - (t - dur) / release);
    const shimmer = 1 + 0.15 * Math.sin(TAU * 0.3 * t);
    return (
      amp *
      env *
      shimmer *
      (Math.sin(TAU * freq * t) + 0.6 * Math.sin(TAU * freq * 1.004 * t) + bright * Math.sin(TAU * freq * 2 * t))
    ) / 1.8;
  });
}

/** A music-box bell: bright strike that fades away. */
function bell(L, freq, start, amp = 0.12, decay = 1.6) {
  L.add(start, decay * 3, (t) => {
    const env = Math.exp(-t / decay) * Math.min(1, t / 0.004);
    return amp * env * (Math.sin(TAU * freq * t) + 0.35 * Math.exp(-t / 0.3) * Math.sin(TAU * freq * 3.01 * t) + 0.12 * Math.sin(TAU * freq * 4.2 * t));
  });
}

/** A plucked string or pizzicato: short and round. */
function pluck(L, freq, start, amp = 0.12, decay = 0.35) {
  L.add(start, decay * 4, (t) => {
    const env = Math.exp(-t / decay) * Math.min(1, t / 0.006);
    return amp * env * (Math.sin(TAU * freq * t) + 0.4 * Math.exp(-t / 0.08) * Math.sin(TAU * freq * 2 * t) + 0.15 * Math.sin(TAU * freq * 3 * t));
  });
}

/** A soft, padded drum. */
function thump(L, start, amp = 0.25) {
  L.add(start, 0.5, (t) => {
    const f = 55 + 60 * Math.exp(-t / 0.04);
    return amp * Math.exp(-t / 0.13) * Math.sin(TAU * f * t);
  });
}

/** A cartoon "boing": a quick wobbly slide up. */
function boing(L, from, start, amp = 0.08) {
  let phase = 0;
  L.add(start, 0.45, (t) => {
    const f = from * (1 + 1.2 * (t / 0.45)) * (1 + 0.04 * Math.sin(TAU * 18 * t));
    phase += (TAU * f) / RATE;
    return amp * Math.exp(-t / 0.25) * Math.sin(phase);
  });
}

/** A simple room reverb (Schroeder). Run over two copies of the loop and keep the second, so the tail wraps round. */
function reverb(dry, wet = 0.25) {
  const n = dry.length;
  const x = new Float32Array(n * 2);
  x.set(dry, 0);
  x.set(dry, n);
  const combs = [558, 594, 638, 678].map((d) => ({ d, buf: new Float32Array(d), i: 0 }));
  const allpasses = [278, 111].map((d) => ({ d, buf: new Float32Array(d), i: 0 }));
  const out = new Float32Array(n);
  for (let k = 0; k < x.length; k++) {
    let y = 0;
    for (const c of combs) {
      const v = c.buf[c.i];
      c.buf[c.i] = x[k] + v * 0.82;
      c.i = (c.i + 1) % c.d;
      y += v;
    }
    y /= combs.length;
    for (const a of allpasses) {
      const v = a.buf[a.i];
      const w = y + v * 0.5;
      a.buf[a.i] = w;
      a.i = (a.i + 1) % a.d;
      y = v - w * 0.5;
    }
    if (k >= n) out[k - n] = x[k] * (1 - wet) + y * wet * 2.2;
  }
  return out;
}

// ---- The pieces -----------------------------------------------------------------

const chord = (names) => names.split(' ').map(hz);

const MOODS = {
  /** Warm and safe: slow major-seventh chords with a few soft plucks. */
  cozy() {
    const beat = 60 / 66;
    const prog = ['C3 E3 G3 B3', 'A2 C3 E3 G3', 'F2 A2 C3 E3', 'G2 B2 D3 E3'];
    const L = loop(beat * 4 * 8);
    const r = random(1);
    for (let bar = 0; bar < 8; bar++) {
      const notes = chord(prog[bar % 4]);
      notes.forEach((f) => pad(L, f, bar * 4 * beat, 4 * beat, 0.07));
      for (const b of [0, 2, 3]) {
        const f = notes[Math.floor(r() * notes.length)] * 4;
        pluck(L, f, (bar * 4 + b + (b === 3 ? 0.5 : 0)) * beat, 0.05, 0.6);
      }
    }
    return reverb(L.buf, 0.3);
  },

  /** Wonder and sparkles: rippling music-box arpeggios over shimmering chords. */
  magical() {
    const beat = 60 / 72;
    const prog = ['D3 F#3 A3 E4', 'B2 D3 F#3 A3', 'G2 B2 D3 F#3', 'A2 C#3 E3 G3'];
    const L = loop(beat * 4 * 8);
    const r = random(2);
    for (let bar = 0; bar < 8; bar++) {
      const notes = chord(prog[bar % 4]);
      notes.forEach((f) => pad(L, f, bar * 4 * beat, 4 * beat, 0.05, 0.5));
      const arp = [0, 1, 2, 3, 2, 3, 1, 2];
      arp.forEach((idx, k) => bell(L, notes[idx] * 4, (bar * 4 + k / 2) * beat, 0.055, 1.2));
      if (r() < 0.7) bell(L, notes[Math.floor(r() * 4)] * 8, (bar * 4 + 1 + r() * 2) * beat, 0.03, 0.8);
    }
    return reverb(L.buf, 0.35);
  },

  /** A journey: a steady plucked rhythm, a soft drum, and bolder chords. */
  adventurous() {
    const beat = 60 / 96;
    const prog = ['D3 F3 A3', 'C3 E3 G3', 'Bb2 D3 F3', 'C3 E3 G3'];
    const L = loop(beat * 4 * 8);
    for (let bar = 0; bar < 8; bar++) {
      const [root, third, fifth] = chord(prog[bar % 4]);
      [root / 2, root, third, fifth].forEach((f) => pad(L, f, bar * 4 * beat, 4 * beat, 0.04, 0.4));
      const pattern = [root, fifth, root * 2, fifth, root, fifth, third * 2, fifth];
      pattern.forEach((f, k) => pluck(L, f * 2, (bar * 4 + k / 2) * beat, k % 2 ? 0.05 : 0.08, 0.22));
      thump(L, bar * 4 * beat, 0.22);
      thump(L, (bar * 4 + 2) * beat, 0.16);
      thump(L, (bar * 4 + 2.5) * beat, 0.08);
      if (bar % 2 === 1) bell(L, fifth * 4, (bar * 4 + 3) * beat, 0.04, 0.9);
    }
    return reverb(L.buf, 0.22);
  },

  /** Secrets and puzzles: hushed minor chords and a few far-away bells. */
  mysterious() {
    const beat = 60 / 56;
    const prog = ['A2 C3 E3 B3', 'F2 A2 C3 B3', 'D2 F2 A2 E3', 'E2 G#2 B2 D3'];
    const L = loop(beat * 4 * 8);
    const r = random(4);
    const scale = ['A4', 'C5', 'D5', 'E5', 'G5', 'D#5', 'A5'].map(hz);
    for (let bar = 0; bar < 8; bar++) {
      chord(prog[bar % 4]).forEach((f) => pad(L, f, bar * 4 * beat, 4 * beat, 0.07, 0.08));
      for (let k = 0; k < 2; k++) {
        if (r() < 0.75) bell(L, scale[Math.floor(r() * scale.length)], (bar * 4 + k * 2 + r() * 1.5) * beat, 0.04, 2.2);
      }
      if (bar % 4 === 3) pluck(L, hz('A1'), bar * 4 * beat, 0.1, 1.2);
    }
    return reverb(L.buf, 0.45);
  },

  /** Giggles: a bouncy pizzicato tune with the odd boing. */
  silly() {
    const beat = 60 / 116;
    const L = loop(beat * 4 * 8);
    const bass = ['F2', 'C3', 'Bb2', 'C3'];
    const tune = [
      'A4 C5 A4 F4', 'G4 Bb4 G4 E4', 'F4 A4 C5 D5', 'C5 - G4 -',
      'A4 C5 A4 F4', 'G4 Bb4 G4 E4', 'D5 C5 Bb4 G4', 'F4 - - -',
    ];
    for (let bar = 0; bar < 8; bar++) {
      const root = hz(bass[bar % 4]);
      pluck(L, root, bar * 4 * beat, 0.14, 0.25);
      pluck(L, root * 1.5, (bar * 4 + 1) * beat, 0.09, 0.2);
      pluck(L, root, (bar * 4 + 2) * beat, 0.14, 0.25);
      pluck(L, root * 1.5, (bar * 4 + 3) * beat, 0.09, 0.2);
      tune[bar].split(' ').forEach((n, k) => {
        if (n !== '-') pluck(L, hz(n), (bar * 4 + k) * beat, 0.09, 0.15);
      });
      if (bar === 3 || bar === 7) boing(L, hz('C4'), (bar * 4 + 3) * beat, 0.07);
    }
    return reverb(L.buf, 0.15);
  },

  /** Drifting off: a slow music-box lullaby in three. */
  sleepy() {
    const beat = 60 / 58;
    const L = loop(beat * 3 * 8);
    const prog = ['C3 G3 E4', 'A2 E3 C4', 'F2 C3 A3', 'G2 D3 B3', 'C3 G3 E4', 'A2 E3 C4', 'F2 C3 A3', 'G2 D3 G3'];
    const tune = ['E5 D5 C5', 'D5 E5 G5', 'E5 D5 C5', 'B4 C5 D5', 'E5 G5 E5', 'C5 A4 C5', 'A4 G4 A4', 'B4 D5 -'];
    for (let bar = 0; bar < 8; bar++) {
      chord(prog[bar]).forEach((f) => pad(L, f, bar * 3 * beat, 3 * beat, 0.045, 0.15));
      tune[bar].split(' ').forEach((n, k) => {
        if (n !== '-') bell(L, hz(n), (bar * 3 + k) * beat, 0.07, 1.8);
      });
    }
    return reverb(L.buf, 0.4);
  },
};

// ---- Write the files ------------------------------------------------------------

function wav(samples) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = 0.7 / (peak || 1);
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s * gain)) * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

mkdirSync(OUT, { recursive: true });
for (const [mood, compose] of Object.entries(MOODS)) {
  const samples = compose();
  const file = join(OUT, `mood-${mood}.wav`);
  writeFileSync(file, wav(samples));
  console.log(`${mood}: ${(samples.length / RATE).toFixed(1)}s → ${file}`);
}

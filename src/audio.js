// 소리: 전부 코드로 합성 (파일 없음)
let ac = null, master = null, sfxBus = null, musicBus = null;

export function audio() {
  if (!ac) {
    try {
      ac = new AudioContext();
      master = ac.createGain(); master.gain.value = 0.85; master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
      musicBus = ac.createGain(); musicBus.gain.value = 0.16; musicBus.connect(master);
    } catch { ac = null; }
  }
  if (ac && ac.state === 'suspended') ac.resume();
  return ac;
}

function tone(type, f0, f1, dur, vol, delay = 0, bus) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus ?? sfxBus);
  o.start(t); o.stop(t + dur + 0.05);
}
let noiseBuf = null;
function getNoise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function noise(dur, vol, freq, type = 'lowpass', delay = 0, q = 0.7) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = getNoise(a);
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(sfxBus);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}

// 개구리 울음 한 마디: 낮은 톱니파를 1초에 30번쯤 떨리게
function ribbit(delay, dur, f0, f1, vol) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), f = a.createBiquadFilter(), am = a.createGain(), g = a.createGain(), lfo = a.createOscillator(), depth = a.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
  f.type = 'bandpass'; f.frequency.value = 820; f.Q.value = 1.8;
  lfo.type = 'square'; lfo.frequency.value = 31; depth.gain.value = 0.5; am.gain.value = 0.5;
  lfo.connect(depth).connect(am.gain);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(am).connect(g).connect(sfxBus);
  o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
}

let lastStep = 0;
export const sfx = {
  croak: (v = 1) => { const p = 0.92 + Math.random() * 0.16; ribbit(0, 0.15, 150 * p, 205 * p, 0.3 * v); ribbit(0.2, 0.23, 190 * p, 112 * p, 0.34 * v); },
  jump: () => tone('square', 330, 620, 0.12, 0.045),
  boing: () => { tone('sine', 150, 720, 0.42, 0.26); tone('triangle', 230, 950, 0.3, 0.07); },
  boom: () => { noise(1.1, 0.95, 420); tone('sine', 95, 26, 0.7, 0.55); noise(0.25, 0.4, 2400, 'bandpass'); },
  thud: () => { noise(0.25, 0.55, 300); tone('sine', 150, 45, 0.25, 0.32); },
  slip: () => { tone('triangle', 1100, 160, 0.5, 0.17); tone('sine', 600, 2000, 0.15, 0.05, 0.05); },
  pop: () => tone('sine', 480, 1000, 0.12, 0.14),
  flop: () => tone('sawtooth', 330, 105, 0.38, 0.05),
  splash: () => { noise(0.7, 0.55, 1600, 'bandpass', 0, 0.5); noise(0.4, 0.3, 500); },
  bigSplash: () => { noise(1.2, 0.8, 1200, 'bandpass', 0, 0.4); noise(0.6, 0.5, 300); tone('sine', 300, 80, 0.4, 0.15); },
  coin: () => { tone('square', 988, 988, 0.08, 0.06); tone('square', 1319, 1319, 0.28, 0.06, 0.08); },
  sparkle: () => { [1568, 2093, 2637, 3136].forEach((f, i) => tone('sine', f, f, 0.18, 0.05, i * 0.05)); },
  fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, i === 3 ? 0.5 : 0.13, 0.06, i * 0.11)); [262, 330, 392, 523].forEach((f, i) => tone('triangle', f, f, i === 3 ? 0.5 : 0.13, 0.08, i * 0.11)); },
  unlock: () => { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone('square', f, f, 0.16, 0.06, i * 0.09)); },
  beep: () => tone('square', 660, 660, 0.12, 0.06),
  bigBeep: () => tone('square', 1320, 1320, 0.35, 0.07),
  whoosh: () => noise(0.6, 0.35, 900, 'bandpass', 0, 0.6),
  honk: () => { tone('square', 440, 430, 0.18, 0.06); tone('square', 554, 540, 0.18, 0.05); },
  firework: () => { tone('sine', 300, 1400, 0.35, 0.05); noise(0.9, 0.45, 1800, 'lowpass', 0.35); },
  ouch: () => { tone('sine', 520, 260, 0.2, 0.06); },
  cheer: () => { [784, 988, 1175].forEach((f, i) => tone('triangle', f, f * 1.05, 0.15, 0.05, i * 0.07)); },
  step: (speed) => {
    const a = audio(); if (!a) return;
    if (a.currentTime - lastStep < 0.08) return;
    lastStep = a.currentTime;
    noise(0.06, 0.06 + Math.min(speed, 10) * 0.006, 900, 'bandpass', 0, 1.2);
  },
  // 쾅!! (자동차·드럼통)
  explode: (big = 1) => {
    const a = audio(); if (!a) return;
    if (a.currentTime - lastBoom < 0.05) return;
    lastBoom = a.currentTime;
    noise(1.6 * big, Math.min(1, 0.9 * big), 520, 'lowpass', 0, 0.8);
    noise(0.35, 0.55, 2600, 'bandpass', 0, 0.6);
    tone('sine', 80, 22, 1.1 * big, 0.7);
    tone('square', 120, 30, 0.3, 0.12);
    noise(1.4, 0.28, 180, 'lowpass', 0.18, 0.7);
  },
  // 뿡~ (power 0~1)
  fart: (power = 0.4) => {
    const a = audio(); if (!a) return;
    const t = a.currentTime, dur = 0.2 + power * 0.75 + Math.random() * 0.15;
    const o = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), f = a.createBiquadFilter(), g = a.createGain();
    const f0 = 62 + Math.random() * 70 + (1 - power) * 35;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * (1.1 + Math.random() * 0.2), t);
    o.frequency.linearRampToValueAtTime(f0 * (0.55 + Math.random() * 0.3), t + dur);
    lfo.type = Math.random() < 0.5 ? 'square' : 'triangle';
    lfo.frequency.setValueAtTime(14 + Math.random() * 18, t);
    lfo.frequency.linearRampToValueAtTime(8 + Math.random() * 10, t + dur);
    lg.gain.value = f0 * (0.3 + Math.random() * 0.25);
    lfo.connect(lg).connect(o.frequency);
    f.type = 'lowpass'; f.frequency.value = 520 + power * 520; f.Q.value = 4;
    const v = 0.3 + power * 0.28;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.015);
    g.gain.setValueAtTime(v * 0.85, t + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(sfxBus);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    noise(dur * 0.7, 0.12 + power * 0.1, 320, 'bandpass', 0, 1.8);
  },
  // 쏴아아~ 꾸르륵 (변기 물 내리기)
  flush: () => {
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = getNoise(a);
    f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1900, t + 0.6); f.frequency.exponentialRampToValueAtTime(300, t + 1.7);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.65, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    src.connect(f).connect(g).connect(sfxBus);
    src.start(t, Math.random()); src.stop(t + 2);
    for (let i = 0; i < 7; i++) { const f0 = 180 + Math.random() * 360; tone('sine', f0, f0 * 1.9, 0.09, 0.08, 0.7 + i * 0.13); }
  },
  chomp: () => { tone('square', 260, 70, 0.14, 0.12); noise(0.12, 0.5, 1400, 'bandpass'); tone('square', 200, 60, 0.12, 0.1, 0.13); noise(0.1, 0.4, 1100, 'bandpass', 0.13); },
  balloonShoot: () => { tone('sine', 320, 980, 0.16, 0.1); noise(0.12, 0.2, 1500, 'bandpass'); },
  balloonPop: () => { noise(0.07, 0.7, 3200, 'highpass'); tone('square', 900, 200, 0.06, 0.05); },
  balloonTie: () => { tone('triangle', 700, 1200, 0.1, 0.07); tone('triangle', 900, 1500, 0.1, 0.06, 0.08); },
  kick: () => { noise(0.15, 0.5, 700); tone('sine', 220, 70, 0.18, 0.3); },
  door: () => { tone('triangle', 260, 420, 0.25, 0.06); noise(0.1, 0.25, 600, 'bandpass', 0.22); },
  // 호로록 (파리 냠)
  slurp: () => { tone('sine', 260, 1300, 0.11, 0.12); tone('sine', 420, 1800, 0.13, 0.1, 0.1); noise(0.22, 0.12, 2400, 'bandpass', 0.02, 2); },
  // 둥둥… (상어 다가옴)
  shark: () => { tone('sawtooth', 82, 78, 0.35, 0.14); tone('sawtooth', 87, 83, 0.35, 0.14, 0.42); },
  buzz: () => { tone('sawtooth', 210, 240, 0.25, 0.012); tone('sawtooth', 230, 205, 0.2, 0.01, 0.12); },
  goal: () => {
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = getNoise(a); src.loop = true;
    f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    src.connect(f).connect(g).connect(sfxBus);
    src.start(t); src.stop(t + 2.7);
    [523, 659, 784, 1047, 784, 1047].forEach((fq, i) => tone('square', fq, fq, 0.14, 0.06, i * 0.12));
  },
};
let lastBoom = 0;

// ── 계속 나는 소리 (카트 엔진, 제트팩) ──
let engine = null, jet = null;
export function setEngine(on, speed = 0) {
  const a = audio(); if (!a) return;
  if (on && !engine) {
    const o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g).connect(sfxBus);
    o.start(); o2.start();
    engine = { o, o2, g };
  }
  if (!engine) return;
  const t = a.currentTime;
  engine.g.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.08);
  const f = 55 + Math.abs(speed) * 7;
  engine.o.frequency.setTargetAtTime(f, t, 0.05);
  engine.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
}
export function setJet(on) {
  const a = audio(); if (!a) return;
  if (on && !jet) {
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = getNoise(a); src.loop = true;
    f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
    g.gain.value = 0;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    jet = { g };
  }
  if (jet) jet.g.gain.setTargetAtTime(on ? 0.22 : 0, a.currentTime, 0.05);
}

// ── 배경 음악: 밝은 8마디 반복 ──
let musicOn = false, musicTimer = null, nextNoteTime = 0, noteIndex = 0;
const BPM = 128, STEP = 60 / BPM / 2; // 8분음표
// 음 높이: 0 = 쉼, 그 외는 MIDI 번호
const MELODY = [72, 0, 76, 79, 81, 79, 76, 0, 74, 0, 77, 81, 79, 0, 76, 74,
  72, 0, 76, 79, 84, 83, 81, 79, 77, 76, 74, 76, 72, 0, 0, 0,
  76, 0, 79, 84, 83, 81, 79, 0, 77, 0, 81, 84, 83, 81, 79, 77,
  76, 79, 77, 74, 72, 74, 76, 79, 77, 74, 71, 74, 72, 0, 0, 0];
const BASS = [48, 55, 48, 55, 45, 52, 45, 52, 41, 48, 41, 48, 43, 50, 43, 50];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
function scheduleMusic() {
  const a = audio(); if (!a) return;
  while (nextNoteTime < a.currentTime + 0.25) {
    const i = noteIndex % MELODY.length, t = nextNoteTime - a.currentTime;
    const m = MELODY[i];
    if (m) tone('triangle', midi(m), midi(m), STEP * 1.6, 0.5, t, musicBus);
    if (i % 2 === 0) {
      const b = BASS[(i / 2 | 0) % BASS.length];
      tone('sine', midi(b), midi(b), STEP * 1.8, 0.7, t, musicBus);
    }
    if (i % 4 === 2) {
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), tt = nextNoteTime;
      src.buffer = getNoise(a); f.type = 'highpass'; f.frequency.value = 7000;
      g.gain.setValueAtTime(0.18, tt); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05);
      src.connect(f).connect(g).connect(musicBus); src.start(tt, Math.random()); src.stop(tt + 0.06);
    }
    nextNoteTime += STEP;
    noteIndex++;
  }
}
export function setMusic(on) {
  const a = audio(); if (!a) return;
  musicOn = on;
  if (on && !musicTimer) {
    nextNoteTime = a.currentTime + 0.1;
    musicTimer = setInterval(scheduleMusic, 60);
  } else if (!on && musicTimer) {
    clearInterval(musicTimer); musicTimer = null;
  }
}
export const toggleMusic = () => { setMusic(!musicOn); return musicOn; };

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

let lastStep = 0;
export const sfx = {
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
};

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

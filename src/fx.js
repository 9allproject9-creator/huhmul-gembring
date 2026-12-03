// 화면 효과: 파티클(연기·물보라·색종이·하트·반짝이·불꽃놀이·폭발·방귀 구름) + 화면 글자
import { THREE, scene, rand, pick, canvasTex, textTexture } from './core.js';

const parts = [];
const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
const planeGeo = new THREE.PlaneGeometry(1, 1);
const octaGeo = new THREE.OctahedronGeometry(1, 0);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const basic = new Map();
const basicMat = (c) => { if (!basic.has(c)) basic.set(c, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); return basic.get(c); };

// opts: { geo, mat, pos, vel, life, grav, drag, scale0, scale1, spin, fade, op }
function spawn(o) {
  const m = new THREE.Mesh(o.geo ?? sphereGeo, o.mat);
  m.position.copy(o.pos);
  m.scale.setScalar(o.scale0 ?? 0.2);
  if (o.rot) m.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
  scene.add(m);
  const p = { m, vel: o.vel.clone(), life: o.life ?? 1, max: o.life ?? 1, grav: o.grav ?? 0, drag: o.drag ?? 0, s0: o.scale0 ?? 0.2, s1: o.scale1 ?? 0, spin: o.spin ?? 0, fade: o.fade ?? false, op: o.op ?? 0.9 };
  parts.push(p);
  return p;
}
const _v = new THREE.Vector3(), _r = new THREE.Vector3();
const rv = (s = 1) => _r.set(rand(-s, s), rand(-s, s), rand(-s, s));
const puffMats = [];
function puffMat() { const m = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, transparent: true, opacity: 0.9, roughness: 1, depthWrite: false }); puffMats.push(m); return m; }

const ZERO = new THREE.Vector3();
export function puff(pos, n = 10, push = ZERO, color, size = 1) {
  for (let i = 0; i < n; i++) {
    const m = puffMat(); if (color) m.color.set(color);
    spawn({ mat: m, pos: _v.copy(pos).add(new THREE.Vector3(rand(-0.4, 0.4), rand(-0.3, 0.3), rand(-0.4, 0.4))), vel: new THREE.Vector3(rand(-2, 2), rand(0, 2.5), rand(-2, 2)).addScaledVector(push ?? ZERO, rand(2, 6)), life: rand(0.8, 1.3), drag: 2, scale0: 0.35 * size, scale1: 2.0 * size, fade: true });
  }
}
const waterMat = new THREE.MeshStandardMaterial({ color: 0xbfe9ff, roughness: 0.1, transparent: true, opacity: 0.85 });
export function splash(pos, n = 26, power = 1) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), r = rand(1, 4) * power;
    spawn({ mat: waterMat, pos, vel: new THREE.Vector3(Math.cos(a) * r, rand(4, 9) * power, Math.sin(a) * r), life: rand(0.6, 1.1), grav: -22, scale0: rand(0.08, 0.18) * Math.max(1, power * 0.8), scale1: 0.02 });
  }
}
const CONFETTI = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xffffff];
export function confetti(pos, n = 70, spread = 6) {
  for (let i = 0; i < n; i++) {
    spawn({ geo: planeGeo, mat: basicMat(pick(CONFETTI)), pos: _v.copy(pos).add(new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1))), vel: new THREE.Vector3(rand(-spread, spread), rand(5, 12), rand(-spread, spread)), life: rand(1.6, 2.6), grav: -9, drag: 1.6, scale0: rand(0.15, 0.28), scale1: 0.1, spin: rand(4, 10), rot: true });
  }
}
export function sparkles(pos, n = 20, color = 0xfff3a0, speed = 4) {
  const mt = basicMat(color);
  for (let i = 0; i < n; i++) {
    spawn({ geo: octaGeo, mat: mt, pos, vel: new THREE.Vector3(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1, speed)), life: rand(0.5, 1.0), drag: 2.5, scale0: rand(0.08, 0.16), scale1: 0, spin: 8 });
  }
}
const flameMats = [0xffe066, 0xff922b, 0xff6b6b].map((c) => new THREE.MeshBasicMaterial({ color: c }));
export function flame(pos, dir) {
  spawn({ mat: pick(flameMats), pos, vel: dir.clone().multiplyScalar(rand(5, 8)).add(new THREE.Vector3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6))), life: rand(0.18, 0.32), scale0: rand(0.12, 0.2), scale1: 0.02 });
}
const heartTex = canvasTex(64, 64, (c) => { c.font = '52px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('❤️', 32, 36); });
export function hearts(pos, n = 6) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false }));
    s.position.copy(pos).add(new THREE.Vector3(rand(-0.6, 0.6), rand(0, 0.5), rand(-0.6, 0.6)));
    s.scale.setScalar(0.4);
    scene.add(s);
    parts.push({ m: s, vel: new THREE.Vector3(rand(-0.5, 0.5), rand(1.5, 2.5), rand(-0.5, 0.5)), life: rand(1.2, 1.8), max: 1.6, grav: 0, drag: 0.5, s0: 0.45, s1: 0.25, spin: 0, fade: true, op: 0.95 });
  }
}

// ── 스프라이트 파티클 (불덩이·연기·방귀) ──
const softTex = (stops) => canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [o, col] of stops) g.addColorStop(o, col); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
const fireTex = softTex([[0, 'rgba(255,255,240,1)'], [0.25, 'rgba(255,225,130,0.95)'], [0.6, 'rgba(255,130,40,0.5)'], [1, 'rgba(255,60,0,0)']]);
const smokeTex = softTex([[0, 'rgba(255,255,255,0.95)'], [0.45, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]);
function spriteP(tex, color, pos, vel, life, s0, s1, o = {}) {
  const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: o.op ?? 0.9, fog: !o.add });
  m.rotation = rand(0, 6.28);
  const s = new THREE.Sprite(m);
  s.position.copy(pos); s.scale.setScalar(s0);
  scene.add(s);
  parts.push({ m: s, vel: vel.clone(), life, max: life, grav: o.grav ?? 0, drag: o.drag ?? 0, s0, s1, spin: 0, fade: true, op: o.op ?? 0.9 });
}

// 쾅! (불덩이 + 검은 연기 + 파편 + 충격파 + 번쩍)
const debrisMats = [0x2b2b2b, 0x4a4a4a, 0x8a8a8a, 0xff922b].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
const ringGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
const flash = new THREE.PointLight(0xffb15c, 0, 60, 1.6);
flash.castShadow = false;
scene.add(flash);
let flashT = 0, flashPeak = 0;
const UPV = new THREE.Vector3(0, 1, 0);
export function explosion(pos, size = 1) {
  const n = Math.round(16 * size);
  for (let i = 0; i < n; i++) {
    const vel = rv(1).normalize().multiplyScalar(rand(3, 9) * size).addScaledVector(UPV, rand(2, 5));
    spriteP(fireTex, pick([0xffffff, 0xffe8a3, 0xffb347, 0xff7b39]), _v.copy(pos).add(rv(0.8 * size)), vel, rand(0.45, 0.85), rand(1.0, 1.8) * size, rand(4, 6.5) * size, { add: true, drag: 3 });
  }
  for (let i = 0; i < Math.round(10 * size); i++) {
    spriteP(smokeTex, pick([0x2f2f2f, 0x474747, 0x5f5f5f]), _v.copy(pos).add(rv(size)), new THREE.Vector3(rand(-3, 3), rand(2.5, 6), rand(-3, 3)).multiplyScalar(size), rand(1.8, 3.0), rand(1.4, 2.4) * size, rand(6, 9) * size, { op: 0.72, drag: 1.4 });
  }
  for (let i = 0; i < 12; i++) {
    spawn({ geo: boxGeo, mat: pick(debrisMats), pos, vel: rv(1).normalize().multiplyScalar(rand(7, 15)).addScaledVector(UPV, rand(4, 9)), life: rand(1.2, 2.0), grav: -22, scale0: rand(0.12, 0.3), scale1: 0.08, spin: rand(6, 14), rot: true });
  }
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  ring.position.copy(pos); ring.position.y -= 0.6 * size;
  ring.scale.setScalar(1);
  scene.add(ring);
  parts.push({ m: ring, vel: new THREE.Vector3(), life: 0.4, max: 0.4, grav: 0, drag: 0, s0: 1, s1: 12 * size, spin: 0, fade: true, op: 0.8 });
  flash.position.copy(pos); flash.position.y += 1.5;
  flashPeak = 260 * size; flashT = 0.4; flash.intensity = flashPeak;
}
// 불타는 잔해 위 불꽃 한 송이
export function fire(pos, size = 1) {
  spriteP(fireTex, pick([0xffe8a3, 0xffb347, 0xff7b39]), pos, new THREE.Vector3(rand(-0.4, 0.4), rand(2, 3.5), rand(-0.4, 0.4)), rand(0.35, 0.7), rand(0.7, 1.1) * size, 0.2 * size, { add: true });
}
export function smoke(pos, size = 1, color = 0x3a3a3a) {
  spriteP(smokeTex, color, pos, new THREE.Vector3(rand(-0.5, 0.5), rand(1.5, 2.6), rand(-0.5, 0.5)), rand(1.6, 2.6), 0.8 * size, 3.2 * size, { op: 0.55, drag: 0.6 });
}
// 뿡! 방귀 구름 (power 0~1)
const FART_COLS = [0xb8c46a, 0xa69a5c, 0xcdd68f, 0x9fb35a];
export function fartCloud(pos, dir, power = 0.4) {
  const n = Math.round(7 + power * 14);
  for (let i = 0; i < n; i++) {
    const vel = new THREE.Vector3().copy(dir).multiplyScalar(rand(1.5, 4) * (0.6 + power)).add(rv(1.2));
    spriteP(smokeTex, pick(FART_COLS), _v.copy(pos).add(rv(0.25)), vel, rand(1.0, 1.9) * (0.8 + power * 0.5), rand(0.35, 0.6), rand(1.6, 2.6) * (0.7 + power * 0.9), { op: 0.75, drag: 2.2 });
  }
}
// 물속 방귀 = 뽀글뽀글
export function bubbles(pos, n = 14) {
  for (let i = 0; i < n; i++) spawn({ mat: waterMat, pos: _v.copy(pos).add(rv(0.4)), vel: new THREE.Vector3(rand(-0.6, 0.6), rand(2, 4), rand(-0.6, 0.6)), life: rand(0.5, 1.0), grav: 2, scale0: rand(0.08, 0.2), scale1: 0.25 });
}

// 공중에 떠오르는 글자 ("뿡!", "호로록!")
const wordCache = new Map();
export function wordPop(text, pos, color = '#fff3bf', size = 0.75) {
  const keyW = text + color;
  let t = wordCache.get(keyW);
  if (!t) { t = textTexture(text, { size: 64, bg: null, color, stroke: '#3a1d00', strokeW: 12 }); wordCache.set(keyW, t); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.tex, transparent: true, depthTest: false, fog: false }));
  s.renderOrder = 30;
  s.position.copy(pos);
  scene.add(s);
  parts.push({ m: s, vel: new THREE.Vector3(rand(-0.3, 0.3), 1.8, rand(-0.3, 0.3)), life: 1.1, max: 1.1, grav: 0, drag: 0.6, s0: size * 0.6, s1: size * 1.15, spin: 0, fade: true, op: 1, aspect: t.w / t.h });
}

// 불꽃놀이 (점 구름)
const fireworks = [];
const dotTex = canvasTex(32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); });
export function firework(pos, color = pick(CONFETTI), n = 110, size = 1.0) {
  const geo = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3), vel = [];
  for (let i = 0; i < n; i++) {
    p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
    vel.push(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(9, 14) * size));
  }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ color, size: 1.1 * size, map: dotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const pts = new THREE.Points(geo, m);
  pts.frustumCulled = false;
  scene.add(pts);
  fireworks.push({ pts, vel, life: 2.2 });
}

export function updateFx(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    p.vel.y += p.grav * dt;
    if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
    p.m.position.addScaledVector(p.vel, dt);
    const k = 1 - Math.max(p.life, 0) / p.max;
    const sc = Math.max(0.001, p.s0 + (p.s1 - p.s0) * k);
    if (p.aspect) p.m.scale.set(sc * p.aspect, sc, 1); else p.m.scale.setScalar(sc);
    if (p.spin) { p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * 0.7 * dt; }
    if (p.fade) p.m.material.opacity = Math.max(0, p.life / p.max) * p.op;
    if (p.life <= 0) {
      scene.remove(p.m);
      if (p.fade) p.m.material.dispose();
      parts.splice(i, 1);
    }
  }
  for (let i = fireworks.length - 1; i >= 0; i--) {
    const f = fireworks[i];
    f.life -= dt;
    const arr = f.pts.geometry.attributes.position.array;
    for (let j = 0; j < f.vel.length; j++) {
      const v = f.vel[j];
      v.y -= 6 * dt; v.multiplyScalar(1 - 1.2 * dt);
      arr[j * 3] += v.x * dt; arr[j * 3 + 1] += v.y * dt; arr[j * 3 + 2] += v.z * dt;
    }
    f.pts.geometry.attributes.position.needsUpdate = true;
    f.pts.material.opacity = Math.min(1, f.life / 1.2);
    if (f.life <= 0) { scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); fireworks.splice(i, 1); }
  }
  if (flashT > 0) { flashT -= dt; flash.intensity = flashT > 0 ? flashPeak * (flashT / 0.4) ** 2 : 0; }
}
export const fxCount = () => parts.length;

// ── 화면 글자 ──
const popupEl = document.getElementById('popup') ?? document.createElement('div');
let popupTimer = 0;
export function popup(text, color) {
  popupEl.textContent = text;
  popupEl.style.color = color ?? '';
  popupEl.classList.remove('show');
  void popupEl.offsetWidth;
  popupEl.classList.add('show');
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => popupEl.classList.remove('show'), 1000);
}
const toastEl = document.getElementById('toast') ?? document.createElement('div');
let toastTimer = 0;
export function toast(html, ms = 2600) {
  toastEl.innerHTML = html;
  toastEl.classList.remove('show');
  void toastEl.offsetWidth;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

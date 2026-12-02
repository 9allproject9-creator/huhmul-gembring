// 화면 효과: 파티클(연기·물보라·색종이·하트·반짝이·불꽃놀이) + 화면 글자
import { THREE, scene, rand, pick, canvasTex } from './core.js';

const parts = [];
const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
const planeGeo = new THREE.PlaneGeometry(1, 1);
const octaGeo = new THREE.OctahedronGeometry(1, 0);
const basic = new Map();
const basicMat = (c) => { if (!basic.has(c)) basic.set(c, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); return basic.get(c); };

// opts: { geo, mat, pos, vel, life, grav, drag, scale0, scale1, spin, fade }
function spawn(o) {
  const m = new THREE.Mesh(o.geo ?? sphereGeo, o.mat);
  m.position.copy(o.pos);
  m.scale.setScalar(o.scale0 ?? 0.2);
  if (o.rot) m.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
  scene.add(m);
  parts.push({ m, vel: o.vel.clone(), life: o.life ?? 1, max: o.life ?? 1, grav: o.grav ?? 0, drag: o.drag ?? 0, s0: o.scale0 ?? 0.2, s1: o.scale1 ?? 0, spin: o.spin ?? 0, fade: o.fade ?? false });
}
const _v = new THREE.Vector3();
const puffMats = [];
function puffMat() { const m = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, transparent: true, opacity: 0.9, roughness: 1, depthWrite: false }); puffMats.push(m); return m; }

const ZERO = new THREE.Vector3();
export function puff(pos, n = 10, push = ZERO, color, size = 1) {
  for (let i = 0; i < n; i++) {
    const m = puffMat(); if (color) m.color.set(color);
    spawn({ mat: m, pos: _v.copy(pos).add(new THREE.Vector3(rand(-0.4, 0.4), rand(-0.3, 0.3), rand(-0.4, 0.4))), vel: new THREE.Vector3(rand(-2, 2), rand(0, 2.5), rand(-2, 2)).addScaledVector(push, rand(2, 6)), life: rand(0.8, 1.3), drag: 2, scale0: 0.35 * size, scale1: 2.0 * size, fade: true });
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
    parts.push({ m: s, vel: new THREE.Vector3(rand(-0.5, 0.5), rand(1.5, 2.5), rand(-0.5, 0.5)), life: rand(1.2, 1.8), max: 1.6, grav: 0, drag: 0.5, s0: 0.45, s1: 0.25, spin: 0, fade: true });
  }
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
    if (p.m.isSprite) p.m.scale.setScalar(p.s0 + (p.s1 - p.s0) * k);
    else p.m.scale.setScalar(Math.max(0.001, p.s0 + (p.s1 - p.s0) * k));
    if (p.spin) { p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * 0.7 * dt; }
    if (p.fade) p.m.material.opacity = Math.max(0, p.life / p.max) * 0.9;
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
}

// ── 화면 글자 ──
const popupEl = document.getElementById('popup');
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
const toastEl = document.getElementById('toast');
let toastTimer = 0;
export function toast(html, ms = 2600) {
  toastEl.innerHTML = html;
  toastEl.classList.remove('show');
  void toastEl.offsetWidth;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

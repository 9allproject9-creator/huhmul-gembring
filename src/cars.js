// 펑펑 자동차·드럼통: 세게 부딪히면 쾅! 폭발 반동으로 겜브링이 하늘 높이 슝~
//   주차장 차 24대를 땅에 안 닿고 연달아 터뜨리면 연쇄 폭발!
import { THREE, RAPIER, world, scene, game, G, groups, GROUPS, mat, canvasTex, rand, pick, rq, FONT } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { heightAt, waterAt } from './town.js';
import { sfx } from './audio.js';
import { explosion, fire, smoke, puff, popup, toast, confetti, sparkles } from './fx.js';
import { emit } from './events.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const GHOST = groups(G.PROPS, G.WORLD | G.PROPS | G.NPC | G.KART); // 막 터진 차는 잠깐 겜브링을 통과
const PAINTS = [0xe03131, 0x1c7ed6, 0x2f9e44, 0xf76707, 0x7048e8, 0xe64980, 0x0ca678, 0xf1f3f5, 0x343a40, 0xfab005, 0x4dabf7, 0x82c91e, 0xff8787, 0x5c7cfa];
const LINES = ['펑!!', '콰광!!', '쾅!!', '빵!!', '콰콰쾅!!'];

// ───────────── 모양 ─────────────
const rb = (w, h, d, r = 0.14) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function place(g, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rx, ry, rz)));
  return g.translate(x, y, z);
}
function wheels(P, list, r, w) {
  for (const [x, z] of list) for (const s of [-1, 1]) {
    P.dark.push(place(new THREE.CylinderGeometry(r, r, w, 16), s * x, r, z, 0, 0, Math.PI / 2));
    P.chrome.push(place(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 12), s * x, r, z, 0, 0, Math.PI / 2));
  }
}
function lights(P, x, y, zf, zb) {
  for (const s of [-1, 1]) {
    P.head.push(place(new THREE.SphereGeometry(0.11, 10, 8).scale(1.25, 0.8, 0.5), s * x, y, zf));
    P.tail.push(place(box(0.3, 0.13, 0.06), s * x, y + 0.04, zb));
  }
}
const pillars = (P, x, y, h, zs) => { for (const z of zs) for (const s of [-1, 1]) P.paint.push(place(box(0.09, h, 0.09), s * x, y, z)); };
const bumpers = (P, w, y, z) => P.dark.push(place(rb(w, 0.2, 0.22, 0.08), 0, y, z), place(rb(w, 0.2, 0.22, 0.08), 0, y, -z));

function sedanBody(P) {
  P.paint.push(place(rb(1.86, 0.6, 4.3, 0.22), 0, 0.66, 0));
  P.glass.push(place(rb(1.6, 0.48, 2.0, 0.08), 0, 1.2, -0.2));
  P.paint.push(place(rb(1.66, 0.12, 2.1, 0.05), 0, 1.5, -0.2));
  pillars(P, 0.78, 1.2, 0.48, [0.78, -1.18]);
  bumpers(P, 1.9, 0.42, 2.14);
  wheels(P, [[0.86, 1.4], [0.86, -1.4]], 0.35, 0.27);
  lights(P, 0.62, 0.76, 2.14, -2.16);
}
// cols: [반x, 반y, 반z, x, y, z] (몸체 원점 = 바닥)
const TYPES = {
  hatch: {
    L: 3.7, W: 1.8, roofY: 1.62, size: 1, mass: 800,
    cols: [[0.9, 0.5, 1.85, 0, 0.5, 0], [0.8, 0.3, 0.95, 0, 1.3, -0.3]],
    build(P) {
      P.paint.push(place(rb(1.8, 0.62, 3.7, 0.24), 0, 0.68, 0));
      P.glass.push(place(rb(1.56, 0.5, 1.8, 0.08), 0, 1.25, -0.3));
      P.paint.push(place(rb(1.62, 0.12, 1.9, 0.05), 0, 1.55, -0.3));
      pillars(P, 0.76, 1.25, 0.5, [0.56, -1.16]);
      bumpers(P, 1.84, 0.42, 1.84);
      wheels(P, [[0.84, 1.15], [0.84, -1.15]], 0.34, 0.26);
      lights(P, 0.58, 0.8, 1.84, -1.86);
    },
  },
  sedan: { L: 4.3, W: 1.86, roofY: 1.56, size: 1, mass: 900, cols: [[0.93, 0.48, 2.15, 0, 0.48, 0], [0.82, 0.3, 1.05, 0, 1.26, -0.2]], build: sedanBody },
  van: {
    L: 4.6, W: 1.92, roofY: 2.0, size: 1.15, mass: 1100,
    cols: [[0.96, 0.55, 2.3, 0, 0.55, 0], [0.95, 0.45, 1.7, 0, 1.55, -0.45]],
    build(P) {
      P.paint.push(place(rb(1.92, 0.72, 4.6, 0.22), 0, 0.74, 0));
      P.paint.push(place(rb(1.9, 0.95, 3.3, 0.18), 0, 1.52, -0.62));
      P.glass.push(place(rb(1.74, 0.62, 1.1, 0.1), 0, 1.4, 1.25));
      P.glass.push(place(rb(1.94, 0.42, 1.7, 0.05), 0, 1.62, -0.4));
      P.paint.push(place(rb(1.8, 0.12, 1.2, 0.05), 0, 1.76, 1.2));
      bumpers(P, 1.96, 0.45, 2.3);
      wheels(P, [[0.88, 1.5], [0.88, -1.5]], 0.38, 0.28);
      lights(P, 0.66, 0.86, 2.3, -2.31);
    },
  },
  police: {
    L: 4.3, W: 1.86, roofY: 1.72, size: 1, mass: 900, paint: 0xf8f9fa,
    cols: [[0.93, 0.48, 2.15, 0, 0.48, 0], [0.82, 0.3, 1.05, 0, 1.26, -0.2]],
    build(P) {
      sedanBody(P);
      P.dark.push(place(rb(1.9, 0.24, 2.3, 0.05), 0, 0.76, 0.1));
      P.chrome.push(place(box(1.1, 0.1, 0.36), 0, 1.6, -0.2));
      P.lightR.push(place(rb(0.46, 0.15, 0.3, 0.05), -0.28, 1.7, -0.2));
      P.lightB.push(place(rb(0.46, 0.15, 0.3, 0.05), 0.28, 1.7, -0.2));
    },
  },
  taxi: {
    L: 4.3, W: 1.86, roofY: 1.82, size: 1, mass: 900, paint: 0xfcc419,
    cols: [[0.93, 0.48, 2.15, 0, 0.48, 0], [0.82, 0.3, 1.05, 0, 1.26, -0.2]],
    build(P) { sedanBody(P); P.sign.push(place(rb(0.74, 0.26, 0.34, 0.05), 0, 1.69, -0.2)); },
  },
  truck: {
    L: 6.8, W: 2.2, roofY: 2.5, size: 1.6, mass: 2600, paint: 0xe03131, blastR: 11,
    cols: [[1.1, 0.6, 3.4, 0, 0.6, 0], [1.08, 0.7, 3.2, 0, 1.8, -0.1]],
    build(P) {
      P.paint.push(place(rb(2.2, 0.8, 6.8, 0.2), 0, 0.86, 0));
      P.paint.push(place(rb(2.16, 1.2, 1.9, 0.2), 0, 1.86, 2.3));
      P.glass.push(place(rb(2.18, 0.52, 1.5, 0.06), 0, 2.02, 2.35));
      P.paint.push(place(rb(2.16, 1.0, 4.4, 0.16), 0, 1.72, -1.1));
      for (const s of [-1, 1]) P.chrome.push(place(box(0.08, 0.08, 4.6), 0.3 * s, 2.32, -0.9));
      for (let i = 0; i < 9; i++) P.chrome.push(place(box(0.6, 0.05, 0.05), 0, 2.32, -3.0 + i * 0.52));
      bumpers(P, 2.24, 0.5, 3.42);
      wheels(P, [[1.0, 2.3], [1.0, -1.4], [1.0, -2.6]], 0.5, 0.32);
      lights(P, 0.8, 1.0, 3.42, -3.43);
      P.lightR.push(place(rb(0.5, 0.18, 0.34, 0.05), -0.32, 2.56, 2.3));
      P.lightB.push(place(rb(0.5, 0.18, 0.34, 0.05), 0.32, 2.56, 2.3));
    },
  },
};
const BARREL = { L: 0.86, W: 0.86, roofY: 1.0, size: 0.8, blastR: 6.5, chainR: 3.0 };

const MATS = {
  glass: new THREE.MeshStandardMaterial({ color: 0x9fd4f5, roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.86 }),
  dark: mat(0x1f2226, { roughness: 0.85 }),
  chrome: mat(0xdee2e6, { metalness: 0.9, roughness: 0.2 }),
  head: new THREE.MeshStandardMaterial({ color: 0xfffbe6, emissive: 0xfff3bf, emissiveIntensity: 0.6 }),
  tail: new THREE.MeshStandardMaterial({ color: 0xff6b6b, emissive: 0xc92a2a, emissiveIntensity: 0.6 }),
  sign: new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: 0x332200, map: canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#fff3bf'; c.fillRect(0, 0, w, h); c.fillStyle = '#212529'; c.font = `900 64px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('택시', w / 2, h / 2 + 3); }) }),
  burnt: mat(0x2b2622, { roughness: 1 }),
  burntGlass: mat(0x101010, { roughness: 0.9 }),
};
const paintMat = (c) => mat(c, { roughness: 0.3, metalness: 0.25 });
const geoCache = {};
function geoFor(type) {
  if (geoCache[type]) return geoCache[type];
  const P = { paint: [], glass: [], dark: [], chrome: [], head: [], tail: [], lightR: [], lightB: [], sign: [] };
  TYPES[type].build(P);
  const out = {};
  for (const k in P) if (P[k].length) out[k] = mergeGeometries(P[k].map((g) => (g.index ? g.toNonIndexed() : g)));
  return (geoCache[type] = out);
}
const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.0, 22).translate(0, 0.5, 0);
const barrelRingGeo = mergeGeometries([0.22, 0.78].map((y) => new THREE.TorusGeometry(0.425, 0.035, 6, 22).rotateX(Math.PI / 2).translate(0, y, 0)));
const barrelSide = new THREE.MeshStandardMaterial({
  roughness: 0.45, metalness: 0.3,
  map: canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#d6332b'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffd43b'; c.fillRect(0, h * 0.36, w, h * 0.3);
    for (const x of [w * 0.25, w * 0.75]) {
      c.fillStyle = '#212529'; c.beginPath(); c.moveTo(x, h * 0.38); c.lineTo(x + 14, h * 0.64); c.lineTo(x - 14, h * 0.64); c.closePath(); c.fill();
      c.fillStyle = '#ffd43b'; c.beginPath(); c.arc(x, h * 0.57, 4, 0, 7); c.fill();
    }
  }),
});
const barrelTop = mat(0xa61e1e, { roughness: 0.5, metalness: 0.3 });
const scorchMat = new THREE.MeshBasicMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  map: canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(18,14,10,0.85)'); g.addColorStop(0.6, 'rgba(26,20,14,0.45)'); g.addColorStop(1, 'rgba(26,20,14,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }),
});
const scorchGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

// ───────────── 만들기 ─────────────
function makeCar(spot, kind) {
  const type = spot.type ?? (kind === 'lot' ? pick(['hatch', 'sedan', 'sedan', 'van', 'hatch', 'sedan']) : pick(['sedan', 'hatch', 'van']));
  const def = TYPES[type];
  const color = def.paint ?? pick(PAINTS);
  const group = new THREE.Group(), meshes = {}, G2 = geoFor(type);
  for (const k in G2) {
    const material = k === 'paint' ? paintMat(color)
      : k === 'lightR' ? new THREE.MeshStandardMaterial({ color: 0xff4d4d, emissive: 0xff1a1a, emissiveIntensity: 1 })
        : k === 'lightB' ? new THREE.MeshStandardMaterial({ color: 0x4dabf7, emissive: 0x1a6dff, emissiveIntensity: 1 }) : MATS[k];
    const m = new THREE.Mesh(G2[k], material);
    m.castShadow = k !== 'glass'; m.receiveShadow = true;
    group.add(m); meshes[k] = m;
  }
  scene.add(group);
  const y0 = Math.max(0.08, heightAt(spot.x, spot.z)) + 0.02;
  _q.setFromAxisAngle(UP, spot.yaw);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(spot.x, y0, spot.z).setRotation(rq(_q)).setLinearDamping(0.15).setAngularDamping(0.5));
  const vol = def.cols.reduce((s, c) => s + 8 * c[0] * c[1] * c[2], 0);
  const cols = def.cols.map(([hx, hy, hz, x, y, z]) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z)
    .setDensity(def.mass / vol).setFriction(0.8).setRestitution(0.1).setCollisionGroups(GROUPS.props), body));
  return { kind, type, def, color, spot, body, cols, group, meshes, alive: true, y0, prevVy: 0, burnT: 0, smokeT: 0, fireAcc: 0, smokeAcc: 0, respawnT: 0, fuse: 0, ghostT: 0, scorch: null, barrel: false, balloons: 0 };
}
function makeBarrel([x, z]) {
  const group = new THREE.Group();
  const can = new THREE.Mesh(barrelGeo, [barrelSide, barrelTop, barrelTop]);
  const rings = new THREE.Mesh(barrelRingGeo, mat(0x8f1d18, { roughness: 0.5, metalness: 0.4 }));
  group.add(can, rings);
  group.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(group);
  const y0 = Math.max(0.08, heightAt(x, z)) + 0.01;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y0, z).setLinearDamping(0.2).setAngularDamping(0.4));
  const col = world.createCollider(RAPIER.ColliderDesc.cylinder(0.5, 0.42).setTranslation(0, 0.5, 0).setDensity(70).setFriction(0.7).setRestitution(0.15).setCollisionGroups(GROUPS.props), body);
  return { kind: 'barrel', type: 'barrel', def: BARREL, spot: { x, z, yaw: 0 }, body, cols: [col], group, meshes: {}, alive: true, y0, prevVy: 0, burnT: 0, smokeT: 0, fireAcc: 0, smokeAcc: 0, respawnT: 0, fuse: 0, ghostT: 0, scorch: null, barrel: true, balloons: 0 };
}

export function createCars(town) {
  const list = [], byBody = new Map(), byCollider = new Map();
  const add = (c) => { list.push(c); byBody.set(c.body.handle, c); for (const col of c.cols) byCollider.set(col.handle, c); return c; };
  for (const s of town.lotSpots) add(makeCar(s, 'lot'));
  for (const s of town.streetCarSpots) add(makeCar(s, 'street'));
  for (const s of town.barrelSpots) add(makeBarrel(s));
  const lotCars = list.filter((c) => c.kind === 'lot');
  const lot = { total: lotCars.length, alive: lotCars.length, autoT: 0, padCd: 0 };
  const chain = { n: 0, best: 0 };
  const probe = { kind: '', pos: new THREE.Vector3(), vel: new THREE.Vector3(), prev: new THREE.Vector3() };
  const kartPrev = new Map();

  function wreckLook(car, burnt) {
    const m = car.meshes;
    if (m.paint) m.paint.material = burnt ? MATS.burnt : paintMat(car.color);
    if (m.glass) m.glass.material = burnt ? MATS.burntGlass : MATS.glass;
    if (m.head) m.head.material = burnt ? MATS.burnt : MATS.head;
    if (m.tail) m.tail.material = burnt ? MATS.burnt : MATS.tail;
    if (m.sign) m.sign.material = burnt ? MATS.burnt : MATS.sign;
    for (const k of ['lightR', 'lightB']) if (m[k]) m[k].material.emissiveIntensity = burnt ? 0 : 1;
  }

  // 차 상자 안에 있는지 (차 기준 좌표)
  function inBox(car, pos, mH, mTop, out = _v) {
    const t = car.body.translation(), r = car.body.rotation(), d = car.def;
    _q.set(r.x, r.y, r.z, r.w).invert();
    out.set(pos.x - t.x, pos.y - t.y, pos.z - t.z).applyQuaternion(_q);
    return Math.abs(out.x) < d.W / 2 + mH && Math.abs(out.z) < d.L / 2 + mH && out.y > -0.4 && out.y < d.roofY + mTop;
  }

  // 겜브링을 위로 뻥! (폭발 반동)
  function launchPlayer(car, cause) {
    const p = game.player;
    const from = p.flight?.from ?? null;
    chain.n = from ? chain.n + 1 : 1;
    chain.best = Math.max(chain.best, chain.n);
    const lv = cause.vel;
    // 거의 위로만 뻥 (옆으로는 조금만) → 내려오면서 WASD로 다음 차 고르기
    const h = _v2.set(lv.x, 0, lv.z).multiplyScalar(0.2);
    if (h.length() > 4.5) h.setLength(4.5);
    const vy = (car.barrel ? 17 : 22) + rand(0, 3) + (car.def.size > 1.3 ? 5 : 0);
    p.launch(new THREE.Vector3(h.x, vy, h.z), { line: chain.n >= 2 ? `${chain.n}연쇄!!` : pick(LINES), flight: 'blast' });
    p.shake = Math.max(p.shake, 0.85);
    if (chain.n >= 2) sfx.cheer();
    emit('carHit', { car, from, chain: chain.n });
    emit('chain', chain.n);
  }

  // 폭풍: 주변 모든 걸 밀어내고, 가까운 드럼통·차는 연쇄로 터짐
  function blast(c, R, power, src, skipPlayer) {
    const p = game.player;
    const away = (pos, out) => { out.set(pos.x - c.x, 0, pos.z - c.z); const l = out.length(); if (l > 1e-3) out.divideScalar(l); else out.set(rand(-1, 1), 0, rand(-1, 1)).normalize(); return l; };
    if (!skipPlayer && ['walk', 'swim', 'ragdoll', 'kart'].includes(p.mode)) {
      p.center(_v);
      const d = _v.distanceTo(c);
      if (d < R) {
        const s = 1 - d / R;
        away(_v, _v2);
        p.launch(new THREE.Vector3(_v2.x * (5 + 9 * s) * power, (7 + 10 * s) * power, _v2.z * (5 + 9 * s) * power), { line: '으아악!', flight: 'blast', add: p.mode === 'ragdoll' });
        p.shake = Math.max(p.shake, 0.5 + s * 0.4);
      }
    }
    for (const n of game.npcs?.list ?? []) {
      const pos = n.char.rag ? n.char.torsoBody().translation() : n.pos;
      const d = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z);
      if (d > R) continue;
      const s = 1 - d / R;
      away(pos, _v2);
      n.push(new THREE.Vector3(_v2.x * (6 + 10 * s) * power, (6 + 10 * s) * power, _v2.z * (6 + 10 * s) * power));
    }
    const impulse = (body, k, up) => {
      const t = body.translation(), d = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z);
      if (d > R) return d;
      const s = 1 - d / R, m = body.mass();
      away(t, _v2);
      body.applyImpulse({ x: _v2.x * k * s * power * m, y: up * s * power * m, z: _v2.z * k * s * power * m }, true);
      return d;
    };
    for (const k of game.karts ?? []) impulse(k.body, 9, 8);
    for (const d of town.dynamics) impulse(d.body, 10, 9);
    for (const it of town.instanced) for (const b of it.bodies) impulse(b, 9, 7);
    for (const car of list) {
      if (car === src || !car.body.isEnabled()) continue;
      const d = impulse(car.body, car.alive ? 2.5 : 4, car.alive ? 3 : 5);
      const chainR = src?.barrel || car.barrel ? (src?.def.chainR ?? 3.0) : 3.4;
      if (car.alive && d < chainR && !car.fuse) car.fuse = rand(0.12, 0.3);
    }
  }

  function explode(car, cause = {}) {
    if (!car.alive) return;
    car.alive = false; car.fuse = 0;
    const t = car.body.translation(), d = car.def, size = d.size;
    const c = _c.set(t.x, t.y + d.roofY * 0.45, t.z).clone();
    explosion(c, size);
    sfx.explode(size);
    game.explosions = (game.explosions ?? 0) + 1;
    const w = waterAt(t.x, t.z);
    if (car.barrel) {
      car.group.visible = false;
      car.body.setEnabled(false);
      car.respawnT = 25;
    } else {
      wreckLook(car, true);
      car.body.wakeUp();
      const m = car.body.mass();
      car.body.applyImpulse({ x: rand(-1.5, 1.5) * m, y: rand(6, 8.5) * m, z: rand(-1.5, 1.5) * m }, true);
      car.body.setAngvel({ x: rand(-2.5, 2.5), y: rand(-1.5, 1.5), z: rand(-2.5, 2.5) }, true);
      for (const col of car.cols) col.setCollisionGroups(GHOST);
      car.ghostT = 0.9;
      car.burnT = w && w.deep ? 0 : rand(6, 9); car.smokeT = 16;
      if (car.kind === 'street') car.respawnT = 35;
    }
    if (!w || !w.deep) {
      if (!car.scorch) { car.scorch = new THREE.Mesh(scorchGeo, scorchMat); scene.add(car.scorch); }
      const gy = Math.max(heightAt(t.x, t.z), car.kind === 'lot' || car.barrel ? 0.08 : 0);
      car.scorch.position.set(t.x, gy + 0.03, t.z);
      car.scorch.scale.setScalar(car.barrel ? 3.2 : 5.5 * size);
      car.scorch.visible = gy < t.y + 1.5;
    }
    let launched = false;
    if (cause.player) { launchPlayer(car, cause); launched = true; }
    blast(c, d.blastR ?? 8 * size, size, car, launched);
    if (car.kind === 'lot') {
      lot.alive--;
      emit('lotCount', lot.total - lot.alive, lot.total);
      if (lot.alive === 0) {
        lot.autoT = 15;
        setTimeout(() => {
          toast(`🎉 <b>주차장 차 ${lot.total}대 전부 폭파!</b><br><small>15초 뒤에 새 차가 들어와요 (초록 발판 = 바로 입고)</small>`, 5200);
          confetti(c.clone().add(_v.set(0, 3, 0)), 120, 9);
          sfx.fanfare();
        }, 500);
      }
    }
    emit('explode', car, cause);
  }

  function resetCar(car) {
    car.alive = true; car.fuse = 0; car.burnT = car.smokeT = 0; car.ghostT = 0; car.respawnT = 0; car.prevVy = 0;
    if (car.barrel) { car.body.setEnabled(true); car.group.visible = true; }
    else wreckLook(car, false);
    for (const col of car.cols) col.setCollisionGroups(GROUPS.props);
    _q.setFromAxisAngle(UP, car.spot.yaw);
    car.body.setTranslation({ x: car.spot.x, y: car.y0, z: car.spot.z }, true);
    car.body.setRotation(rq(_q), true);
    car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (car.scorch) car.scorch.visible = false;
    emit('carReset', car);
    puff(_v.set(car.spot.x, car.y0 + 0.8, car.spot.z), 8, undefined, undefined, car.barrel ? 0.8 : 1.4);
  }
  function resetLot() {
    for (const car of lotCars) {
      const t = car.body.translation();
      if (!car.alive || car.balloons || t.y < -3 || d2(t, car.spot) > 1.5) resetCar(car);
    }
    lot.alive = lot.total; lot.autoT = 0;
    emit('lotCount', 0, lot.total);
    sfx.honk();
    toast(`🚗 <b>새 차 ${lot.total}대 입고!</b> 대포 타고 또 펑펑!`, 2600);
  }

  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
  function readProbe() {
    const p = game.player;
    let kind = '';
    if (p.mode === 'ragdoll' && p.char.rag) { const b = p.char.torsoBody(); probe.pos.copy(b.translation()); probe.vel.copy(b.linvel()); kind = 'rag'; }
    else if (p.mode === 'walk') { probe.pos.copy(p.body.translation()); probe.vel.copy(p.body.linvel()); kind = 'walk'; }
    else if (p.mode === 'kart' && p.kart) { probe.pos.copy(p.kart.body.translation()); probe.vel.copy(p.kart.body.linvel()); kind = 'kart'; }
    if (kind !== probe.kind) probe.prev.copy(probe.vel);
    probe.kind = kind;
    return kind;
  }
  const RULE = { rag: [0.6, 0.7, 7], walk: [0.42, 1.05, 12.5], kart: [1.2, 0.8, 9] };

  const api = {
    list, lot, chain, byBody, byCollider,
    isCar: (colliderHandle) => !!byCollider.get(colliderHandle)?.alive,
    explode, blast, resetLot, resetCar,
    // 물리 한 칸 뒤 (world.step 다음)
    step(dt) {
      if (!game.started) return;
      const p = game.player;
      // 퓨즈 (연쇄 폭발은 살짝 늦게)
      for (const car of list) if (car.alive && car.fuse > 0) { car.fuse -= dt; if (car.fuse <= 0) explode(car, { chain: true }); }
      // 겜브링 충돌
      const kind = readProbe();
      if (kind) {
        const [mH, mTop, minSp] = RULE[kind];
        for (const car of list) {
          if (!car.alive || car.ghostT > 0) continue;
          if (d2(probe.pos, car.body.translation()) > 49) continue;
          if (!inBox(car, probe.pos, car.barrel ? mH + 0.25 : mH, mTop)) continue;
          const cv = car.body.linvel();
          const rel = Math.max(Math.hypot(probe.prev.x - cv.x, probe.prev.y - cv.y, probe.prev.z - cv.z), Math.hypot(probe.vel.x - cv.x, probe.vel.y - cv.y, probe.vel.z - cv.z));
          if (rel < (car.barrel ? minSp * 0.7 : minSp)) continue;
          explode(car, { player: true, vel: probe.prev.clone() });
          break;
        }
        probe.prev.copy(probe.vel);
      }
      // 빈 카트가 쾅
      for (const k of game.karts ?? []) {
        const v = k.body.linvel(), prev = kartPrev.get(k) ?? new THREE.Vector3(v.x, v.y, v.z);
        if (!k.driver) {
          const kt = k.body.translation();
          for (const car of list) {
            if (!car.alive || car.ghostT > 0 || d2(kt, car.body.translation()) > 49) continue;
            if (!inBox(car, kt, 1.2, 0.8)) continue;
            const cv = car.body.linvel();
            if (Math.hypot(prev.x - cv.x, prev.y - cv.y, prev.z - cv.z) > 11) { explode(car, { kart: true }); break; }
          }
        }
        kartPrev.set(k, prev.set(v.x, v.y, v.z));
      }
      // 하늘에서 떨어진 차 (풍선 놓침 등) → 쾅
      for (const car of list) {
        if (!car.alive || !car.body.isEnabled()) continue;
        const vy = car.body.linvel().y;
        if (car.prevVy < -11 && vy > car.prevVy + 7 && !car.balloons) { car.prevVy = 0; explode(car, { drop: true }); continue; }
        car.prevVy = vy;
      }
      // 연쇄 끝
      if (chain.n > 0 && !p.flight) {
        if (chain.n >= 3) toast(`💥 <b>${chain.n}연쇄 폭발!</b> ${chain.n >= 8 ? '전설이에요!!' : chain.n >= 5 ? '대단해요!' : '좋아요!'}`, 2400);
        chain.n = 0;
      }
      // 주차장 다시 채우기
      lot.padCd -= dt;
      if (p.mode === 'walk' && lot.padCd <= 0 && d2(p.body.translation(), town.lotReset) < 1.4 * 1.4 && lot.alive < lot.total) { lot.padCd = 3; resetLot(); }
      if (lot.autoT > 0) {
        lot.autoT -= dt;
        if (lot.autoT <= 0) {
          p.center(_v);
          if (_v.x > -24 && _v.x < 24 && _v.z > 20 && _v.z < 56 && _v.y < 4) lot.autoT = 2; else resetLot();
        }
      }
      for (const car of list) {
        if (car.ghostT > 0) { car.ghostT -= dt; if (car.ghostT <= 0) for (const col of car.cols) col.setCollisionGroups(GROUPS.props); }
        if (car.respawnT > 0) {
          car.respawnT -= dt;
          if (car.respawnT <= 0) { p.center(_v); if (d2(_v, car.spot) < 64) car.respawnT = 3; else resetCar(car); }
        }
        if (car.kind !== 'lot' && car.body.isEnabled() && car.body.translation().y < -20) resetCar(car);
      }
    },
    frame(dt) {
      const time = performance.now() / 1000;
      for (const car of list) {
        if (!car.group.visible) continue;
        const t = car.body.translation(), r = car.body.rotation();
        car.group.position.set(t.x, t.y, t.z);
        car.group.quaternion.set(r.x, r.y, r.z, r.w);
        if (car.alive && car.meshes.lightR) {
          const on = Math.floor(time * 4 + car.spot.x) % 2;
          car.meshes.lightR.material.emissiveIntensity = on ? 1.6 : 0.15;
          car.meshes.lightB.material.emissiveIntensity = on ? 0.15 : 1.6;
        }
        if (car.burnT > 0 || car.smokeT > 0) {
          _v.set(0, car.def.roofY * 0.8, 0).applyQuaternion(car.group.quaternion).add(car.group.position);
          if (car.burnT > 0) {
            car.burnT -= dt; car.fireAcc += dt * 16;
            while (car.fireAcc > 1) { car.fireAcc--; fire(_v2.copy(_v).add(_c.set(rand(-0.8, 0.8), rand(-0.3, 0.3), rand(-1.2, 1.2)).applyQuaternion(car.group.quaternion)), car.def.size); }
          }
          car.smokeT -= dt; car.smokeAcc += dt * (car.burnT > 0 ? 3 : 1.2);
          while (car.smokeAcc > 1) { car.smokeAcc--; smoke(_v2.copy(_v).setY(_v.y + 0.6), car.def.size, car.burnT > 0 ? 0x2f2f2f : 0x6a6a6a); }
        }
      }
    },
    // 테스트·미션용
    explodeAt(x, z, size = 1) { const c = new THREE.Vector3(x, heightAt(x, z) + 1, z); explosion(c, size); sfx.explode(size); blast(c, 8 * size, size, null, false); },
    sparkleLot() { for (const car of lotCars) if (car.alive) sparkles(car.body.translation(), 4, 0xffe066, 3); },
  };
  return api;
}

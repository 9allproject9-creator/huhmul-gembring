// 겜브링 마을: 땅·물·도로·건물·소품·놀이기구
import {
  THREE, RAPIER, world, scene, mat, canvasTex, staticBox, staticCollider, signBoard, shadowed, textSprite,
  GROUPS, rq, rand, seeded, smoothstep, clamp, FONT,
} from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Character } from './character.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
const R = seeded(20261202);

export const ROADS = [-60, -20, 20, 60];
const BLOCKS = [-40, 0, 40];

// ───────────── 지형 ─────────────
const lakeE = (x, z) => Math.hypot(x / 54, (z + 84) / 15);
const POOL = { x0: -39, x1: -25, z0: -45, z1: -29 };
export function heightAt(x, z) {
  let h = 0;
  const hz = smoothstep(64, 94, z);
  if (hz > 0) h += 13 * Math.exp(-(x * x) / (2 * 34 * 34)) * hz;
  if (z < -62) { const e = lakeE(x, z); if (e < 1.25) h -= 4.5 * smoothstep(1.25, 0.8, e); }
  const pf = Math.min(smoothstep(POOL.x0, POOL.x0 + 2, x), smoothstep(POOL.x1, POOL.x1 - 2, x), smoothstep(POOL.z0, POOL.z0 + 2, z), smoothstep(POOL.z1, POOL.z1 - 2, z));
  if (pf > 0) h -= 2.4 * pf;
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 104) h += (edge - 104) * 0.9;
  return h;
}
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// 물: 표면 높이와 깊은지
const WATER = [
  { kind: 'ellipse', cx: 0, cz: -84, rx: 54, rz: 15, surface: -0.4, deep: true, lim: 1.16 },
  { kind: 'rect', x0: -38.6, x1: -25.4, z0: -44.6, z1: -29.4, surface: -0.25, deep: true },
  { kind: 'circle', cx: 0, cz: 0, r: 5.5, surface: 0.55, deep: false },
];
export function waterAt(x, z) {
  for (const w of WATER) {
    if (w.kind === 'ellipse' ? Math.hypot((x - w.cx) / w.rx, (z - w.cz) / w.rz) < w.lim
      : w.kind === 'rect' ? (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1)
        : Math.hypot(x - w.cx, z - w.cz) < w.r) return w;
  }
  return null;
}

function waterNormalTex() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  const waves = [[1, 2, 1.0, 0.3], [3, -1, 0.6, 1.2], [-2, 5, 0.35, 2.1], [6, 3, 0.25, 0.7], [-7, -4, 0.18, 3.3], [9, -8, 0.12, 1.9]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (const [kx, ky, amp, ph] of waves) { const a = (2 * Math.PI * (kx * x + ky * y)) / N + ph, cs = Math.cos(a) * amp * 2 * Math.PI / N; dx += cs * kx; dy += cs * ky; }
    const nx = -dx * 9, ny = -dy * 9, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const waterTexs = [];
function waterMaterial(repeat) {
  const base = waterTexs[0]?.source ? waterTexs[0] : null;
  const t = base ? base.clone() : waterNormalTex();
  t.repeat.set(repeat, repeat); t.needsUpdate = true;
  waterTexs.push(t);
  return new THREE.MeshStandardMaterial({ color: 0x2c9ee8, roughness: 0.06, metalness: 0.05, transparent: true, opacity: 0.8, normalMap: t, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.3 });
}

function buildTerrain() {
  const SIZE = 240, SEG = 120;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), tmp = new THREE.Color();
  const sand = new THREE.Color(0xe3cf98), deep = new THREE.Color(0x7d9a76), tile = new THREE.Color(0x8fd6f2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const n = vnoise(x * 0.07, z * 0.07) * 0.7 + vnoise(x * 0.3, z * 0.3) * 0.3;
    c.setHex(0x86d468).lerp(tmp.setHex(0x62b44d), n);
    if (z < -60) { const e = lakeE(x, z); if (e < 1.4) { c.lerp(sand, smoothstep(1.4, 1.15, e)); if (h < -1) c.lerp(deep, smoothstep(-1, -4, h)); } }
    if (x > POOL.x0 - 1 && x < POOL.x1 + 1 && z > POOL.z0 - 1 && z < POOL.z1 + 1) c.copy(h < -0.3 ? tile : tmp.setHex(0xf1efe7));
    if (h > 4 && z > 60) c.lerp(tmp.setHex(0x9bdc72), 0.25);
    if (Math.max(Math.abs(x), Math.abs(z)) > 104) c.lerp(tmp.setHex(0x4f9a43), 0.5);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const detail = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 200 + Math.random() * 55 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 2 + Math.random() * 4); }
  }, { repeat: [70, 70] });
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: detail }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  staticCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pos.array), new Uint32Array(geo.index.array), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0.9));
}

function buildWater(town) {
  const lakeShape = new THREE.Shape(); lakeShape.absellipse(0, 0, 54 * 1.18, 15 * 1.18, 0, Math.PI * 2);
  const lake = new THREE.Mesh(new THREE.ShapeGeometry(lakeShape, 64), waterMaterial(10));
  lake.rotation.x = -Math.PI / 2; lake.position.set(0, -0.4, -84);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 15.2), waterMaterial(3));
  pool.rotation.x = -Math.PI / 2; pool.position.set(-32, -0.25, -37);
  lake.receiveShadow = pool.receiveShadow = true;
  scene.add(lake, pool);
  // 수영장 테두리
  const rim = mat(0xf7f3ea, { roughness: 0.6 });
  staticBox(-32, 0.06, POOL.z0 - 0.5, 15, 0.12, 1, rim);
  staticBox(-32, 0.06, POOL.z1 + 0.5, 15, 0.12, 1, rim);
  staticBox(POOL.x0 - 0.5, 0.06, -37, 1, 0.12, 17, rim);
  staticBox(POOL.x1 + 0.5, 0.06, -37, 1, 0.12, 17, rim);
  town.rects.push({ x: -32, z: -37, w: 14, d: 16, c: '#5cc8f5' });
}

// ───────────── 재질 모음 ─────────────
function windowTex(color, cols, rows, opts = {}) {
  return new THREE.MeshStandardMaterial({ roughness: 0.8, map: windowCanvas(color, cols, rows, opts) });
}
function windowCanvas(color, cols, rows, opts) {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = color; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    const mx = 40, my = 40, gw = (w - mx * 2) / cols, gh = (h - my * 2 - (opts.door ? 80 : 0)) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = mx + i * gw, y = my + j * gh;
      c.fillStyle = '#ffffff'; c.fillRect(x + 10, y + 10, gw - 20, gh - 20);
      const gr = c.createLinearGradient(x, y, x + gw, y + gh); gr.addColorStop(0, '#d8f1ff'); gr.addColorStop(1, '#7cc4ee');
      c.fillStyle = gr; c.fillRect(x + 16, y + 16, gw - 32, gh - 32);
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(x + 20, y + 20, (gw - 40) * 0.3, gh - 40);
      c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x + 8, y + gh - 14, gw - 16, 6);
    }
    if (opts.door) { c.fillStyle = '#7a4b26'; c.fillRect(w / 2 - 45, h - 130, 90, 130); c.fillStyle = '#ffd43b'; c.beginPath(); c.arc(w / 2 + 28, h - 65, 7, 0, 7); c.fill(); }
  });
}
const stripeTex = (a, b, n = 8) => canvasTex(256, 64, (c, w, h) => { for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? b : a; c.fillRect((w / n) * i, 0, w / n + 1, h); } c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(0, h - 10, w, 10); });

// ───────────── 도로·인도 ─────────────
function buildRoads(town) {
  const asphalt = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#5a5e66'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 70 + Math.random() * 40 | 0; c.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    c.fillStyle = '#f2f2f2'; c.fillRect(8, 0, 6, h); c.fillRect(w - 14, 0, 6, h);
  }, { repeat: [1, 16] });
  const roadMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92 });
  for (const x of ROADS) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 128), roadMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, 0); m.receiveShadow = true; scene.add(m);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(8, 128), roadMat); n.rotation.set(-Math.PI / 2, 0, Math.PI / 2); n.position.set(0, 0.031, x); n.receiveShadow = true; scene.add(n);
  }
  // 교차로·가운데선·횡단보도
  const plain = new THREE.MeshStandardMaterial({ color: 0x5a5e66, roughness: 0.92 });
  const dash = canvasTex(32, 128, (c, w, h) => { c.fillStyle = '#ffd43b'; c.fillRect(0, 0, w, h * 0.55); }, { repeat: [1, 4] });
  const dashMat = new THREE.MeshStandardMaterial({ map: dash, transparent: true, alphaTest: 0.5, roughness: 0.8 });
  const dashTex2 = canvasTex(32, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#ffd43b'; c.fillRect(0, 0, w, h * 0.55); }, { repeat: [1, 4] });
  dashMat.map = dashTex2;
  const inter = [], lines = [], walks = [];
  for (const x of ROADS) for (const z of ROADS) {
    inter.push(new THREE.PlaneGeometry(8.2, 8.2).rotateX(-Math.PI / 2).translate(x, 0.036, z));
    for (const [dx, dz, rot] of [[0, 5.6, 0], [0, -5.6, 0], [5.6, 0, 1], [-5.6, 0, 1]]) {
      if (Math.abs(x + dx) > 64 || Math.abs(z + dz) > 64) continue;
      const g = new THREE.PlaneGeometry(7.4, 2.6).rotateX(-Math.PI / 2);
      if (rot) g.rotateY(Math.PI / 2);
      walks.push(g.translate(x + dx, 0.038, z + dz));
    }
  }
  for (const r of ROADS) for (const [a, b] of [[-56, -24], [-16, 16], [24, 56]]) {
    lines.push(new THREE.PlaneGeometry(0.22, b - a).rotateX(-Math.PI / 2).translate(r, 0.04, (a + b) / 2));
    lines.push(new THREE.PlaneGeometry(0.22, b - a).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate((a + b) / 2, 0.04, r));
  }
  const walkTex = canvasTex(256, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#f5f5f5'; for (let i = 0; i < 8; i++) c.fillRect(8 + i * 31, 0, 18, h); });
  const im = new THREE.Mesh(mergeGeometries(inter), plain); im.receiveShadow = true; scene.add(im);
  const lm = new THREE.Mesh(mergeGeometries(lines), new THREE.MeshStandardMaterial({ color: 0xffd43b, roughness: 0.8 })); lm.receiveShadow = true; scene.add(lm);
  const wm = new THREE.Mesh(mergeGeometries(walks), new THREE.MeshStandardMaterial({ map: walkTex, transparent: true, alphaTest: 0.5, roughness: 0.8 })); wm.receiveShadow = true; scene.add(wm);
  dash.dispose();

  // 인도 (블록 테두리, 살짝 높음)
  const sideTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#d9d4cb'; c.fillRect(0, 0, w, h); c.strokeStyle = '#bdb6aa'; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 32); c.lineTo(w, i * 32); c.stroke(); } }, { repeat: [8, 8] });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.9 });
  const sw = [];
  const strip = (x, z, w, d) => {
    sw.push(new THREE.BoxGeometry(w, 0.08, d).translate(x, 0.04, z));
    staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.04, d / 2).setTranslation(x, 0.04, z).setFriction(0.9));
  };
  for (const bx of BLOCKS) for (const bz of BLOCKS) {
    strip(bx, bz - 14.5, 32, 3); strip(bx, bz + 14.5, 32, 3);
    strip(bx - 14.5, bz, 3, 26); strip(bx + 14.5, bz, 3, 26);
  }
  const swm = new THREE.Mesh(mergeGeometries(sw), sideMat); swm.receiveShadow = true; scene.add(swm);
  town.roads = ROADS;
}

// 블록 바닥 (광장 타일 등)
function floor(x, z, w, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), material);
  m.position.set(x, 0.04, z); m.receiveShadow = true; scene.add(m);
  staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.04, d / 2).setTranslation(x, 0.04, z).setFriction(0.9));
}

// ───────────── 나무·풀 (인스턴스) ─────────────
const trees = { round: [], pine: [] };
function tree(type, x, z, s = 1) { trees[type].push({ x, z, s, y: heightAt(x, z) }); }
function buildTrees() {
  const blob = mergeGeometries([
    new THREE.IcosahedronGeometry(1.6, 1).translate(0, 0, 0),
    new THREE.IcosahedronGeometry(1.2, 1).translate(0.9, -0.3, 0.4),
    new THREE.IcosahedronGeometry(1.15, 1).translate(-0.8, -0.2, -0.5),
    new THREE.IcosahedronGeometry(1.0, 1).translate(0.1, 0.8, -0.3),
  ]);
  const pineGeo = mergeGeometries([
    new THREE.ConeGeometry(1.7, 2.2, 8).translate(0, 0, 0),
    new THREE.ConeGeometry(1.35, 1.9, 8).translate(0, 1.2, 0),
    new THREE.ConeGeometry(0.95, 1.6, 8).translate(0, 2.3, 0),
  ]);
  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.36, 2.4, 8).translate(0, 1.2, 0);
  const trunkMat = mat(0x8b5a2b, { roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
  const c = new THREE.Color();
  for (const type of ['round', 'pine']) {
    const list = trees[type];
    if (!list.length) continue;
    const tr = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    const lf = new THREE.InstancedMesh(type === 'round' ? blob : pineGeo, leafMat, list.length);
    list.forEach((t, i) => {
      _q.setFromAxisAngle(UP, hash(t.x, t.z) * 6.28);
      _m.compose(_v.set(t.x, t.y, t.z), _q, _s.set(t.s, t.s, t.s)); tr.setMatrixAt(i, _m);
      _m.compose(_v.set(t.x, t.y + (type === 'round' ? 3.3 : 2.9) * t.s, t.z), _q, _s.set(t.s, t.s * (type === 'round' ? 0.95 : 1.15), t.s)); lf.setMatrixAt(i, _m);
      lf.setColorAt(i, c.setHex(type === 'round' ? 0x4cb05a : 0x2f8a4a).offsetHSL(hash(t.z, t.x) * 0.06 - 0.03, 0, hash(t.x + 3, t.z) * 0.1 - 0.05));
      staticCollider(RAPIER.ColliderDesc.cylinder(1.2 * t.s, 0.3 * t.s).setTranslation(t.x, t.y + 1.2 * t.s, t.z));
      if (type === 'round') staticCollider(RAPIER.ColliderDesc.ball(1.7 * t.s).setTranslation(t.x, t.y + 3.3 * t.s, t.z).setRestitution(0.35));
      else staticCollider(RAPIER.ColliderDesc.cone(1.9 * t.s, 1.5 * t.s).setTranslation(t.x, t.y + 3.6 * t.s, t.z));
    });
    for (const m of [tr, lf]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  }
}

function blockedForPlants(x, z, town) {
  if (heightAt(x, z) < -0.15) return true;
  const inTown = Math.abs(x) < 66 && Math.abs(z) < 66;
  if (inTown) {
    for (const r of ROADS) if (Math.abs(x - r) < 7.5 || Math.abs(z - r) < 7.5) return true;
    const bx = BLOCKS.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)), bz = BLOCKS.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
    const key = `${bx},${bz}`;
    if (['0,0', '0,-40', '40,-40', '-40,0', '40,0'].includes(key)) return true;
  }
  if (x > 66 && x < 110 && Math.abs(z) < 48) { const e = Math.hypot((x - 88) / 16, z / 40); if (e > 0.62 && e < 1.25) return true; }
  for (const r of town.rects) if (Math.abs(x - r.x) < r.w / 2 + 0.8 && Math.abs(z - r.z) < r.d / 2 + 0.8) return true;
  return false;
}
function buildPlants(town) {
  const tuftGeo = mergeGeometries([0, 1, 2, 3, 4].map((i) => {
    const g = new THREE.ConeGeometry(0.05, 0.5, 3).translate(0, 0.25, 0);
    g.rotateZ((i - 2) * 0.22); g.rotateY(i * 1.3);
    return g;
  }));
  const N = 4200, tuft = new THREE.InstancedMesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), N);
  const flowerN = 900, flower = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0x222222 }), flowerN);
  const c = new THREE.Color(), FL = [0xff6b9a, 0xffd43b, 0xffffff, 0xb197fc, 0xff922b, 0x74c0fc];
  let n = 0, f = 0, guard = 0;
  while ((n < N || f < flowerN) && guard++ < 60000) {
    const x = (R() - 0.5) * 214, z = (R() - 0.5) * 214;
    if (blockedForPlants(x, z, town)) continue;
    const y = heightAt(x, z);
    if (n < N) {
      _q.setFromAxisAngle(UP, R() * 6.28);
      const s = 0.6 + R() * 0.9;
      _m.compose(_v.set(x, y, z), _q, _s.set(s, s, s)); tuft.setMatrixAt(n, _m);
      tuft.setColorAt(n, c.setHex(0x5fb84a).offsetHSL(R() * 0.05, 0, R() * 0.12 - 0.04));
      n++;
    }
    if (f < flowerN && R() < 0.22) {
      _m.compose(_v.set(x + 0.3, y + 0.28, z), _q.identity(), _s.set(1, 0.8, 1)); flower.setMatrixAt(f, _m);
      flower.setColorAt(f, c.setHex(FL[Math.floor(R() * FL.length)]));
      f++;
    }
  }
  tuft.count = n; flower.count = f;
  tuft.receiveShadow = true; flower.receiveShadow = true;
  tuft.frustumCulled = flower.frustumCulled = false;
  scene.add(tuft, flower);
}

// ───────────── 가로등 ─────────────
function buildLamps() {
  const spots = [];
  for (const r of ROADS) for (const t of [-40, -8, 8, 40]) for (const s of [-5.4, 5.4]) {
    if (Math.abs(r + s) > 62) continue;
    spots.push([r + s, t, s < 0 ? 0 : Math.PI]);
    spots.push([t, r + s, s < 0 ? -Math.PI / 2 : Math.PI / 2]);
  }
  const pole = new THREE.InstancedMesh(mergeGeometries([new THREE.CylinderGeometry(0.09, 0.12, 4.6, 8).translate(0, 2.3, 0), new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10).translate(0, 0.15, 0), new THREE.TorusGeometry(0.4, 0.05, 6, 12, Math.PI / 2).rotateZ(Math.PI / 2).translate(0.4, 4.6, 0)]), mat(0x2f4f4f, { roughness: 0.5, metalness: 0.4 }), spots.length);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xffe9a8, emissiveIntensity: 0.7, roughness: 0.3 }), spots.length);
  spots.forEach(([x, z, yaw], i) => {
    _q.setFromAxisAngle(UP, yaw);
    _m.compose(_v.set(x, 0, z), _q, _s.set(1, 1, 1)); pole.setMatrixAt(i, _m);
    const off = new THREE.Vector3(0.8, 4.45, 0).applyQuaternion(_q);
    _m.compose(_v.set(x + off.x, off.y, z + off.z), _q, _s.set(1, 0.8, 1)); head.setMatrixAt(i, _m);
    staticCollider(RAPIER.ColliderDesc.cylinder(2.3, 0.12).setTranslation(x, 2.3, z));
  });
  pole.castShadow = true; head.castShadow = false;
  pole.frustumCulled = head.frustumCulled = false;
  scene.add(pole, head);
}

// ───────────── 작은 소품 ─────────────
function bench(x, z, yaw) {
  const g = new THREE.Group();
  const wood = mat(0xc07b3c, { roughness: 0.85 }), iron = mat(0x37474f, { roughness: 0.5, metalness: 0.5 });
  for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.16), wood); p.position.set(0, 0.5, -0.2 + i * 0.2); g.add(p); }
  for (let i = 0; i < 2; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.06), wood); p.position.set(0, 0.75 + i * 0.22, -0.32); p.rotation.x = -0.15; g.add(p); }
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.6), iron); l.position.set(0.95 * s, 0.25, -0.05); g.add(l); }
  g.position.set(x, 0.08, z); g.rotation.y = yaw; shadowed(g); scene.add(g);
  _q.setFromAxisAngle(UP, yaw);
  staticCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.3, 0.3).setTranslation(x, 0.38, z).setRotation(rq(_q)));
}
function parkedCar(x, z, yaw, color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.8, 4.0, 3, 0.25), mat(color, { roughness: 0.35, metalness: 0.2 }));
  body.position.y = 0.75;
  const cab = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.75, 2.1, 3, 0.25), mat(0xd8f1ff, { roughness: 0.1, metalness: 0.3 }));
  cab.position.set(0, 1.45, -0.2);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.75, 0.12, 2.0, 2, 0.05), mat(color, { roughness: 0.35, metalness: 0.2 }));
  roof.position.set(0, 1.86, -0.2);
  g.add(body, cab, roof);
  for (const [sx, sz] of [[1, 1.3], [-1, 1.3], [1, -1.3], [-1, -1.3]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 16), mat(0x222222, { roughness: 0.9 }));
    w.rotation.z = Math.PI / 2; w.position.set(sx * 0.95, 0.38, sz); g.add(w);
  }
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfffbe0, emissive: 0xfff3b0, emissiveIntensity: 0.5 })); l.position.set(0.65 * s, 0.85, 2.0); g.add(l); }
  g.position.set(x, 0, z); g.rotation.y = yaw; shadowed(g); scene.add(g);
  _q.setFromAxisAngle(UP, yaw);
  staticCollider(RAPIER.ColliderDesc.cuboid(1.0, 0.75, 2.0).setTranslation(x, 0.8, z).setRotation(rq(_q)).setRestitution(0.2));
  staticCollider(RAPIER.ColliderDesc.cuboid(0.85, 0.4, 1.05).setTranslation(...new THREE.Vector3(0, 1.6, -0.2).applyQuaternion(_q).add(_v.set(x, 0, z)).toArray()).setRotation(rq(_q)));
}

// ───────────── 놀이기구 ─────────────
function trampoline(town, x, y, z, r = 2.2, color = 0x2f80ed) {
  const frame = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, 0.15, 10, 40), mat(color, { roughness: 0.4 }));
  frame.rotation.x = Math.PI / 2; frame.position.set(x, y + 0.08, z); frame.castShadow = true;
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.88, 0.04, 36), mat(0x23262e, { roughness: 0.45 }));
  pad.position.set(x, y + 0.05, z); pad.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.5, r * 0.56, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.08, z);
  scene.add(frame, pad, ring);
  const col = staticCollider(RAPIER.ColliderDesc.cylinder(0.16, r).setTranslation(x, y - 0.12, z).setRestitution(0.95).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max));
  town.trampolines.set(col.handle, { frame, squash: 0 });
}
function mushroom(town, x, z, s = 1) {
  const y = heightAt(x, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * s, 0.55 * s, 1.5 * s, 14), mat(0xfff3e0, { roughness: 0.8 }));
  stem.position.set(x, y + 0.75 * s, z);
  const capGeo = new THREE.SphereGeometry(1.6 * s, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, mat(0xe03131, { roughness: 0.5 }));
  cap.position.set(x, y + 1.35 * s, z); cap.scale.y = 0.55;
  scene.add(stem, cap);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, rr = i === 0 ? 0 : 1.0 * s;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 10, 8), mat(0xffffff));
    const px = Math.cos(a) * rr, pz = Math.sin(a) * rr, py = Math.sqrt(Math.max(0, (1.6 * s) ** 2 - rr * rr)) * 0.55;
    dot.position.set(x + px, y + 1.35 * s + py, z + pz); dot.scale.y = 0.4;
    scene.add(dot);
  }
  shadowed(stem); shadowed(cap);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.75 * s, 0.45 * s).setTranslation(x, y + 0.75 * s, z));
  const col = staticCollider(RAPIER.ColliderDesc.cylinder(0.25 * s, 1.5 * s).setTranslation(x, y + 1.7 * s, z).setRestitution(0.95).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max));
  town.trampolines.set(col.handle, { frame: cap, squash: 0, mushroom: true });
}

function makeCannon(town, { x, z, yaw, elev, speed, scale = 1, color = 0x30343b, label }) {
  const s = scale, y = heightAt(x, z);
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
  const hdir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const carriage = new THREE.Group();
  carriage.position.set(x, y, z); carriage.rotation.y = yaw;
  const base = new THREE.Mesh(new RoundedBoxGeometry(2.2 * s, 1.0 * s, 2.6 * s, 3, 0.12 * s), mat(0x6d4c41, { roughness: 0.85 }));
  base.position.y = 0.5 * s;
  carriage.add(base);
  for (const sx of [-1, 1]) for (const sz of [-0.7, 0.7]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * s, 0.62 * s, 0.25 * s, 22), mat(0x3e2723, { roughness: 0.9 }));
    w.rotation.z = Math.PI / 2; w.position.set(sx * 1.2 * s, 0.62 * s, sz * s);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.2 * s, 0.3 * s, 12), mat(0xffca3a, { metalness: 0.6, roughness: 0.3 }));
    hub.rotation.z = Math.PI / 2; hub.position.copy(w.position);
    carriage.add(w, hub);
  }
  shadowed(carriage); scene.add(carriage);
  _q.setFromAxisAngle(UP, yaw);
  staticCollider(RAPIER.ColliderDesc.cuboid(1.1 * s, 0.5 * s, 1.3 * s).setTranslation(x, y + 0.5 * s, z).setRotation(rq(_q)));
  const pivotPos = new THREE.Vector3(x, y + 1.5 * s, z);
  const pivot = new THREE.Group();
  pivot.position.copy(pivotPos);
  pivot.quaternion.setFromUnitVectors(UP, dir);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * s, 0.66 * s, 3.2 * s, 28), mat(color, { roughness: 0.35, metalness: 0.6 }));
  barrel.position.y = 1.4 * s;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.52 * s, 0.11 * s, 10, 28), mat(0xffca3a, { metalness: 0.6, roughness: 0.3 }));
  rim.position.y = 3.0 * s; rim.rotation.x = Math.PI / 2;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.64 * s, 0.07 * s, 8, 28), mat(0xffca3a, { metalness: 0.6, roughness: 0.3 }));
  band.position.y = 0.4 * s; band.rotation.x = Math.PI / 2;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.42 * s, 16, 12), mat(color, { roughness: 0.35, metalness: 0.6 }));
  knob.position.y = -0.25 * s;
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.3 * s, 5), mat(0xffd43b, { side: THREE.DoubleSide }));
  star.position.set(0, 1.6 * s, 0.6 * s);
  pivot.add(barrel, rim, band, knob, star);
  shadowed(pivot); scene.add(pivot);
  staticCollider(RAPIER.ColliderDesc.cylinder(1.6 * s, 0.6 * s).setTranslation(...pivotPos.clone().addScaledVector(dir, 1.4 * s).toArray()).setRotation(rq(pivot.quaternion)));
  const zone = new THREE.Vector3(x, y, z).addScaledVector(hdir, -3.6 * s);
  zone.y = heightAt(zone.x, zone.z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.4, 40), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(zone.x, zone.y + 0.12, zone.z);
  scene.add(ring);
  if (label) { const sp = textSprite(label, { size: 44, bg: 'rgba(214,40,40,0.85)' }, 0.55); sp.position.set(zone.x, zone.y + 2.2, zone.z); scene.add(sp); }
  return { dir, muzzle: pivotPos.clone().addScaledVector(dir, 3.6 * s), zone, pivot, pivotPos, ring, speed, scale: s, t: 0 };
}

// 황금 게임패드
function gamepadMesh() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 0.9, roughness: 0.2, emissive: 0x6b4a00, emissiveIntensity: 0.5 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.5, 0.32, 3, 0.15), gold);
  g.add(body);
  for (const s of [-1, 1]) { const grip = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), gold); grip.position.set(0.48 * s, -0.22, 0); grip.scale.set(0.9, 1.2, 0.8); g.add(grip); }
  const dpad = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.28, 0.09, 0.06), new THREE.BoxGeometry(0.09, 0.28, 0.06)]), mat(0x5c3d00));
  dpad.position.set(-0.32, 0.03, 0.17); g.add(dpad);
  [[0.3, 0.1, 0xff6b6b], [0.42, 0, 0x51cf66], [0.3, -0.1, 0x339af0], [0.18, 0, 0xfcc419]].forEach(([bx, by, c]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(c, { roughness: 0.3 })); b.position.set(bx, by + 0.03, 0.17); g.add(b); });
  const glowTex = canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,230,120,0.9)'); gr.addColorStop(1, 'rgba(255,200,60,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(3.2);
  g.add(glow);
  shadowed(g, true, false);
  return g;
}
export function jetpackMesh() {
  const g = new THREE.Group();
  const metal = mat(0xced4da, { metalness: 0.8, roughness: 0.25 }), red = mat(0xe03131, { roughness: 0.4 });
  for (const s of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.4, 6, 12), metal); tank.position.set(0.15 * s, 0, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 12), red); cone.position.set(0.15 * s, 0.42, 0);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.14, 10), mat(0x343a40, { metalness: 0.6, roughness: 0.4 })); noz.position.set(0.15 * s, -0.36, 0);
    g.add(tank, cone, noz);
  }
  const plate = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.55, 0.08, 2, 0.03), red); plate.position.z = 0.12; g.add(plate);
  shadowed(g);
  return g;
}

// ───────────── 구역들 ─────────────
function buildPlaza(town) {
  const tileTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#efe3c8'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d8c9a8'; c.lineWidth = 4;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { c.strokeRect(i * 64 + (j % 2) * 32, j * 64, 64, 64); }
  }, { repeat: [7, 7] });
  floor(0, 0, 26, 26, new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.85 }));
  // 분수 (가장자리 + 물 + 동상)
  const stone = mat(0xe9e4da, { roughness: 0.7 });
  const basin = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(5.6, 0.08), new THREE.Vector2(6.3, 0.08), new THREE.Vector2(6.4, 0.85), new THREE.Vector2(6.1, 0.95), new THREE.Vector2(5.6, 0.85), new THREE.Vector2(5.6, 0.08)], 48), stone);
  shadowed(basin); scene.add(basin);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    _q.setFromAxisAngle(UP, -a);
    staticCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.45, 1.0).setTranslation(Math.cos(a) * 5.95, 0.5, Math.sin(a) * 5.95).setRotation(rq(_q)));
  }
  const water = new THREE.Mesh(new THREE.CircleGeometry(5.65, 48), waterMaterial(2));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.55; scene.add(water);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 2.4, 24), stone);
  ped.position.y = 1.2; shadowed(ped); scene.add(ped);
  staticCollider(RAPIER.ColliderDesc.cylinder(1.2, 1.3).setTranslation(0, 1.2, 0));
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshStandardMaterial({ map: canvasTex(320, 100, (c, w, h) => { c.fillStyle = '#b8860b'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff3c4'; c.font = `900 46px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('겜브링 동상', w / 2, h / 2 + 2); }), metalness: 0.6, roughness: 0.3 }));
  plaque.position.set(0, 1.5, 1.38); scene.add(plaque);
  const statue = new Character({ gold: true, hat: 'cap', hood: true });
  statue.root.position.set(0, 2.4 + 0.9, 0);
  statue.root.scale.setScalar(1);
  statue.animate(0.016, { vel: { x: 0, y: 0, z: 0 }, grounded: true, mode: 'statue' });
  statue.root.scale.set(1.25, 1.25, 1.25);
  statue.root.position.y = 2.4 + 0.9 * 1.25;
  town.statue = statue;
  staticCollider(RAPIER.ColliderDesc.capsule(0.6, 0.5).setTranslation(0, 3.6, 0));
  // 물줄기
  const DROPS = 160, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 5), new THREE.MeshStandardMaterial({ color: 0xd5f3ff, roughness: 0.1, transparent: true, opacity: 0.85 }), DROPS);
  drops.frustumCulled = false; scene.add(drops);
  town.fountain = { drops, n: DROPS };
  // 벤치·화단·풍선·깃발줄
  bench(-9, 9, Math.PI * 0.75); bench(9, 9, -Math.PI * 0.75); bench(-9, -9, Math.PI * 0.25); bench(9, -9, -Math.PI * 0.25);
  for (const [x, z] of [[-11, 0], [11, 0], [0, -11]]) {
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.5, 20), mat(0xbfa98a)); bed.position.set(x, 0.33, z); shadowed(bed); scene.add(bed);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.05, 20), mat(0x6b4a2b)); soil.position.set(x, 0.58, z); scene.add(soil);
    for (let i = 0; i < 14; i++) { const a = R() * 6.28, r = R() * 1.1; const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mat([0xff6b9a, 0xffd43b, 0xffffff, 0xb197fc][i % 4], { emissive: 0x111111 })); fl.position.set(x + Math.cos(a) * r, 0.75, z + Math.sin(a) * r); scene.add(fl); }
    staticCollider(RAPIER.ColliderDesc.cylinder(0.3, 1.6).setTranslation(x, 0.3, z));
  }
  const balloonCols = [0xff6b6b, 0xffd43b, 0x4dabf7, 0x69db7c, 0xda77f2];
  for (const [bx, bz] of [[-9.6, 9.6], [9.6, 9.6]]) for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), mat(balloonCols[i], { roughness: 0.25 }));
    b.scale.y = 1.2; b.position.set(bx + (i - 2) * 0.3, 3.2 + (i % 2) * 0.4, bz + (i % 3 - 1) * 0.25); b.castShadow = true; scene.add(b);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.6, 4), mat(0xffffff)); line.position.set((bx + b.position.x) / 2, 1.9, (bz + b.position.z) / 2); line.lookAt(b.position); line.rotateX(Math.PI / 2); scene.add(line);
  }
  // 깃발줄 (동상 꼭대기 → 네 모서리)
  const flagGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.22, 0, 0), new THREE.Vector3(0.22, 0, 0), new THREE.Vector3(0, -0.45, 0)]);
  flagGeo.computeVertexNormals();
  const flagCols = [0xff6b6b, 0xffd43b, 0x4dabf7, 0x69db7c, 0xff922b];
  let fi = 0;
  for (const [cx, cz] of [[-12.5, -12.5], [12.5, -12.5], [-12.5, 12.5], [12.5, 12.5]]) {
    const a = new THREE.Vector3(0, 6.2, 0), b = new THREE.Vector3(cx, 3.6, cz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 8), mat(0xffffff)); pole.position.set(cx, 1.8, cz); pole.castShadow = true; scene.add(pole);
    staticCollider(RAPIER.ColliderDesc.cylinder(1.8, 0.1).setTranslation(cx, 1.8, cz));
    for (let i = 1; i < 16; i++) {
      const t = i / 16, p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * 1.2;
      const f = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: flagCols[fi++ % flagCols.length], side: THREE.DoubleSide, roughness: 0.8 }));
      f.position.copy(p); f.lookAt(p.x + (b.z - a.z), p.y, p.z - (b.x - a.x)); scene.add(f);
    }
  }
  const topPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), mat(0xffffff)); topPole.position.set(0, 5.8, 0); scene.add(topPole);
  signBoard('겜브링 마을에 오신 걸 환영해요!', 8.5, 0.08, 6, -0.6, '#ff7a2f', 3.8);
  town.rects.push({ x: 0, z: 0, w: 12, d: 12, c: '#7cc4ee', round: true });
}

function buildTrampolinePark(town) {
  // 분홍 타워 (지붕에 트램펄린)
  const tx = 48, tz = -6;
  staticBox(tx, 7, tz, 8, 14, 8, [windowTex('#ff8fab', 3, 5), windowTex('#ff8fab', 3, 5), mat(0xd6336c), mat(0xd6336c), windowTex('#ff8fab', 3, 5, { door: true }), windowTex('#ff8fab', 3, 5)]);
  for (const [x, z, w, d] of [[tx, tz - 3.9, 8, 0.2], [tx, tz + 3.9, 8, 0.2], [tx - 3.9, tz, 0.2, 8], [tx + 3.9, tz, 0.2, 8]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), mat(0xc2255c)); m.position.set(x, 14.17, z); m.castShadow = true; scene.add(m);
  }
  trampoline(town, tx, 14, tz, 2.4, 0xffd43b);
  trampoline(town, 36, 0, -6, 2.2, 0x2f80ed);
  trampoline(town, 36, 0, 4, 2.2, 0x40c057);
  trampoline(town, 44, 0, 6, 2.2, 0xfd7e14);
  town.zones.roof = { minX: tx - 4.4, maxX: tx + 4.4, minZ: tz - 4.4, maxZ: tz + 4.4, minY: 13.7, pos: new THREE.Vector3(tx, 14, tz) };
  town.gamepadSpots.push(new THREE.Vector3(tx, 30, tz));
  town.rects.push({ x: tx, z: tz, w: 8, d: 8, c: '#d6336c' });
  // 바운스 기록판
  signBoard('트램펄린 공원 · 계속 튕기면 더 높이!', 30.5, 0, 11, 0.2, '#2f80ed', 4);
  bench(30, -12, 0.3);
}

function buildBowling(town) {
  const laneTex = canvasTex(128, 512, (c, w, h) => {
    for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#d9a066' : '#e3ae74'; c.fillRect((w / 8) * i, 0, w / 8 + 1, h); }
    c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#8a4b1f'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(w / 2 + (i - 2) * 18, h * 0.6); c.lineTo(w / 2 + (i - 2) * 18 - 6, h * 0.66); c.lineTo(w / 2 + (i - 2) * 18 + 6, h * 0.66); c.fill(); }
  });
  const lane = new THREE.Mesh(new THREE.BoxGeometry(28, 0.06, 6.4), new THREE.MeshStandardMaterial({ map: laneTex, roughness: 0.18, metalness: 0.05 }));
  lane.material.map.rotation = Math.PI / 2; lane.material.map.center.set(0.5, 0.5);
  lane.position.set(-41, 0.06, 0); lane.receiveShadow = true; scene.add(lane);
  const rail = mat(0x3b5bdb, { roughness: 0.4 });
  staticBox(-42, 0.4, 3.6, 24, 0.8, 0.4, rail);
  staticBox(-42, 0.4, -3.6, 24, 0.8, 0.4, rail);
  staticBox(-55, 2, 0, 0.6, 4, 8, mat(0x212529));
  const strike = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.6), new THREE.MeshStandardMaterial({ map: canvasTex(512, 120, (c, w, h) => { c.fillStyle = '#212529'; c.fillRect(0, 0, w, h); c.font = `900 84px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd43b'; c.fillText('STRIKE!', w / 2, h / 2 + 4); }), emissive: 0x332200 }));
  strike.position.set(-54.65, 3.2, 0); strike.rotation.y = Math.PI / 2; scene.add(strike);
  // 핀
  const prof = [[0, 0], [0.16, 0], [0.2, 0.08], [0.24, 0.25], [0.22, 0.4], [0.13, 0.55], [0.11, 0.62], [0.14, 0.75], [0.15, 0.85], [0.12, 0.95], [0.06, 0.99], [0, 1]].map(([r, y]) => new THREE.Vector2(r * 2.0, y * 2.6));
  const pinTex = canvasTex(64, 256, (c, w, h) => { c.fillStyle = '#fafafa'; c.fillRect(0, 0, w, h); c.fillStyle = '#e03131'; c.fillRect(0, h * (1 - 0.6), w, h * 0.04); c.fillRect(0, h * (1 - 0.66), w, h * 0.04); });
  const pinGeo = new THREE.LatheGeometry(prof, 20), pinMat = new THREE.MeshStandardMaterial({ map: pinTex, roughness: 0.3 });
  const pins = [];
  let k = 0;
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) {
    const x = -46 - row * 1.12, z = (i - row / 2) * 0.98;
    const mesh = new THREE.Mesh(pinGeo, pinMat); mesh.castShadow = true; scene.add(mesh);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.09, z).setCanSleep(true));
    world.createCollider(RAPIER.ColliderDesc.cylinder(1.2, 0.42).setTranslation(0, 1.25, 0).setMassProperties(0.45, { x: 0, y: 0.4, z: 0 }, { x: 0.26, y: 0.044, z: 0.26 }, { x: 0, y: 0, z: 0, w: 1 }).setFriction(0.5).setRestitution(0.3).setCollisionGroups(GROUPS.props), body);
    pins.push({ mesh, body, home: new THREE.Vector3(x, 0.09, z), down: false, id: k++ });
  }
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(1.3, 32, 24), new THREE.MeshStandardMaterial({ color: 0x7048e8, roughness: 0.15, metalness: 0.2 }));
  for (const [a, b] of [[0.3, 0.2], [0.55, 0.05], [0.35, -0.2]]) { const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), mat(0x1a1a1a)); hole.position.set(Math.cos(a) * 1.28 * Math.cos(b), Math.sin(b) * 1.28 + 0.4, Math.sin(a) * 1.28); hole.lookAt(hole.position.clone().multiplyScalar(2)); ballMesh.add(hole); }
  ballMesh.scale.setScalar(1.5 / 1.3); ballMesh.castShadow = true; scene.add(ballMesh);
  const ballBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-30, 1.6, 0).setLinearDamping(0.04).setAngularDamping(0.06).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.ball(1.5).setDensity(0.5).setFriction(0.6).setRestitution(0.2).setCollisionGroups(GROUPS.props), ballBody);
  // 다시 세우기 발판
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 28), new THREE.MeshStandardMaterial({ color: 0x51cf66, emissive: 0x1f6f2f, emissiveIntensity: 0.6 }));
  pad.position.set(-28, 0.1, -6.5); scene.add(pad);
  const padLabel = textSprite('밟으면 핀 다시 세우기', { size: 40, bg: 'rgba(43,138,62,0.85)' }, 0.45); padLabel.position.set(-28, 1.6, -6.5); scene.add(padLabel);
  town.bowling = { pins, ball: { mesh: ballMesh, body: ballBody, home: new THREE.Vector3(-30, 1.6, 0) }, pad: new THREE.Vector3(-28, 0, -6.5), cd: 0, downCount: 0 };
  town.dynamics.push(...pins, { mesh: ballMesh, body: ballBody });
  signBoard('대왕 볼링장 · 공을 굴리거나 몸으로 날아가!', -30, 0.08, 9.5, 0.3, '#7048e8', 4.2);
  town.rects.push({ x: -41, z: 0, w: 28, d: 7, c: '#d9a066' });
}
export function resetBowling(b) {
  for (const p of b.pins) {
    p.body.setTranslation(p.home, true); p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.down = false;
  }
  b.ball.body.setTranslation(b.ball.home, true); b.ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true); b.ball.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  b.downCount = 0;
}

function shop(x, z, w, d, h, color, name, roofDeco, town) {
  const front = canvasTex(512, 512, (c, W, H) => {
    c.fillStyle = color; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffffff'; c.fillRect(30, H * 0.42, W - 60, H * 0.55);
    const gr = c.createLinearGradient(0, H * 0.42, 0, H); gr.addColorStop(0, '#d8f1ff'); gr.addColorStop(1, '#8fcdf0');
    c.fillStyle = gr; c.fillRect(44, H * 0.45, W * 0.55, H * 0.5);
    c.fillStyle = '#7a4b26'; c.fillRect(W * 0.68, H * 0.45, W * 0.22, H * 0.55);
    c.fillStyle = '#ffd43b'; c.beginPath(); c.arc(W * 0.72, H * 0.74, 7, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(60, H * 0.48, 40, H * 0.4);
    c.fillStyle = '#ffffff'; for (let i = 0; i < 2; i++) c.fillRect(60 + i * 110, 60, 80, 90);
    c.fillStyle = '#a5d8ff'; for (let i = 0; i < 2; i++) c.fillRect(66 + i * 110, 66, 68, 78);
  });
  const side = windowTex(color, 2, 2);
  staticBox(x, h / 2, z, w, h, d, [side, side, mat(0x868e96), mat(0x868e96), new THREE.MeshStandardMaterial({ map: front, roughness: 0.8 }), side]);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), mat(0xf8f9fa)); cornice.position.set(x, h + 0.2, z); cornice.castShadow = true; scene.add(cornice);
  const aw = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.08, 1.8), new THREE.MeshStandardMaterial({ map: stripeTex('#ffffff', color === '#ffd43b' ? '#e8590c' : '#e03131', 10), roughness: 0.8 }));
  aw.position.set(x, h * 0.45 + 0.4, z + d / 2 + 0.8); aw.rotation.x = 0.35; aw.castShadow = true; scene.add(aw);
  const signTex = canvasTex(512, 110, (c, W, H) => { c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 24); c.fill(); c.strokeStyle = '#343a40'; c.lineWidth = 6; c.stroke(); c.fillStyle = '#343a40'; c.font = `900 64px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, W / 2, H / 2 + 3); });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, w * 0.8 * 110 / 512), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }));
  sign.position.set(x, h * 0.83, z + d / 2 + 0.03); scene.add(sign);
  roofDeco(x, h + 0.4, z);
  town.rects.push({ x, z, w, d, c: color });
}
function buildShops(town) {
  const pave = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#e7e1d6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#cfc6b6'; c.lineWidth = 3; for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) c.strokeRect(i * 64 + (j % 2) * 32, j * 32, 64, 32); }, { repeat: [6, 6] });
  floor(0, -40, 26, 26, new THREE.MeshStandardMaterial({ map: pave, roughness: 0.9 }));
  const S = (x, color, name, deco) => shop(x, -47.5, 6.6, 9, 6.5, color, name, deco, town);
  S(-10.2, '#ffc9de', '빵집', (x, y, z) => {
    const donut = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.65, 16, 32), mat(0xd9a066, { roughness: 0.6 }));
    const icing = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.66, 16, 32, Math.PI * 2), mat(0xff8cc6, { roughness: 0.35 }));
    icing.scale.set(1.01, 1.01, 0.6); icing.position.z = 0.25;
    const g = new THREE.Group(); g.add(donut, icing); g.position.set(x, y + 2.1, z + 1); g.rotation.x = -0.2; shadowed(g); scene.add(g);
  });
  S(-3.4, '#ff922b', '겜브링 게임샵', (x, y, z) => { const gp = gamepadMesh(); gp.children.at(-1).visible = false; gp.scale.setScalar(2.2); gp.position.set(x, y + 1.6, z + 1); gp.rotation.x = -0.3; scene.add(gp); });
  S(3.4, '#b2f2bb', '아이스크림', (x, y, z) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 18), mat(0xe8b06a, { roughness: 0.8 })); cone.rotation.x = Math.PI; cone.position.set(x, y + 1.3, z + 1);
    const s1 = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 16), mat(0xffc9de, { roughness: 0.5 })); s1.position.set(x, y + 2.9, z + 1);
    const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 16), mat(0xfff3bf, { roughness: 0.5 })); s2.position.set(x, y + 3.9, z + 1);
    const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), mat(0xe03131, { roughness: 0.3 })); cherry.position.set(x, y + 4.8, z + 1);
    for (const m of [cone, s1, s2, cherry]) { m.castShadow = true; scene.add(m); }
  });
  S(10.2, '#ffd43b', '과일가게', (x, y, z) => {
    const ban = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.45, 14, 30, Math.PI * 0.85), mat(0xffd93d, { roughness: 0.5 }));
    ban.position.set(x, y + 0.6, z + 1); ban.rotation.set(0, 0, Math.PI * 0.08); ban.castShadow = true; scene.add(ban);
  });
  // 과일 가판대 + 바나나
  const stall = (x, z, color) => {
    const g = new THREE.Group();
    const table = new THREE.Mesh(new THREE.BoxGeometry(3, 0.9, 1.4), mat(0xb07b47)); table.position.y = 0.53; g.add(table);
    for (const [sx, sz] of [[-1.4, -0.6], [1.4, -0.6], [-1.4, 0.6], [1.4, 0.6]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), mat(0xffffff)); p.position.set(sx, 1.2, sz); g.add(p); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 1.8), new THREE.MeshStandardMaterial({ map: stripeTex('#ffffff', color, 8) })); roof.position.y = 2.42; g.add(roof);
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 12, Math.PI * 0.85), mat(0xffd93d)); b.position.set(-1.1 + i * 0.44, 1.05, rand(-0.3, 0.3)); b.rotation.x = -Math.PI / 2; g.add(b); }
    g.position.set(x, 0.08, z); shadowed(g); scene.add(g);
    staticCollider(RAPIER.ColliderDesc.cuboid(1.5, 0.45, 0.7).setTranslation(x, 0.53, z));
  };
  stall(6, -35, '#e03131'); stall(-6, -35, '#1c7ed6');
  for (const [x, z] of [[8.5, -31.5], [10, -29], [6.5, -28.5], [12, -32.5], [4, -31], [-4.5, -30.5], [-8, -29], [0.5, -27.5], [2.5, -33.5]]) town.bananaSpots.push([x, z]);
  bench(-12, -30, Math.PI / 2); bench(12, -36, -Math.PI / 2);
  signBoard('상점가 · 바나나 조심!', 13.5, 0.08, -26.5, -0.3, '#e8590c');
}

function house(x, z, yaw, wall, roof, town) {
  const W = 8, D = 7, H = 4.5, RH = 2.6;
  const g = new THREE.Group();
  const front = windowTex(wall, 2, 1, { door: true }), side = windowTex(wall, 2, 1);
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [side, side, mat(0xcccccc), mat(0xcccccc), front, side]);
  body.position.y = H / 2; g.add(body);
  const shape = new THREE.Shape([new THREE.Vector2(-D / 2 - 0.5, 0), new THREE.Vector2(D / 2 + 0.5, 0), new THREE.Vector2(0, RH)]);
  const rg = new THREE.ExtrudeGeometry(shape, { depth: W + 0.8, bevelEnabled: false });
  rg.translate(0, 0, -(W + 0.8) / 2); rg.rotateY(Math.PI / 2);
  const roofM = new THREE.Mesh(rg, mat(roof, { roughness: 0.7 })); roofM.position.y = H; g.add(roofM);
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), mat(0xa0522d)); chim.position.set(W * 0.25, H + RH * 0.75, -1); g.add(chim);
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.2, 0.8), mat(0xdee2e6)); step.position.set(0, 0.1, D / 2 + 0.4); g.add(step);
  const mailbox = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), mat(0x7a4b26)); post.position.y = 0.55;
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.35, 0.6, 2, 0.1), mat(0xe03131)); box.position.y = 1.25;
  mailbox.add(post, box); mailbox.position.set(W / 2 + 0.6, 0, D / 2 + 2.2); g.add(mailbox);
  g.position.set(x, 0, z); g.rotation.y = yaw; shadowed(g); scene.add(g);
  _q.setFromAxisAngle(UP, yaw);
  staticCollider(RAPIER.ColliderDesc.cuboid(W / 2, H / 2, D / 2).setTranslation(x, H / 2, z).setRotation(rq(_q)));
  const pts = [];
  for (const sx of [-1, 1]) { pts.push(sx * (W / 2 + 0.4), 0, -D / 2 - 0.5, sx * (W / 2 + 0.4), 0, D / 2 + 0.5, sx * (W / 2 + 0.4), RH, 0); }
  const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
  if (hull) staticCollider(hull.setTranslation(x, H, z).setRotation(rq(_q)).setFriction(0.3));
  town.rects.push({ x, z, w: yaw % Math.PI ? D : W, d: yaw % Math.PI ? W : D, c: '#' + new THREE.Color(roof).getHexString() });
}
function buildHouses(town) {
  house(-7.5, 31.5, Math.PI, '#fff3bf', 0xe8590c, town);
  house(7.5, 31.5, Math.PI, '#d0ebff', 0x1971c2, town);
  house(-7.5, 48.5, 0, '#ffdeeb', 0x9c36b5, town);
  house(7.5, 48.5, 0, '#d3f9d8', 0x2b8a3e, town);
  // 울타리
  const posts = [];
  for (let i = -13; i <= 13; i += 1.3) { posts.push([i, 26]); posts.push([i, 54]); }
  const fence = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.9, 0.12).translate(0, 0.45, 0), mat(0xffffff), posts.length);
  posts.forEach(([x, z], i) => { _m.makeTranslation(x, 0, z); fence.setMatrixAt(i, _m); });
  fence.castShadow = true; scene.add(fence);
  for (const z of [26, 54]) for (const y of [0.35, 0.7]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.08, 0.06), mat(0xffffff)); rail.position.set(0, y, z); scene.add(rail); }
  for (const [x, z] of [[-13, 40], [13, 40]]) tree('round', x, z, 1.0);
  signBoard('주택가', 14.5, 0.08, 25, -0.4, '#2b8a3e');
}

function buildKartPark(town) {
  const tarmac = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#4a4e55'; c.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { const v = 60 + Math.random() * 40 | 0; c.fillStyle = `rgba(${v},${v},${v},0.6)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, { repeat: [6, 6] });
  floor(40, -40, 26, 26, new THREE.MeshStandardMaterial({ map: tarmac, roughness: 0.95 }));
  // 차고
  const gx = 46, gz = -50, red = mat(0xc92a2a), white = mat(0xf1f3f5);
  staticBox(gx, 2.6, gz - 3.8, 12, 5.2, 0.4, white);
  staticBox(gx - 5.8, 2.6, gz, 0.4, 5.2, 8, white);
  staticBox(gx + 5.8, 2.6, gz, 0.4, 5.2, 8, white);
  staticBox(gx, 5.4, gz, 12.6, 0.4, 8.6, red);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.2), new THREE.MeshStandardMaterial({ map: canvasTex(640, 96, (c, w, h) => { c.fillStyle = '#c92a2a'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `900 60px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('발명가 차고', w / 2, h / 2 + 3); }) }));
  sign.position.set(gx, 4.6, gz + 4.32); scene.add(sign);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.9, 20), new THREE.MeshStandardMaterial({ color: 0x339af0, emissive: 0x0b3d75, emissiveIntensity: 0.7 }));
  ped.position.set(gx, 0.45, gz - 1); shadowed(ped); scene.add(ped);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.45, 0.85).setTranslation(gx, 0.45, gz - 1));
  town.jetpack = { pos: new THREE.Vector3(gx, 1.6, gz - 1), taken: false };
  const jet = jetpackMesh(); jet.scale.setScalar(1.6); jet.position.copy(town.jetpack.pos); scene.add(jet);
  town.jetpack.mesh = jet;
  const jl = textSprite('제트팩 (만지면 장착!)', { size: 40, bg: 'rgba(25,113,194,0.85)' }, 0.45); jl.position.set(gx, 3.2, gz - 1); scene.add(jl);
  town.jetpack.label = jl;
  // 점프대 + 고깔
  const rampMat = mat(0xffd43b, { roughness: 0.6 });
  const ramp = (x, z, len, hgt, wid, yaw) => {
    const ang = Math.atan2(hgt, len), L = Math.hypot(len, hgt);
    _q.setFromEuler(new THREE.Euler(0, yaw, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -ang));
    const c = new THREE.Vector3(0, hgt / 2 - 0.2 * Math.cos(ang), 0).add(new THREE.Vector3(0, 0, 0));
    const m = new THREE.Mesh(new THREE.BoxGeometry(wid, 0.4, L), rampMat); m.quaternion.copy(_q); m.position.set(x, c.y, z); shadowed(m); scene.add(m);
    staticCollider(RAPIER.ColliderDesc.cuboid(wid / 2, 0.2, L / 2).setTranslation(x, c.y, z).setRotation(rq(_q)).setFriction(0.8));
    const stripes = new THREE.Mesh(new THREE.PlaneGeometry(wid, 0.6), new THREE.MeshBasicMaterial({ map: stripeTex('#212529', '#ffd43b', 10) }));
    return m;
  };
  ramp(40, -38, 9, 3.2, 4.5, Math.PI / 2);
  for (let i = 0; i < 8; i++) town.coneSpots.push([30 + i * 2.8, -27 + (i % 2) * 2]);
  town.kartSpawns.push({ x: 30, z: -38, yaw: Math.PI / 2, color: 0xe03131, num: '1' });
  signBoard('카트 경기장 · E로 카트 타기', 28, 0.08, -26.5, 0.3, '#c92a2a');
  town.rects.push({ x: gx, z: gz, w: 12, d: 8, c: '#c92a2a' });
}

function buildPoolZone(town) {
  // 다이빙대 (12m) + 경사로
  const px = -46, pz = -50;
  staticBox(px, 11.6, pz, 5, 0.8, 5, mat(0xe8590c));
  staticBox(px, 5.8, pz, 1.6, 11.6, 1.6, mat(0xf4a261));
  for (const [x, z, w, d] of [[px, pz - 2.4, 5, 0.12], [px - 2.4, pz, 0.12, 5]]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), mat(0xffffff)); rl.position.set(x, 12.45, z); scene.add(rl); staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.45, d / 2).setTranslation(x, 12.45, z)); }
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.15, 3), mat(0x339af0)); board.position.set(px, 12.05, pz + 3.8); scene.add(board);
  staticCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.075, 1.5).setTranslation(px, 12.05, pz + 3.8));
  {
    const ang = THREE.MathUtils.degToRad(32), x0 = px + 2.5, x1 = x0 + 12 / Math.tan(ang), len = Math.hypot(x1 - x0, 12);
    staticBox((x0 + x1) / 2, 6 - 0.25 * Math.cos(ang), pz, len, 0.5, 3.4, mat(0xf6bd60), { rot: [0, 0, -ang] });
  }
  signBoard('다이빙대 12m ↑', -26, 0.08, -46.5, Math.PI / 2 + 0.3, '#e8590c');
  town.rects.push({ x: px, z: pz, w: 5, d: 5, c: '#e8590c' });
  // 공 풀장
  const cx = -46, cz = -38, size = 9, wh = 1.4, th = 0.4;
  const wallMat = mat(0xffffff);
  staticBox(cx, wh / 2, cz - size / 2, size + th, wh, th, wallMat);
  staticBox(cx, wh / 2, cz + size / 2, size + th, wh, th, wallMat);
  staticBox(cx - size / 2, wh / 2, cz, th, wh, size, wallMat);
  staticBox(cx + size / 2, wh / 2, cz, th, wh, size, wallMat);
  const BR = 0.32, palette = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c], count = 220;
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(BR, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }), count);
  inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
  const bodies = [], color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const x = cx + rand(-size / 2 + 0.6, size / 2 - 0.6), z = cz + rand(-size / 2 + 0.6, size / 2 - 0.6), y = 0.4 + (i / count) * 2.4;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.3).setAngularDamping(0.5));
    const col = world.createCollider(RAPIER.ColliderDesc.ball(BR).setDensity(0.25).setRestitution(0.35).setFriction(0.4).setCollisionGroups(GROUPS.props), body);
    town.ballHandles.add(col.handle);
    bodies.push(body);
    inst.setColorAt(i, color.setHex(palette[i % palette.length]));
  }
  scene.add(inst);
  town.instanced.push({ inst, bodies });
  town.zones.ballPit = { minX: cx - size / 2, maxX: cx + size / 2, minZ: cz - size / 2, maxZ: cz + size / 2, pos: new THREE.Vector3(cx, 0, cz) };
  signBoard('공 풀장 (다이빙대에서 풍덩!)', -40, 0.08, -31.5, 0.3, '#1982c4');
  town.rects.push({ x: cx, z: cz, w: size, d: size, c: '#ffd43b' });
  // 파라솔·선베드
  for (const [x, z, c] of [[-27, -30.5, '#ff6b6b'], [-36, -27.5, '#4dabf7']]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), mat(0xffffff)); pole.position.set(x, 1.3, z);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.6, 12, 1, true), new THREE.MeshStandardMaterial({ map: stripeTex('#ffffff', c, 12), side: THREE.DoubleSide })); top.position.set(x, 2.7, z);
    shadowed(pole); shadowed(top); scene.add(pole, top);
  }
}

function buildCannonPark(town) {
  const c = makeCannon(town, { x: 52, z: 28, yaw: Math.atan2(-22, 22), elev: THREE.MathUtils.degToRad(40), speed: 23.4, label: '대포 타는 곳' });
  town.cannons.push(c);
  const target = new THREE.Group();
  [[6, 0xffffff], [4.8, 0xe63946], [3.6, 0xffffff], [2.4, 0xe63946], [1.2, 0xffd43b]].forEach(([r, col], i) => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 48), mat(col, { roughness: 0.9 }));
    d.rotation.x = -Math.PI / 2; d.position.y = 0.04 + i * 0.006; d.receiveShadow = true; target.add(d);
  });
  target.position.set(30, 0, 50); scene.add(target);
  town.zones.target = { x: 30, z: 50, r: 6, pos: new THREE.Vector3(30, 0, 50) };
  for (const [x, z] of [[26, 30], [36, 54], [53, 52], [27, 42]]) {
    const hay = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 18), mat(0xe9c46a, { roughness: 1 })); hay.rotation.z = Math.PI / 2; hay.position.set(x, 1.1, z); shadowed(hay); scene.add(hay);
    _q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    staticCollider(RAPIER.ColliderDesc.cylinder(0.8, 1.1).setTranslation(x, 1.1, z).setRotation(rq(_q)));
  }
  signBoard('대포 공원 · 과녁 한가운데 착지!', 44, 0.08, 25.5, -0.3, '#d62828');
}

function buildClockTower(town) {
  const hx = -40, hz = 46;
  const wall = windowTex('#f1e3c6', 6, 2, { door: true }), wallS = windowTex('#f1e3c6', 3, 2);
  staticBox(hx, 5, hz, 22, 10, 12, [wallS, wallS, mat(0x8d6e63), mat(0x8d6e63), wallS, wall]);
  for (let i = 0; i < 6; i++) { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 9.6, 14), mat(0xffffff)); col.position.set(hx - 9 + i * 3.6, 4.8, hz - 6.8); shadowed(col); scene.add(col); staticCollider(RAPIER.ColliderDesc.cylinder(4.8, 0.42).setTranslation(col.position.x, 4.8, col.position.z)); }
  const pedi = new THREE.Mesh(new THREE.BoxGeometry(23, 0.6, 2), mat(0xe9ecef)); pedi.position.set(hx, 9.9, hz - 6.6); shadowed(pedi); scene.add(pedi);
  staticCollider(RAPIER.ColliderDesc.cuboid(11.5, 0.3, 1).setTranslation(hx, 9.9, hz - 6.6));
  // 탑
  const tw = windowTex('#e9d8b4', 2, 4);
  staticBox(hx, 20, hz, 6, 20, 6, [tw, tw, mat(0x8d6e63), mat(0x8d6e63), tw, tw]);
  staticBox(hx, 30.25, hz, 7, 0.5, 7, mat(0x8d6e63));
  for (const [x, z, w, d] of [[hx, hz - 3.4, 7, 0.2], [hx, hz + 3.4, 7, 0.2], [hx - 3.4, hz, 0.2, 7], [hx + 3.4, hz, 0.2, 7]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), mat(0xffffff)); m.position.set(x, 30.8, z); scene.add(m); }
  // 발코니 (20m)
  const bal = mat(0xb08968);
  staticBox(hx, 20, hz - 5, 14, 0.5, 4, bal); staticBox(hx, 20, hz + 5, 14, 0.5, 4, bal);
  staticBox(hx - 5, 20, hz, 4, 0.5, 6, bal); staticBox(hx + 5, 20, hz, 4, 0.5, 6, bal);
  // 시계
  const faceTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#fffdf5'; c.beginPath(); c.arc(128, 128, 122, 0, 7); c.fill();
    c.lineWidth = 10; c.strokeStyle = '#5f3dc4'; c.stroke();
    c.fillStyle = '#343a40'; c.font = `900 30px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2 - Math.PI / 2; c.fillText(String(i), 128 + Math.cos(a) * 95, 128 + Math.sin(a) * 95); }
  });
  town.clockHands = [];
  for (let i = 0; i < 4; i++) {
    const yaw = (i * Math.PI) / 2, n = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const face = new THREE.Mesh(new THREE.CircleGeometry(2.3, 40), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.5 }));
    face.position.set(hx + n.x * 3.03, 26, hz + n.z * 3.03); face.rotation.y = yaw; scene.add(face);
    const hourH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 0.05).translate(0, 0.55, 0), mat(0x212529));
    const minH = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.8, 0.05).translate(0, 0.85, 0), mat(0x212529));
    for (const hnd of [hourH, minH]) { hnd.position.set(hx + n.x * 3.08, 26, hz + n.z * 3.08); hnd.rotation.y = yaw; scene.add(hnd); }
    town.clockHands.push({ hourH, minH });
  }
  // 깃발
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 8), mat(0xdee2e6)); pole.position.set(hx + 2.8, 32.5, hz + 2.8); scene.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3, 10, 4), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: canvasTex(256, 150, (c, w, h) => { c.fillStyle = '#ff7a2f'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `900 56px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('겜브링', w / 2, h / 2 + 3); }) }));
  flag.position.set(hx + 2.8 + 1.1, 33.8, hz + 2.8); scene.add(flag);
  town.flag = flag;
  // 오르는 길: 트램펄린
  trampoline(town, hx - 4, 0, hz - 10.5, 2.2, 0x7950f2);
  trampoline(town, hx - 8, 10, hz + 2, 2.0, 0x7950f2);
  trampoline(town, hx + 8, 10, hz + 2, 2.0, 0x7950f2);
  trampoline(town, hx - 5, 20.25, hz + 5.2, 1.5, 0xffd43b);
  town.zones.tower = { minX: hx - 3.9, maxX: hx + 3.9, minZ: hz - 3.9, maxZ: hz + 3.9, minY: 30.2, pos: new THREE.Vector3(hx, 30.5, hz) };
  town.gamepadSpots.push(new THREE.Vector3(hx, 32, hz));
  signBoard('시계탑 · 트램펄린 타고 꼭대기까지!', -27, 0.08, 26, 0.4, '#7950f2', 4);
  town.rects.push({ x: hx, z: hz, w: 22, d: 12, c: '#b08968' });
}

function buildLake(town) {
  // 부두
  const wood = mat(0xa47148, { roughness: 0.9 });
  const pz0 = -67, pz1 = -84, px = 14;
  staticBox(px, 0.55, (pz0 + pz1) / 2, 3, 0.3, pz0 - pz1, wood);
  for (let z = pz0 - 1; z > pz1; z -= 3) for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4, 8), wood); post.position.set(px + s * 1.4, -1.3, z); post.castShadow = true; scene.add(post); }
  const db = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 3), mat(0x339af0)); db.position.set(px, 1.0, pz1 - 1.2); db.rotation.x = 0.05; scene.add(db);
  staticCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.06, 1.5).setTranslation(px, 1.0, pz1 - 1.2));
  // 대왕 고무오리 (물에 뜸)
  const duck = new THREE.Group();
  const yellow = mat(0xffd43b, { roughness: 0.35 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 18), yellow); b.scale.set(1.2, 0.85, 1);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 16), yellow); h.position.set(0, 1.35, 0.9);
  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10), mat(0xff922b)); beak.scale.set(1, 0.45, 1.2); beak.position.set(0, 1.2, 1.8);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(0x111111)); e.position.set(0.38 * s, 1.6, 1.65); duck.add(e); }
  duck.add(b, h, beak); shadowed(duck); scene.add(duck);
  const duckBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-14, 0, -84).setLinearDamping(0.6).setAngularDamping(1.5));
  world.createCollider(RAPIER.ColliderDesc.ball(1.6).setDensity(0.12).setRestitution(0.5).setCollisionGroups(GROUPS.props), duckBody);
  town.dynamics.push({ mesh: duck, body: duckBody, floats: true });
  town.gamepadSpots.push(new THREE.Vector3(34, 0.05, -88));
  // 갈대·바위
  for (let i = 0; i < 40; i++) {
    const a = R() * Math.PI * 2, x = Math.cos(a) * 54 * 1.2, z = -84 + Math.sin(a) * 15 * 1.2;
    if (Math.abs(x - px) < 4 && z > -72) continue;
    const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.4, 4), mat(0x5c940d)); reed.position.set(x + R() * 2 - 1, heightAt(x, z) + 0.6, z + R() * 2 - 1); scene.add(reed);
  }
  signBoard('호수 · 수영할 수 있어요', 18, 0.08, -65.5, 0.2, '#1c7ed6');
}

function buildHill(town) {
  // 언덕 위 초대형 대포 (엔딩)
  const fc = makeCannon(town, { x: 0, z: 94, yaw: Math.PI, elev: THREE.MathUtils.degToRad(72), speed: 60, scale: 2.2, color: 0x5f3dc4 });
  fc.zone.set(0, 0, 94 + 3.6 * 2.2); fc.zone.y = heightAt(fc.zone.x, fc.zone.z);
  fc.ring.position.set(fc.zone.x, fc.zone.y + 0.15, fc.zone.z); fc.ring.scale.setScalar(1.5);
  const lock = new THREE.Group();
  const chainMat = mat(0x868e96, { metalness: 0.8, roughness: 0.3 });
  for (let i = 0; i < 2; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.12, 8, 30), chainMat); c.position.set(0, 4.5 + i * 1.6, 0); c.rotation.x = Math.PI / 2 - 0.4; lock.add(c); }
  const padlock = new THREE.Mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 2, 0.15), mat(0xfab005, { metalness: 0.7, roughness: 0.3 })); padlock.position.set(0, 3.6, 2.4); lock.add(padlock);
  lock.position.set(0, fc.pivotPos.y - 3.3, 94); scene.add(lock);
  const lockSign = textSprite(['🔒 초대형 대포', '미션 7개를 깨면 열려요'], { size: 46, bg: 'rgba(95,61,196,0.88)' }, 1.1);
  lockSign.position.set(0, fc.zone.y + 3.4, fc.zone.z + 1.5); scene.add(lockSign);
  town.finalCannon = Object.assign(fc, { lock, lockSign, unlocked: false });
  // 미끄럼틀 (언덕을 따라 서쪽으로)
  const slideMat = mat(0x4dabf7, { roughness: 0.25 }), railMat = mat(0xffd43b, { roughness: 0.4 });
  const pts = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16, x = -9 - t * 31, z = 92 - t * 26 + Math.sin(t * Math.PI) * 4; pts.push(new THREE.Vector3(x, heightAt(x, z) + 0.9 + (1 - t) * 0.5, z)); }
  const start = pts[0];
  staticBox(start.x + 1.5, start.y - 0.1, start.z, 4, 0.4, 4, mat(0xff922b));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b2 = pts[i + 1], mid = a.clone().add(b2).multiplyScalar(0.5), dir = b2.clone().sub(a), L = dir.length();
    _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
    const m = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, L + 0.15), slideMat); m.position.copy(mid); m.quaternion.copy(_q); m.receiveShadow = true; m.castShadow = true; scene.add(m);
    const col = staticCollider(RAPIER.ColliderDesc.cuboid(1.5, 0.15, L / 2 + 0.07).setTranslation(mid.x, mid.y, mid.z).setRotation(rq(_q)).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min));
    town.slides.add(col.handle);
    for (const s of [-1, 1]) {
      const off = new THREE.Vector3(1.55 * s, 0.4, 0).applyQuaternion(_q);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, L + 0.15), railMat); r.position.copy(mid).add(off); r.quaternion.copy(_q); r.castShadow = true; scene.add(r);
      staticCollider(RAPIER.ColliderDesc.cuboid(0.08, 0.3, L / 2).setTranslation(mid.x + off.x, mid.y + off.y, mid.z + off.z).setRotation(rq(_q)).setFriction(0));
    }
  }
  signBoard('대왕 미끄럼틀', start.x + 2, start.y, start.z + 3, 0, '#1c7ed6');
  signBoard('언덕 · 초대형 대포 ↑', 8, 0.08, 66, 0, '#5f3dc4');
}

function buildForest(town) {
  for (let x = -106; x <= -70; x += 6.5) for (let z = -58; z <= 60; z += 6.5) {
    const jx = x + (R() - 0.5) * 4, jz = z + (R() - 0.5) * 4;
    if (Math.hypot(jx + 88, jz - 18) < 9) continue;
    if (Math.abs(jz) < 3.5) continue; // 오솔길
    tree(R() < 0.55 ? 'pine' : 'round', jx, jz, 0.9 + R() * 0.6);
  }
  for (const [x, z, s] of [[-76, 6, 1.1], [-82, -14, 1.3], [-96, 4, 1.0], [-74, 34, 1.2], [-92, -36, 1.1], [-82, 18, 1.0]]) mushroom(town, x, z, s);
  // 나무집
  const tx = -88, tz = 18, ty = heightAt(tx, tz);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 12, 12), mat(0x8b5a2b, { roughness: 0.95 })); trunk.position.set(tx, ty + 6, tz - 3); shadowed(trunk); scene.add(trunk);
  staticCollider(RAPIER.ColliderDesc.cylinder(6, 1.1).setTranslation(tx, ty + 6, tz - 3));
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(4.5, 1), new THREE.MeshStandardMaterial({ color: 0x3f9e4d, flatShading: true, roughness: 0.85 })); crown.position.set(tx, ty + 14, tz - 3); shadowed(crown); scene.add(crown);
  staticBox(tx, ty + 9, tz, 7, 0.4, 6, mat(0xa47148));
  const hut = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 3), mat(0xd9a066)); hut.position.set(tx, ty + 10.5, tz - 1.2); shadowed(hut); scene.add(hut);
  staticCollider(RAPIER.ColliderDesc.cuboid(2, 1.3, 1.5).setTranslation(tx, ty + 10.5, tz - 1.2));
  const hr = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 4), mat(0x2b8a3e)); hr.position.set(tx, ty + 12.6, tz - 1.2); hr.rotation.y = Math.PI / 4; shadowed(hr); scene.add(hr);
  for (const [x, z, w, d] of [[tx, tz + 2.9, 7, 0.1], [tx - 3.4, tz, 0.1, 6], [tx + 3.4, tz, 0.1, 6]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), mat(0xa47148)); r.position.set(x, ty + 9.55, z); scene.add(r); }
  town.gamepadSpots.push(new THREE.Vector3(tx, ty + 10.6, tz + 1.4));
  signBoard('숲 · 버섯은 통통 튀어요', -68, 0.08, 6, Math.PI / 2, '#2b8a3e');
}

function buildRaceTrack(town) {
  const outer = new THREE.Shape(); outer.absellipse(0, 0, 20, 44, 0, Math.PI * 2);
  const hole = new THREE.Path(); hole.absellipse(0, 0, 12, 36, 0, Math.PI * 2); outer.holes.push(hole);
  const dirt = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#c49a6c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(${120 + Math.random() * 60 | 0},${90 + Math.random() * 40 | 0},60,0.5)`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, { repeat: [0.2, 0.2] });
  const track = new THREE.Mesh(new THREE.ShapeGeometry(outer, 64), new THREE.MeshStandardMaterial({ map: dirt, roughness: 1 }));
  track.rotation.x = -Math.PI / 2; track.position.set(88, 0.05, 0); track.receiveShadow = true; scene.add(track);
  // 큰 점프대 (서쪽 직선, 북쪽으로 뛰어오름)
  const rx = 72, L = 10, H = 4, ang = Math.atan2(H, L), len = Math.hypot(L, H);
  _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang);
  const rampM = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, len), new THREE.MeshStandardMaterial({ map: stripeTex('#ffd43b', '#212529', 12), roughness: 0.6 }));
  rampM.quaternion.copy(_q); rampM.position.set(rx, H / 2 - 0.25 * Math.cos(ang), 0); shadowed(rampM); scene.add(rampM);
  staticCollider(RAPIER.ColliderDesc.cuboid(3.5, 0.25, len / 2).setTranslation(rx, H / 2 - 0.25 * Math.cos(ang), 0).setRotation(rq(_q)).setFriction(0.8));
  const sup = new THREE.Mesh(new THREE.BoxGeometry(6.6, H - 0.3, 0.6), mat(0x495057)); sup.position.set(rx, (H - 0.3) / 2, -L / 2 + 0.4); scene.add(sup);
  staticCollider(RAPIER.ColliderDesc.cuboid(3.3, (H - 0.3) / 2, 0.3).setTranslation(rx, (H - 0.3) / 2, -L / 2 + 0.4));
  town.gamepadSpots.push(new THREE.Vector3(rx, 6.2, -12));
  // 타이어 더미
  for (const [x, z] of [[100, 40], [76, 42], [100, -40], [76, -42], [108, 0]]) for (let k = 0; k < 3; k++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.25, 8, 16), mat(0x212529, { roughness: 0.9 })); t.rotation.x = Math.PI / 2; t.position.set(x, 0.25 + k * 0.5, z); t.castShadow = true; scene.add(t);
  }
  // 관중석
  const stand = new THREE.Group();
  for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(2, 0.6, 18), mat([0xe03131, 0xf8f9fa, 0x1c7ed6, 0xf8f9fa][i])); s.position.set(i * 1.6, 0.3 + i * 0.6, 0); stand.add(s); }
  stand.position.set(110.5 - 6, 0, 0); shadowed(stand); scene.add(stand);
  staticCollider(RAPIER.ColliderDesc.cuboid(3.2, 1.3, 9).setTranslation(107, 1.3, 0));
  for (const z of [-30, 30]) { const fl = textSprite('🏁', { size: 80, bg: null }, 1.6); fl.position.set(rx, 3, z); scene.add(fl); }
  town.kartSpawns.push({ x: rx, z: 30, yaw: Math.PI, color: 0xfab005, num: '7' });
  signBoard('레이스 트랙 · 큰 점프대!', 66.5, 0.08, 14, -Math.PI / 2 + 0.3, '#fab005');
}

// ───────────── 마을 전체 만들기 ─────────────
export function buildTown() {
  const town = {
    heightAt, waterAt,
    trampolines: new Map(), slides: new Set(), ballHandles: new Set(),
    bananaSpots: [], coneSpots: [], bananas: [], cannons: [], gamepadSpots: [], kartSpawns: [],
    zones: {}, rects: [], dynamics: [], instanced: [],
    npcZones: [
      { cx: 0, cz: 0, r: 11.5, avoidR: 7.2, n: 4 }, { cx: 0, cz: -32, r: 9, n: 3 }, { cx: 35, cz: 2, r: 6, n: 2 },
      { cx: -33, cz: 9, r: 4, n: 1 }, { cx: -40, cz: 32, r: 6, n: 2 }, { cx: 0, cz: 40, r: 4, n: 2 },
    ],
  };
  buildTerrain();
  buildWater(town);
  buildRoads(town);
  buildPlaza(town);
  buildTrampolinePark(town);
  buildBowling(town);
  buildShops(town);
  buildHouses(town);
  buildKartPark(town);
  buildPoolZone(town);
  buildCannonPark(town);
  buildClockTower(town);
  buildLake(town);
  buildHill(town);
  buildForest(town);
  buildRaceTrack(town);
  buildLamps();
  // 주차된 차
  [[-6, -22.6, Math.PI / 2, 0x4dabf7], [8, -22.6, Math.PI / 2, 0xff6b6b], [17.4, 30, 0, 0x51cf66], [-17.4, -8, 0, 0xfcc419], [22.6, -30, Math.PI, 0xcc5de8], [-22.6, 30, Math.PI, 0xff922b]]
    .forEach(([x, z, y, c]) => parkedCar(x, z, y, c));
  // 마을 안 나무
  for (const [x, z] of [[-13, -13], [13, 13], [-28, -13], [-28, 13], [-52, 13], [-52, -13], [28, 28], [54, 40], [28, 13], [54, 13], [-28, 54], [-52, 54], [-27, -54], [27, -14]]) tree('round', x, z, 0.9 + R() * 0.3);
  // 호숫가·언덕·바깥 테두리 나무
  for (let i = 0; i < 26; i++) { const a = R() * Math.PI * 2, e = 1.35 + R() * 0.4, x = Math.cos(a) * 54 * e, z = -84 + Math.sin(a) * 15 * e; if (z < -64 && Math.abs(x) < 104 && !(Math.abs(x - 14) < 5 && z > -72)) tree(R() < 0.5 ? 'round' : 'pine', x, z, 1 + R() * 0.4); }
  for (let i = 0; i < 22; i++) { const x = (R() - 0.5) * 180, z = 70 + R() * 32; if (Math.abs(x) < 14 && z > 80) continue; if (x < -3 && x > -46 && z > 60 && z < 98) continue; tree(R() < 0.5 ? 'round' : 'pine', x, z, 1 + R() * 0.5); }
  for (let t = -108; t <= 108; t += 7) for (const [x, z] of [[t, 108 + R() * 3], [t, -108 - R() * 3], [108 + R() * 3, t], [-108 - R() * 3, t]]) tree(R() < 0.6 ? 'pine' : 'round', x, z, 1.2 + R() * 0.6);
  for (const [x, z] of [[64, 50], [112 - 6, 50], [64, -50], [70, -46]]) tree('round', x, z, 1.1);
  buildTrees();
  buildPlants(town);
  // 바나나
  const bGeo = new THREE.TorusGeometry(0.26, 0.075, 8, 18, Math.PI * 0.85), bMat = mat(0xffd93d, { roughness: 0.5 });
  for (const [x, z] of town.bananaSpots) {
    const m = new THREE.Mesh(bGeo, bMat); m.rotation.set(-Math.PI / 2, 0, rand(0, 6)); m.position.set(x, 0.16, z); m.castShadow = true; scene.add(m);
    town.bananas.push({ mesh: m, x, z, cd: 0 });
  }
  // 고깔 (움직이는 소품)
  const coneGeo = mergeGeometries([new THREE.ConeGeometry(0.32, 0.9, 16).translate(0, 0.5, 0), new THREE.BoxGeometry(0.7, 0.06, 0.7).translate(0, 0.03, 0)]);
  const coneMat = new THREE.MeshStandardMaterial({ map: stripeTex('#ff6b00', '#ffffff', 2), roughness: 0.6 });
  coneMat.map.rotation = Math.PI / 2; coneMat.map.center.set(0.5, 0.5); coneMat.map.repeat.set(1, 2);
  for (const [x, z] of town.coneSpots) {
    const m = new THREE.Mesh(coneGeo, mat(0xff6b00, { roughness: 0.5 }));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.1, z));
    world.createCollider(RAPIER.ColliderDesc.cone(0.45, 0.32).setTranslation(0, 0.45, 0).setDensity(0.4).setCollisionGroups(GROUPS.props), body);
    m.castShadow = true; scene.add(m);
    town.dynamics.push({ mesh: m, body });
  }
  // 게임패드
  town.gamepads = town.gamepadSpots.map((p) => { const m = gamepadMesh(); m.position.copy(p); scene.add(m); return { mesh: m, pos: p, taken: false }; });
  // 투명 벽
  for (const [x, z, w, d] of [[0, 113, 230, 2], [0, -113, 230, 2], [113, 0, 2, 230], [-113, 0, 2, 230]]) staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 40, d / 2).setTranslation(x, 30, z));

  const t0 = performance.now();
  town.update = (dt) => {
    for (const t of waterTexs) { t.offset.x += dt * 0.018; t.offset.y += dt * 0.011; }
    for (const tr of town.trampolines.values()) {
      tr.squash = Math.max(0, tr.squash - dt * 3);
      const s = 1 + Math.sin(tr.squash * Math.PI * 3) * tr.squash * (tr.mushroom ? 0.18 : 0.12);
      if (tr.mushroom) tr.frame.scale.set(s, 0.55 / s, s); else tr.frame.scale.set(s, s, 1);
    }
    // 분수 물줄기
    const { drops, n } = town.fountain, time = (performance.now() - t0) / 1000;
    for (let i = 0; i < n; i++) {
      const jet = i % 8, ph = ((time * 0.9 + (i / n) * 7.3) % 1), a = (jet / 8) * Math.PI * 2;
      const r = 1.3 + ph * 3.6, y = 2.6 + ph * 3.2 - ph * ph * 5.4;
      _m.compose(_v.set(Math.cos(a) * r, Math.max(0.6, y), Math.sin(a) * r), _q.identity(), _s.set(1, 1, 1)); drops.setMatrixAt(i, _m);
    }
    drops.instanceMatrix.needsUpdate = true;
    // 시계
    const d = new Date(), mins = d.getMinutes() + d.getSeconds() / 60, hrs = (d.getHours() % 12) + mins / 60;
    for (const h of town.clockHands) { h.hourH.rotation.z = -(hrs / 12) * Math.PI * 2; h.minH.rotation.z = -(mins / 60) * Math.PI * 2; }
    town.flag.rotation.y = Math.sin(time * 2) * 0.15;
    for (const g of town.gamepads) if (!g.taken) { g.mesh.rotation.y += dt * 1.8; g.mesh.position.y = g.pos.y + Math.sin(time * 2 + g.pos.x) * 0.25; }
    if (town.jetpack && !town.jetpack.taken) { town.jetpack.mesh.rotation.y += dt * 1.5; town.jetpack.mesh.position.y = town.jetpack.pos.y + Math.sin(time * 2) * 0.15; }
    for (const c of town.cannons) c.ring.material.opacity = 0.55 + Math.sin(time * 5) * 0.35;
    if (town.finalCannon.unlocked) town.finalCannon.ring.material.opacity = 0.55 + Math.sin(time * 6) * 0.4;
    else town.finalCannon.ring.material.opacity = 0.15;
    for (const b of town.bananas) b.mesh.rotation.z += dt * 0.5;
  };
  town.syncDynamics = () => {
    for (const d of town.dynamics) { const t = d.body.translation(), r = d.body.rotation(); d.mesh.position.set(t.x, t.y, t.z); d.mesh.quaternion.set(r.x, r.y, r.z, r.w); }
    for (const it of town.instanced) {
      for (let i = 0; i < it.bodies.length; i++) { const t = it.bodies[i].translation(), r = it.bodies[i].rotation(); _m.compose(_v.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1)); it.inst.setMatrixAt(i, _m); }
      it.inst.instanceMatrix.needsUpdate = true;
    }
  };
  // 물에 뜨는 소품
  town.stepProps = (dt) => {
    for (const d of town.dynamics) {
      if (!d.floats) continue;
      const t = d.body.translation(), w = waterAt(t.x, t.z);
      if (!w || t.y > w.surface + 0.6) continue;
      const m = d.body.mass(), v = d.body.linvel(), depth = w.surface + 0.6 - t.y;
      d.body.applyImpulse({ x: -v.x * m * 0.5 * dt, y: m * 26 * Math.min(depth / 1.2, 1.4) * dt - v.y * m * 1.5 * dt, z: -v.z * m * 0.5 * dt }, true);
    }
    const b = town.bowling;
    b.cd -= dt;
    let down = 0;
    for (const p of b.pins) { const r = p.body.rotation(), pt = p.body.translation(); const upY = 1 - 2 * (r.x * r.x + r.z * r.z); p.down = upY < 0.8 || (pt.x - p.home.x) ** 2 + (pt.z - p.home.z) ** 2 > 0.8 || pt.y < -1; if (p.down) down++; }
    b.downCount = down;
  };
  return town;
}

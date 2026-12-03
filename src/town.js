// 겜브링 마을 (대난장판 버전): 땅·바다·도로·건물·놀이터·폭발물 자리
//   북쪽(-z) 바다·부두·등대섬 / 가운데 출발 광장(대포!) / 남쪽 겜마트 주차장(차 24대) / 맨 남쪽 언덕(초대형 대포)
import {
  THREE, RAPIER, world, scene, mat, canvasTex, staticBox, staticCollider, signBoard, shadowed, textSprite,
  GROUPS, rq, rand, seeded, smoothstep, FONT,
} from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Character } from './character.js';
import { emit } from './events.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
const R = seeded(20261203);
const deg = THREE.MathUtils.degToRad;

// 도로: [x0, z0, x1, z1] (폭 8m, 가로 또는 세로)
export const ROADS = [
  [-106, -52, 106, -52], [-76, -16, 76, -16], [-76, 16, 76, 16], [-76, 70, 76, 70],
  [-76, -52, -76, 70], [-36, -52, -36, 70], [36, -52, 36, 70], [76, -52, 76, 70],
];
const XS = [-76, -36, 36, 76], ZS = [-52, -16, 16, 70];
export const BLOCKS = [];
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) BLOCKS.push({ x0: XS[i] + 4, x1: XS[i + 1] - 4, z0: ZS[j] + 4, z1: ZS[j + 1] - 4 });
// 겜마트 주차장: 줄 4개 × 칸 6개 = 24대
export const LOT = { x0: -21, x1: 21, z0: 22, z1: 54, rows: [26.6, 31.8, 43.2, 48.4], cols: [-16, -9.6, -3.2, 3.2, 9.6, 16] };
const ISLAND = { x: -46, z: -88 };
export const SEA_EDGE = -56.5;
export const TOILET = { x: -93, z: 40, r: 4.3, floorY: 1.65, rimY: 3.25 };
export const PIPE_OUT = { x: -16, y: 1.2, z: -60.5 };
// 발사대 빌딩 옥상 (여기서 시작! 대포로 아래 주차장을 펑펑)
export const ROOF = { x0: -6.5, x1: 6.5, z0: -5, z1: 7, y: 10 };
const FX = -20; // 분수 위치 (광장 서쪽)

// ───────────── 지형 ─────────────
export function heightAt(x, z) {
  let h = 0;
  const hz = smoothstep(78, 100, z);
  if (hz > 0) h += 14 * Math.exp(-(x * x) / (2 * 36 * 36)) * hz;
  if (z < -55) {
    h -= 5 * smoothstep(-55, -68, z);
    const di = Math.hypot(x - ISLAND.x, z - ISLAND.z);
    if (di < 14) h = Math.max(h, -5 + 6.6 * smoothstep(14, 6, di) + 0.6 * smoothstep(5, 0, di));
  }
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 106) h += (edge - 106) * 0.9;
  return h;
}
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// 물: 표면 높이와 깊은지 (바다 + 광장 분수)
const SEA_W = { kind: 'sea', surface: -0.4, deep: true };
const FOUNTAIN_W = { kind: 'fountain', surface: 0.55, deep: false };
const TOILET_W = { kind: 'toilet', surface: 2.05, deep: false };
export function waterAt(x, z) {
  if (z < SEA_EDGE) return SEA_W;
  if ((x - FX) ** 2 + z * z < 5.5 * 5.5) return FOUNTAIN_W;
  if ((x - TOILET.x) ** 2 + (z - TOILET.z) ** 2 < TOILET.r * TOILET.r) return TOILET_W;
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
function waterMaterial(repeat, color = 0x2c9ee8) {
  const base = waterTexs[0];
  const t = base ? base.clone() : waterNormalTex();
  t.repeat.set(repeat, repeat); t.needsUpdate = true;
  waterTexs.push(t);
  return new THREE.MeshStandardMaterial({ color, roughness: 0.06, metalness: 0.05, transparent: true, opacity: 0.82, normalMap: t, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.3 });
}

function buildTerrain() {
  const SIZE = 240, SEG = 120;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), tmp = new THREE.Color();
  const sand = new THREE.Color(0xead8a2), wet = new THREE.Color(0xc8b27a), bed = new THREE.Color(0x6f8f86), rock = new THREE.Color(0x9a9488);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const n = vnoise(x * 0.07, z * 0.07) * 0.7 + vnoise(x * 0.3, z * 0.3) * 0.3;
    c.setHex(0x86d468).lerp(tmp.setHex(0x62b44d), n);
    if (z < -50) {
      c.lerp(sand, smoothstep(-50, -54, z));
      if (h < -0.3) c.lerp(wet, smoothstep(-0.3, -1.2, h));
      if (h < -1.5) c.lerp(bed, smoothstep(-1.5, -4, h));
      const di = Math.hypot(x - ISLAND.x, z - ISLAND.z);
      if (di < 12 && h > -0.6) { c.copy(sand); if (h > 1.1) c.lerp(rock, 0.55 + n * 0.3); }
    }
    if (h > 4 && z > 70) c.lerp(tmp.setHex(0x9bdc72), 0.25);
    if (Math.max(Math.abs(x), Math.abs(z)) > 106 && z > -50) c.lerp(tmp.setHex(0x4f9a43), 0.5);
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

function buildSea() {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 72), waterMaterial(18, 0x2a8fe0));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.4, -91);
  sea.receiveShadow = true;
  scene.add(sea);
}

// ───────────── 재질 모음 ─────────────
function windowTex(color, cols, rows, opts = {}) {
  return new THREE.MeshStandardMaterial({ roughness: 0.8, map: windowCanvas(color, cols, rows, opts) });
}
function windowCanvas(color, cols, rows, opts) {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = color; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    if (opts.brick) { c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 2; for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 16); c.stroke(); } } }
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
function labelMat(text, bg, fg = '#ffffff', w = 640, h = 128, size = 76) {
  return new THREE.MeshStandardMaterial({
    roughness: 0.6, map: canvasTex(w, h, (c, W, H) => {
      c.fillStyle = bg; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 22); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 6; c.stroke();
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      let s = size; c.font = `900 ${s}px ${FONT}`;
      while (c.measureText(text).width > W - 40 && s > 20) { s -= 4; c.font = `900 ${s}px ${FONT}`; }
      c.fillText(text, W / 2, H / 2 + 4);
    }),
  });
}
function plate(text, bg, x, y, z, w, rotY = 0, fg) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.2), labelMat(text, bg, fg));
  m.position.set(x, y, z); m.rotation.y = rotY;
  scene.add(m);
  return m;
}
const rect = (town, x, z, w, d, c, round = false) => town.rects.push({ x, z, w, d, c, round });

// ───────────── 도로·인도 ─────────────
function buildRoads() {
  const asphalt = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#5a5e66'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 70 + Math.random() * 40 | 0; c.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    c.fillStyle = '#f2f2f2'; c.fillRect(8, 0, 6, h); c.fillRect(w - 14, 0, 6, h);
  }, { repeat: [1, 1] });
  const W = 8, roadGeos = [], dashGeos = [], inter = [];
  const H = ROADS.filter((r) => r[1] === r[3]), V = ROADS.filter((r) => r[0] === r[2]);
  for (const h of H) for (const v of V) {
    const x = v[0], z = h[1];
    if (x >= Math.min(h[0], h[2]) - 1 && x <= Math.max(h[0], h[2]) + 1 && z >= Math.min(v[1], v[3]) - 1 && z <= Math.max(v[1], v[3]) + 1) inter.push([x, z]);
  }
  for (const [x0, z0, x1, z1] of ROADS) {
    const horiz = z0 === z1;
    const L = horiz ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const g = new THREE.PlaneGeometry(W, L);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L / 16);
    g.rotateX(-Math.PI / 2);
    if (horiz) g.rotateY(Math.PI / 2);
    g.translate(cx, 0.03, cz);
    roadGeos.push(g);
    for (let s = -L / 2 + 3; s < L / 2 - 2; s += 6) {
      const px = horiz ? cx + s : cx, pz = horiz ? cz : cz + s;
      if (inter.some(([ix, iz]) => Math.abs(ix - px) < 6.5 && Math.abs(iz - pz) < 6.5)) continue;
      const d = new THREE.PlaneGeometry(0.22, 3).rotateX(-Math.PI / 2);
      if (horiz) d.rotateY(Math.PI / 2);
      dashGeos.push(d.translate(px, 0.04, pz));
    }
  }
  const rm = new THREE.Mesh(mergeGeometries(roadGeos), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92 }));
  rm.receiveShadow = true; scene.add(rm);
  const dm = new THREE.Mesh(mergeGeometries(dashGeos), new THREE.MeshStandardMaterial({ color: 0xffd43b, roughness: 0.8 }));
  dm.receiveShadow = true; scene.add(dm);
  const im = new THREE.Mesh(mergeGeometries(inter.map(([x, z]) => new THREE.PlaneGeometry(8.2, 8.2).rotateX(-Math.PI / 2).translate(x, 0.036, z))), new THREE.MeshStandardMaterial({ color: 0x5a5e66, roughness: 0.92 }));
  im.receiveShadow = true; scene.add(im);
  // 인도 (블록 테두리, 살짝 높음)
  const sideTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#d9d4cb'; c.fillRect(0, 0, w, h); c.strokeStyle = '#bdb6aa'; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 32); c.lineTo(w, i * 32); c.stroke(); } }, { repeat: [10, 10] });
  const sw = [];
  const strip = (x, z, w, d) => {
    sw.push(new THREE.BoxGeometry(w, 0.08, d).translate(x, 0.04, z));
    staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.04, d / 2).setTranslation(x, 0.04, z).setFriction(0.9));
  };
  for (const b of BLOCKS) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0;
    strip(cx, b.z0 + 1, w, 2); strip(cx, b.z1 - 1, w, 2);
    strip(b.x0 + 1, cz, 2, d - 4); strip(b.x1 - 1, cz, 2, d - 4);
  }
  const swm = new THREE.Mesh(mergeGeometries(sw), new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.9 }));
  swm.receiveShadow = true; scene.add(swm);
  return inter;
}

// 블록 바닥 (광장 타일 등)
function floor(x, z, w, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), material);
  m.position.set(x, 0.04, z); m.receiveShadow = true; scene.add(m);
  staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.04, d / 2).setTranslation(x, 0.04, z).setFriction(0.9));
  return m;
}
const noiseTex = (base, dots, rep, n = 3000) => canvasTex(256, 256, (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { c.fillStyle = dots[i % dots.length]; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 2, 2 + Math.random() * 2); } }, { repeat: rep });

// ───────────── 나무·풀 (인스턴스) ─────────────
const trees = { round: [], pine: [] };
function tree(type, x, z, s = 1) { trees[type].push({ x, z, s, y: heightAt(x, z) }); }
function buildTrees() {
  const blob = mergeGeometries([
    new THREE.IcosahedronGeometry(1.6, 1),
    new THREE.IcosahedronGeometry(1.2, 1).translate(0.9, -0.3, 0.4),
    new THREE.IcosahedronGeometry(1.15, 1).translate(-0.8, -0.2, -0.5),
    new THREE.IcosahedronGeometry(1.0, 1).translate(0.1, 0.8, -0.3),
  ]);
  const pineGeo = mergeGeometries([
    new THREE.ConeGeometry(1.7, 2.2, 8),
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
const nearRoad = (x, z, pad) => ROADS.some(([x0, z0, x1, z1]) => (z0 === z1
  ? Math.abs(z - z0) < pad && x > Math.min(x0, x1) - pad && x < Math.max(x0, x1) + pad
  : Math.abs(x - x0) < pad && z > Math.min(z0, z1) - pad && z < Math.max(z0, z1) + pad));
function blockedForPlants(x, z, town) {
  if (heightAt(x, z) < -0.15 || z < -50) return true;
  if (nearRoad(x, z, 5)) return true;
  for (const b of BLOCKS) {
    if (x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5) {
      const residential = b.x0 === -72 && b.z0 === 20;
      if (!residential) return true;
    }
  }
  if (x > 79 && x < 107 && z > -38 && z < 54) { const e = Math.hypot((x - 93) / 13.5, (z - 8) / 43); if (e > 0.42 && e < 1.08) return true; }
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
  while ((n < N || f < flowerN) && guard++ < 70000) {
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
function buildLamps(inter) {
  const spots = [];
  for (const [x0, z0, x1, z1] of ROADS) {
    const horiz = z0 === z1;
    const a = horiz ? Math.min(x0, x1) : Math.min(z0, z1), b = horiz ? Math.max(x0, x1) : Math.max(z0, z1);
    for (let t = a + 9; t < b - 4; t += 18) for (const s of [-5.3, 5.3]) {
      const x = horiz ? t : x0 + s, z = horiz ? z0 + s : t;
      if (inter.some(([ix, iz]) => Math.abs(ix - x) < 9 && Math.abs(iz - z) < 9)) continue;
      if (Math.abs(x) < 9 && z > 8 && z < 24) continue; // 대포 날아가는 길
      if (z < -55) continue;
      spots.push([x, z, horiz ? (s < 0 ? -Math.PI / 2 : Math.PI / 2) : (s < 0 ? 0 : Math.PI)]);
    }
  }
  // 주차장 안
  for (const [x, z] of [[-26, 38], [26, 38], [-12.8, 37.5], [12.8, 37.5]]) spots.push([x, z, 0]);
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
function bench(x, z, yaw, y = 0.08) {
  const g = new THREE.Group();
  const wood = mat(0xc07b3c, { roughness: 0.85 }), iron = mat(0x37474f, { roughness: 0.5, metalness: 0.5 });
  for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.16), wood); p.position.set(0, 0.5, -0.2 + i * 0.2); g.add(p); }
  for (let i = 0; i < 2; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.06), wood); p.position.set(0, 0.75 + i * 0.22, -0.32); p.rotation.x = -0.15; g.add(p); }
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.6), iron); l.position.set(0.95 * s, 0.25, -0.05); g.add(l); }
  g.position.set(x, y, z); g.rotation.y = yaw; shadowed(g); scene.add(g);
  _q.setFromAxisAngle(UP, yaw);
  staticCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.3, 0.3).setTranslation(x, y + 0.3, z).setRotation(rq(_q)));
}
function bin(x, z) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.9, 14), mat(0x2b8a3e, { roughness: 0.6 })); b.position.y = 0.45;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 14), mat(0x237032)); lid.position.y = 0.92;
  g.add(b, lid); g.position.set(x, 0.08, z); shadowed(g); scene.add(g);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.48, 0.32).setTranslation(x, 0.56, z));
}
function flowerBed(x, z, r = 1.5) {
  const bed = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.1, 0.5, 20), mat(0xbfa98a)); bed.position.set(x, 0.33, z); shadowed(bed); scene.add(bed);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.15, r - 0.15, 0.05, 20), mat(0x6b4a2b)); soil.position.set(x, 0.58, z); scene.add(soil);
  for (let i = 0; i < 14; i++) { const a = R() * 6.28, rr = R() * (r - 0.4); const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mat([0xff6b9a, 0xffd43b, 0xffffff, 0xb197fc][i % 4], { emissive: 0x111111 })); fl.position.set(x + Math.cos(a) * rr, 0.75, z + Math.sin(a) * rr); scene.add(fl); }
  staticCollider(RAPIER.ColliderDesc.cylinder(0.3, r + 0.1).setTranslation(x, 0.3, z));
}
function ramp(x, z, len, hgt, wid, yaw, color = 0xffd43b, tex) {
  // yaw 방향으로 올라가는 점프대
  const ang = Math.atan2(hgt, len), L = Math.hypot(len, hgt);
  _q.setFromEuler(new THREE.Euler(0, yaw, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -ang));
  const cy = hgt / 2 - 0.2 * Math.cos(ang);
  const m = new THREE.Mesh(new THREE.BoxGeometry(wid, 0.4, L), tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }) : mat(color, { roughness: 0.6 }));
  m.quaternion.copy(_q); m.position.set(x, cy, z); shadowed(m); scene.add(m);
  staticCollider(RAPIER.ColliderDesc.cuboid(wid / 2, 0.2, L / 2).setTranslation(x, cy, z).setRotation(rq(_q)).setFriction(0.8));
  return m;
}

// ───────────── 놀이기구 ─────────────
function trampoline(town, x, y, z, r = 2.2, color = 0x2f80ed, min = 20) {
  const frame = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, 0.15, 10, 40), mat(color, { roughness: 0.4 }));
  frame.rotation.x = Math.PI / 2; frame.position.set(x, y + 0.08, z); frame.castShadow = true;
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.88, 0.04, 36), mat(min > 24 ? 0x5c3d00 : 0x23262e, { roughness: 0.45 }));
  pad.position.set(x, y + 0.05, z); pad.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.5, r * 0.56, 36), new THREE.MeshBasicMaterial({ color: min > 24 ? 0xffd43b : 0xffffff, transparent: true, opacity: 0.4 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.08, z);
  scene.add(frame, pad, ring);
  const col = staticCollider(RAPIER.ColliderDesc.cylinder(0.16, r).setTranslation(x, y - 0.12, z).setRestitution(0.95).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max));
  town.trampolines.set(col.handle, { frame, squash: 0, min });
}
function mushroom(town, x, z, s = 1) {
  const y = heightAt(x, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * s, 0.55 * s, 1.5 * s, 14), mat(0xfff3e0, { roughness: 0.8 }));
  stem.position.set(x, y + 0.75 * s, z);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.6 * s, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe03131, { roughness: 0.5 }));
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
  town.trampolines.set(col.handle, { frame: cap, squash: 0, mushroom: true, min: 20 });
}
function slide(town, pts, color = 0x4dabf7) {
  const slideMat = mat(color, { roughness: 0.25 }), railMat = mat(0xffd43b, { roughness: 0.4 });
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
}

// 대포 (조준 가능: setAim)
function makeCannon(town, { x, z, yaw, elev, speed, scale = 1, color = 0x30343b, label, aim = false, y: yOverride }) {
  const s = scale, y = yOverride ?? heightAt(x, z);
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
  const c = { dir: new THREE.Vector3(), muzzle: new THREE.Vector3(), pivot, pivotPos, carriage, speed, scale: s, t: 0, baseYaw: yaw, yaw, elev, baseElev: elev, aimable: aim };
  c.setAim = (yw, el) => {
    c.yaw = yw; c.elev = el;
    c.dir.set(Math.sin(yw) * Math.cos(el), Math.sin(el), Math.cos(yw) * Math.cos(el));
    pivot.quaternion.setFromUnitVectors(UP, c.dir);
    c.muzzle.copy(pivotPos).addScaledVector(c.dir, 3.6 * s);
    carriage.rotation.y = yw;
  };
  c.setAim(yaw, elev);
  if (!aim) staticCollider(RAPIER.ColliderDesc.cylinder(1.6 * s, 0.6 * s).setTranslation(...pivotPos.clone().addScaledVector(c.dir, 1.4 * s).toArray()).setRotation(rq(pivot.quaternion)));
  const zone = new THREE.Vector3(x, y, z).addScaledVector(hdir, -3.6 * s);
  zone.y = yOverride ?? heightAt(zone.x, zone.z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.4, 40), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(zone.x, zone.y + 0.12, zone.z);
  scene.add(ring);
  let labelSprite = null;
  if (label) { labelSprite = textSprite(label, { size: 44, bg: 'rgba(214,40,40,0.85)' }, 0.55); labelSprite.position.set(zone.x, zone.y + 2.2, zone.z); scene.add(labelSprite); }
  return Object.assign(c, { zone, ring, labelSprite });
}

// ───────────── 줍는 물건 모양 ─────────────
export function gamepadMesh() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 0.9, roughness: 0.2, emissive: 0x6b4a00, emissiveIntensity: 0.5 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.5, 0.32, 3, 0.15), gold);
  g.add(body);
  for (const s of [-1, 1]) { const grip = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), gold); grip.position.set(0.48 * s, -0.22, 0); grip.scale.set(0.9, 1.2, 0.8); g.add(grip); }
  const dpad = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.28, 0.09, 0.06), new THREE.BoxGeometry(0.09, 0.28, 0.06)]), mat(0x5c3d00));
  dpad.position.set(-0.32, 0.03, 0.17); g.add(dpad);
  [[0.3, 0.1, 0xff6b6b], [0.42, 0, 0x51cf66], [0.3, -0.1, 0x339af0], [0.18, 0, 0xfcc419]].forEach(([bx, by, c]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(c, { roughness: 0.3 })); b.position.set(bx, by + 0.03, 0.17); g.add(b); });
  g.add(glowSprite(0xffe678, 3.2));
  shadowed(g, true, false);
  return g;
}
function glowSprite(color, size) {
  const glowTex = canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(size);
  return glow;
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
// 벌룬건: 풍선을 쏘아 물건을 둥실 띄우는 장난감 총
export function balloonGunMesh() {
  const g = new THREE.Group();
  const pink = mat(0xf783ac, { roughness: 0.35 }), teal = mat(0x20c997, { roughness: 0.35 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.24, 0.6, 3, 0.07), pink); body.position.set(0, 0, 0.05);
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.3, 0.14, 2, 0.05), teal); grip.position.set(0, -0.2, -0.12); grip.rotation.x = 0.3;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.32, 14), teal); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, 0.48);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mat(0xffd43b, { roughness: 0.3 })); tank.position.set(0, 0.18, -0.05);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mat(0xff6b6b, { roughness: 0.2 })); b.scale.y = 1.2; b.position.set(0, 0.1, 0.78);
  g.add(body, grip, barrel, tank, b);
  shadowed(g);
  return g;
}
const beanTex = canvasTex(256, 128, (c, w, h) => {
  c.fillStyle = '#c8742c'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffe8b0'; c.fillRect(0, h * 0.18, w, h * 0.64);
  c.fillStyle = '#7a3b10'; c.font = `900 40px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('방귀콩', w / 2, h / 2 + 2);
  c.fillStyle = '#8f5a2a'; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(20 + i * 44, h * 0.84 + 8, 10, 6, 0.4, 0, 7); c.fill(); }
});
export function beanCanMesh() {
  const g = new THREE.Group();
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 20), [new THREE.MeshStandardMaterial({ map: beanTex, roughness: 0.4, metalness: 0.2 }), mat(0xced4da, { metalness: 0.8, roughness: 0.3 }), mat(0xced4da, { metalness: 0.8, roughness: 0.3 })]);
  g.add(can, glowSprite(0xc8e66b, 2.0));
  shadowed(g, true, false);
  return g;
}

// ───────────── 상점 ─────────────
function shop(town, x, z, w, d, h, color, name, roofDeco) {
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
  const signTex = canvasTex(512, 110, (c, W, H) => { c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 24); c.fill(); c.strokeStyle = '#343a40'; c.lineWidth = 6; c.stroke(); c.fillStyle = '#343a40'; let s = 64; c.font = `900 ${s}px ${FONT}`; while (c.measureText(name).width > W - 40) { s -= 4; c.font = `900 ${s}px ${FONT}`; } c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, W / 2, H / 2 + 3); });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, w * 0.86 * 110 / 512), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }));
  sign.position.set(x, h * 0.83, z + d / 2 + 0.03); scene.add(sign);
  if (roofDeco) roofDeco(x, h + 0.4, z);
  rect(town, x, z, w, d, color);
}

function house(town, x, z, yaw, wall, roof) {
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
  rect(town, x, z, yaw % Math.PI ? D : W, yaw % Math.PI ? W : D, '#' + new THREE.Color(roof).getHexString());
}

// 간이 화장실 (들어가면 옷이 바뀌어 나와요)
function portaloo(town, x, z, yaw) {
  const g = new THREE.Group();
  const blue = mat(0x1c7ed6, { roughness: 0.5 }), light = mat(0x74c0fc, { roughness: 0.5 });
  const box = new THREE.Mesh(new RoundedBoxGeometry(1.7, 2.5, 1.7, 3, 0.08), blue); box.position.y = 1.33;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.25, 4, 1), light); roof.position.y = 2.68; roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 1);
  const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8), mat(0xadb5bd)); vent.position.set(0.5, 3.0, -0.4);
  const doorTex = canvasTex(128, 256, (c, w, h) => { c.fillStyle = '#4dabf7'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1864ab'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#ffe066'; c.beginPath(); c.arc(64, 54, 18, 0, 7); c.fill(); c.fillStyle = '#4dabf7'; c.beginPath(); c.arc(72, 48, 16, 0, 7); c.fill(); c.fillStyle = '#e03131'; c.fillRect(88, 120, 20, 30); c.fillStyle = '#fff'; c.font = `900 22px ${FONT}`; c.textAlign = 'center'; c.fillText('옷 뽑기', 64, 210); });
  const hinge = new THREE.Group(); hinge.position.set(-0.65, 0.12, 0.86);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.1, 0.06), [blue, blue, blue, blue, new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.6 }), blue]);
  door.position.set(0.65, 1.05, 0); hinge.add(door);
  g.add(box, roof, vent, hinge);
  g.position.set(x, 0.08, z); g.rotation.y = yaw; shadowed(g); scene.add(g);
  _q.setFromAxisAngle(UP, yaw);
  staticCollider(RAPIER.ColliderDesc.cuboid(0.85, 1.3, 0.85).setTranslation(x, 1.38, z).setRotation(rq(_q)));
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const label = textSprite('🚽 옷 뽑기', { size: 36, bg: 'rgba(28,126,214,0.88)' }, 0.42); label.position.set(x, 3.6, z); scene.add(label);
  town.loos.push({ x, z, yaw, group: g, hinge, fwd, front: new THREE.Vector3(x, 0, z).addScaledVector(fwd, 1.7), busy: false });
  rect(town, x, z, 1.7, 1.7, '#1c7ed6');
}

// 바닥 높이(y0)에서 시작하는 경사로 (yaw 방향으로 올라감) + 양쪽 난간
function stairRamp(x, y0, z, len, hgt, wid, yaw, material, railMat) {
  const ang = Math.atan2(hgt, len), L = Math.hypot(len, hgt);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -ang));
  const cy = y0 + hgt / 2 - 0.2 * Math.cos(ang);
  const m = new THREE.Mesh(new THREE.BoxGeometry(wid, 0.4, L), material);
  m.quaternion.copy(q); m.position.set(x, cy, z); shadowed(m); scene.add(m);
  staticCollider(RAPIER.ColliderDesc.cuboid(wid / 2, 0.2, L / 2).setTranslation(x, cy, z).setRotation(rq(q)).setFriction(0.9));
  for (const sd of [-1, 1]) {
    const off = new THREE.Vector3(sd * (wid / 2 - 0.05), 0.75, 0).applyQuaternion(q);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, L), railMat); r.quaternion.copy(q); r.position.set(x + off.x, cy + off.y, z + off.z); scene.add(r);
    staticCollider(RAPIER.ColliderDesc.cuboid(0.05, 0.5, L / 2).setTranslation(x + off.x, cy + off.y - 0.25, z + off.z).setRotation(rq(q)));
    for (let i = 0; i <= 6; i++) {
      const t = (i / 6 - 0.5) * L * 0.96;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.75, 0.07), railMat);
      const pp = new THREE.Vector3(sd * (wid / 2 - 0.05), 0.2, t).applyQuaternion(q);
      post.position.set(x + pp.x, cy + pp.y + 0.37, z + pp.z); scene.add(post);
    }
  }
}
// 쇠 난간 (직선)
function railing(x0, z0, x1, z1, y, railMat, h = 1.05) {
  const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  _q.setFromAxisAngle(UP, yaw);
  for (const hh of [h, h * 0.5]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, L), railMat); r.position.set(cx, y + hh, cz); r.quaternion.copy(_q); scene.add(r); }
  const n = Math.max(2, Math.round(L / 1.1));
  for (let i = 0; i <= n; i++) { const t = i / n; const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.07), railMat); post.position.set(x0 + (x1 - x0) * t, y + h / 2, z0 + (z1 - z0) * t); scene.add(post); }
  staticCollider(RAPIER.ColliderDesc.cuboid(0.06, h / 2, L / 2).setTranslation(cx, y + h / 2, cz).setRotation(rq(_q)));
}
// 대포 기본 조준: 목표 지점에 떨어지도록 각도 찾기 (실제 물리와 같은 중력·감쇠)
function aimCannonAt(c, tx, ty, tz, lo, hi) {
  const yaw = Math.atan2(tx - c.pivotPos.x, tz - c.pivotPos.z), want = Math.hypot(tx - c.pivotPos.x, tz - c.pivotPos.z);
  let best = c.elev, bestErr = 1e9;
  for (let el = lo; el <= hi; el += 0.004) {
    c.setAim(yaw, el);
    let px = c.muzzle.x, py = c.muzzle.y, pz = c.muzzle.z, vx = c.dir.x * c.speed, vy = c.dir.y * c.speed, vz = c.dir.z * c.speed;
    const h = 1 / 30, k = 1 / (1 + 0.05 * h);
    for (let i = 0; i < 300; i++) {
      px += vx * h; py += vy * h; pz += vz * h;
      vy -= 22 * h; vx *= k; vy *= k; vz *= k;
      if (vy < 0 && py <= ty) break;
    }
    const err = Math.abs(Math.hypot(px - c.pivotPos.x, pz - c.pivotPos.z) - want);
    if (err < bestErr) { bestErr = err; best = el; }
  }
  c.setAim(yaw, best);
  c.baseYaw = yaw; c.baseElev = best;
}

// ───────────── 발사대 빌딩: 옥상에서 시작! 난간 너머로 겜마트 주차장이 쫙 ─────────────
function buildLaunchTower(town) {
  const { x0, x1, z0, z1, y: H } = ROOF;
  const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const wall = '#4c6ef5';
  const side = windowTex(wall, 3, 3);
  const front = new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = wall; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(40, 26, w - 80, 96, 22); c.fill();
    c.strokeStyle = '#3a1d00'; c.lineWidth = 6; c.stroke();
    c.fillStyle = '#e8590c'; c.font = `900 64px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('겜브링 발사대', w / 2, 76);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x = 60 + i * 140, y = 160 + j * 120;
      c.fillStyle = '#fff'; c.fillRect(x, y, 112, 90);
      const g = c.createLinearGradient(x, y, x + 112, y + 90); g.addColorStop(0, '#d8f1ff'); g.addColorStop(1, '#7cc4ee'); c.fillStyle = g; c.fillRect(x + 8, y + 8, 96, 74);
    }
    c.fillStyle = '#7a4b26'; c.fillRect(w / 2 - 50, h - 112, 100, 112);
    c.fillStyle = '#ffd43b'; c.beginPath(); c.arc(w / 2 + 30, h - 56, 7, 0, 7); c.fill();
  }) });
  const roofMat = new THREE.MeshStandardMaterial({ map: noiseTex('#aab1b9', ['#9aa1a9', '#bcc2c8', '#959ca4'], [3, 3], 4000), roughness: 0.95 });
  const grey = mat(0x868e96);
  staticBox(cx, H / 2, cz, W, H, D, [side, side, roofMat, grey, side, front]);
  // 옥상 테두리: 낮은 벽 (서쪽 계단 쪽은 뚫려 있음) + 앞쪽 쇠 난간
  const trim = mat(0xf1f3f5, { roughness: 0.6 }), iron = mat(0x212529, { roughness: 0.5, metalness: 0.4 });
  const par = (x, z, w, d) => staticBox(x, H + 0.3, z, w, 0.6, d, trim);
  par(cx, z0 + 0.15, W, 0.3);
  par(x1 - 0.15, cz, 0.3, D);
  par(x0 + 0.15, (z0 + 4.2) / 2, 0.3, 4.2 - z0);
  railing(x0 + 0.2, z1 - 0.12, -1.7, z1 - 0.12, H, iron);
  railing(1.7, z1 - 0.12, x1 - 0.2, z1 - 0.12, H, iron);
  // 출발 표시 + 화살표
  const startDecal = new THREE.Mesh(new THREE.CircleGeometry(1.3, 36), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#ff7a2f'; c.beginPath(); c.arc(w / 2, h / 2, w / 2 - 4, 0, 7); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 12; c.stroke();
    c.fillStyle = '#fff'; c.font = `900 70px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('출발', w / 2, h / 2 + 4);
  }), transparent: true }));
  startDecal.rotation.set(-Math.PI / 2, 0, Math.PI); startDecal.position.set(0, H + 0.015, -1.2); scene.add(startDecal);
  for (let i = 0; i < 2; i++) {
    const ar = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 3), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
    ar.rotation.set(Math.PI / 2, 0, 0); ar.scale.set(1, 1, 0.04); ar.position.set(0, H + 0.02, 0.15 + i * 0.75); scene.add(ar);
  }
  // 옥상 소품: 물탱크·실외기·깃대
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 20), mat(0xdee2e6, { metalness: 0.3, roughness: 0.4 }));
  tank.position.set(4.6, H + 0.9, -3.3); shadowed(tank); scene.add(tank);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.9, 1.0).setTranslation(4.6, H + 0.9, -3.3));
  staticBox(-4.7, H + 0.55, -3.4, 1.8, 1.1, 1.2, mat(0xced4da, { roughness: 0.5 }));
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 18), mat(0x495057)); fan.position.set(-4.7, H + 1.12, -3.4); scene.add(fan);
  // 깃대: 앞 오른쪽 + 뒤 왼쪽 (앞 왼쪽은 계단에서 올라오는 길이라 비워 둬요)
  for (const [fx, fz] of [[x1 - 0.7, z1 - 0.9], [x0 + 0.6, z0 + 0.7]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 6, 10), mat(0xf8f9fa)); pole.position.set(fx, H + 3, fz); pole.castShadow = true; scene.add(pole);
    staticCollider(RAPIER.ColliderDesc.cylinder(3, 0.12).setTranslation(fx, H + 3, fz));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: canvasTex(160, 100, (c, w, h) => { c.fillStyle = '#ff7a2f'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `900 34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('겜브링', w / 2, h / 2 + 2); }) }));
    flag.position.set(fx + (fx < 0 ? 0.85 : -0.85), H + 5.4, fz); scene.add(flag);
  }
  // 대포 (옥상 앞 끝)
  const c = makeCannon(town, { x: 0, z: 5.0, yaw: 0, elev: 0.7, speed: 26, label: '대포 타기 ▶', aim: true, color: 0xd6336c, y: H });
  c.minElev = -0.42; c.maxElev = 1.15;
  aimCannonAt(c, LOT.cols[3], 1.5, LOT.rows[2], 0.45, 1.1);
  town.cannons.push(c); town.spawnCannon = c;
  // 계단: 북쪽 벽 따라 → 층계참 → 서쪽 벽 따라 옥상까지
  const stepTex = canvasTex(64, 64, (c2, w, h) => { c2.fillStyle = '#ced4da'; c2.fillRect(0, 0, w, h); c2.fillStyle = '#adb5bd'; c2.fillRect(0, h - 14, w, 14); c2.fillStyle = '#f1f3f5'; c2.fillRect(0, 0, w, 6); }, { repeat: [1, 26] });
  const stepMat = new THREE.MeshStandardMaterial({ map: stepTex, roughness: 0.8 });
  stairRamp(0, 0, -8.9, 12, 5, 3, -Math.PI / 2, stepMat, iron);
  staticBox(-7.7, 2.5, -8.9, 3.4, 5, 3, grey);
  stairRamp(-8.0, 5, -1.4, 12, 5, 2.8, 0, stepMat, iron);
  staticBox(-7.95, 5, 5.8, 2.9, 10, 2.4, grey);
  railing(-9.4, 4.6, -9.4, 7.0, H, iron);
  railing(-9.4, 7.0, -6.5, 7.0, H, iron);
  // 옥상 가는 슈퍼 트램펄린 (동쪽)
  trampoline(town, 9.6, 0.08, 1.0, 1.7, 0xfab005, 25);
  signBoard('슈퍼 트램펄린 → 옥상!', 12.2, 0.08, -3.2, -0.6, '#f08c00', 3.2);
  signBoard('계단 ↑ 옥상 발사대', 7.6, 0.08, -11.2, 0.2, '#4c6ef5', 3.2);
  rect(town, cx, cz, W, D, wall);
  rect(town, 0, -8.9, 12, 3, '#ced4da');
  rect(town, -8, 0, 3, 14, '#ced4da');
}

// ───────────── 구역: 출발 광장 (발사대 빌딩!) ─────────────
function buildPlaza(town) {
  const tileTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#efe3c8'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d8c9a8'; c.lineWidth = 4;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) c.strokeRect(i * 64 + (j % 2) * 32, j * 64, 64, 64);
  }, { repeat: [15, 5] });
  floor(0, 0, 60, 20, new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.85 }));
  buildLaunchTower(town);

  // 분수 + 황금 겜브링 동상
  const stone = mat(0xe9e4da, { roughness: 0.7 });
  const basin = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(5.6, 0.08), new THREE.Vector2(6.3, 0.08), new THREE.Vector2(6.4, 0.85), new THREE.Vector2(6.1, 0.95), new THREE.Vector2(5.6, 0.85), new THREE.Vector2(5.6, 0.08)], 48), stone);
  basin.position.x = FX; shadowed(basin); scene.add(basin);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    _q.setFromAxisAngle(UP, -a);
    staticCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.45, 1.0).setTranslation(FX + Math.cos(a) * 5.95, 0.5, Math.sin(a) * 5.95).setRotation(rq(_q)));
  }
  const water = new THREE.Mesh(new THREE.CircleGeometry(5.65, 48), waterMaterial(2));
  water.rotation.x = -Math.PI / 2; water.position.set(FX, 0.55, 0); scene.add(water);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 2.4, 24), stone);
  ped.position.set(FX, 1.2, 0); shadowed(ped); scene.add(ped);
  staticCollider(RAPIER.ColliderDesc.cylinder(1.2, 1.3).setTranslation(FX, 1.2, 0));
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshStandardMaterial({ map: canvasTex(320, 100, (cc, w, h) => { cc.fillStyle = '#b8860b'; cc.fillRect(0, 0, w, h); cc.fillStyle = '#fff3c4'; cc.font = `900 46px ${FONT}`; cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.fillText('겜브링 동상', w / 2, h / 2 + 2); }), metalness: 0.6, roughness: 0.3 }));
  plaque.position.set(FX + 1.38, 1.5, 0); plaque.rotation.y = Math.PI / 2; scene.add(plaque);
  const statue = new Character({ gold: true, hat: 'cap', hood: true });
  statue.animate(0.016, { vel: { x: 0, y: 0, z: 0 }, grounded: true, mode: 'statue' });
  statue.root.scale.set(1.25, 1.25, 1.25);
  statue.root.position.set(FX, 2.4 + 0.9 * 1.25, 0);
  statue.root.rotation.y = Math.PI / 2;
  town.statue = statue;
  staticCollider(RAPIER.ColliderDesc.capsule(0.6, 0.5).setTranslation(FX, 3.6, 0));
  const DROPS = 160, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 5), new THREE.MeshStandardMaterial({ color: 0xd5f3ff, roughness: 0.1, transparent: true, opacity: 0.85 }), DROPS);
  drops.frustumCulled = false; scene.add(drops);
  town.fountain = { drops, n: DROPS };
  bench(FX - 6.6, 7.6, Math.PI * 0.85); bench(FX + 6.6, 7.6, -Math.PI * 0.85); bench(FX - 6.6, -7.6, Math.PI * 0.15); bench(FX + 6.6, -7.6, -Math.PI * 0.15);
  flowerBed(-29, -8.5); flowerBed(-29, 8.5); flowerBed(29, -8.5);
  // 깃발줄 (동상 꼭대기 → 네 모서리)
  const flagGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.22, 0, 0), new THREE.Vector3(0.22, 0, 0), new THREE.Vector3(0, -0.45, 0)]);
  flagGeo.computeVertexNormals();
  const flagCols = [0xff6b6b, 0xffd43b, 0x4dabf7, 0x69db7c, 0xff922b];
  let fi = 0;
  for (const [cx, cz] of [[FX - 9, -8.6], [FX + 9, -8.6], [FX - 9, 8.6], [FX + 9, 8.6]]) {
    const a = new THREE.Vector3(FX, 6.2, 0), b = new THREE.Vector3(cx, 3.6, cz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 8), mat(0xffffff)); pole.position.set(cx, 1.8, cz); pole.castShadow = true; scene.add(pole);
    staticCollider(RAPIER.ColliderDesc.cylinder(1.8, 0.1).setTranslation(cx, 1.8, cz));
    for (let i = 1; i < 16; i++) {
      const t = i / 16, p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * 1.2;
      const f = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: flagCols[fi++ % flagCols.length], side: THREE.DoubleSide, roughness: 0.8 }));
      f.position.copy(p); f.lookAt(p.x + (b.z - a.z), p.y, p.z - (b.x - a.x)); scene.add(f);
    }
  }
  const topPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), mat(0xffffff)); topPole.position.set(FX, 5.8, 0); scene.add(topPole);
  // 카트 + 트램펄린
  town.kartSpawns.push({ x: 15, z: -6, yaw: 0, color: 0xe03131, num: '1' }, { x: 20, z: -6, yaw: 0, color: 0x1c7ed6, num: '2' });
  signBoard('카트 · E로 타기 (주차장 차로 돌진!)', 25.5, 0.08, -8.6, -0.5, '#c92a2a', 3.8);
  trampoline(town, 26, 0.08, 6.5, 2.0, 0x40c057);
  portaloo(town, -12.8, 7.6, Math.PI);
  rect(town, FX, 0, 12, 12, '#7cc4ee', true);
}

// ───────────── 구역: 겜마트 주차장 (차 24대) ─────────────
function buildParkingLot(town) {
  const W = 60, D = 34, CX = 0, CZ = 39, px = 16;
  const X = (x) => (x - (CX - W / 2)) * px, Z = (z) => (z - (CZ - D / 2)) * px;
  const tex = canvasTex(W * px, D * px, (c, w, h) => {
    c.fillStyle = '#50545b'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 65 + Math.random() * 40 | 0; c.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    c.strokeStyle = '#f1f3f5'; c.lineWidth = 3;
    for (const rz of LOT.rows) for (let k = 0; k <= 12; k++) { const x = -19.2 + k * 3.2; c.beginPath(); c.moveTo(X(x), Z(rz - 2.6)); c.lineTo(X(x), Z(rz + 2.6)); c.stroke(); }
    for (const z of [29.2, 45.8]) { c.beginPath(); c.moveTo(X(-19.2), Z(z)); c.lineTo(X(19.2), Z(z)); c.stroke(); }
    const arrow = (x, z, dir) => { c.save(); c.translate(X(x), Z(z)); c.scale(dir, 1); c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.moveTo(-30, -6); c.lineTo(10, -6); c.lineTo(10, -16); c.lineTo(32, 0); c.lineTo(10, 16); c.lineTo(10, 6); c.lineTo(-30, 6); c.closePath(); c.fill(); c.restore(); };
    arrow(-8, 37.5, 1); arrow(8, 37.5, -1); arrow(-8, 53, -1); arrow(8, 23, 1);
    c.save(); c.translate(X(-25.5), Z(38)); c.rotate(Math.PI); c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = `900 ${7 * px}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 0, 0); c.restore();
    c.save(); c.translate(X(0), Z(53.4)); c.rotate(Math.PI); c.fillStyle = 'rgba(255,212,59,0.9)'; c.font = `900 ${2.2 * px}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('겜마트 주차장', 0, 0); c.restore();
  });
  floor(CX, CZ, W, D, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
  LOT.rows.forEach((rz, ri) => LOT.cols.forEach((x) => town.lotSpots.push({ x, z: rz, yaw: ri % 2 === 0 ? Math.PI : 0 })));
  // 겜마트 건물
  const front = canvasTex(1024, 256, (c, w, h) => {
    c.fillStyle = '#fff4e6'; c.fillRect(0, 0, w, h);
    const gr = c.createLinearGradient(0, h * 0.35, 0, h); gr.addColorStop(0, '#d0ebff'); gr.addColorStop(1, '#74c0fc');
    c.fillStyle = gr; c.fillRect(30, h * 0.38, w - 60, h * 0.6);
    c.strokeStyle = '#e8590c'; c.lineWidth = 6; for (let i = 0; i <= 12; i++) { c.beginPath(); c.moveTo(30 + i * (w - 60) / 12, h * 0.38); c.lineTo(30 + i * (w - 60) / 12, h); c.stroke(); }
    c.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 6; i++) c.fillRect(60 + i * 160, h * 0.42, 30, h * 0.5);
    c.fillStyle = '#ff922b'; c.fillRect(0, 0, w, h * 0.3);
  });
  const side = windowTex('#fff4e6', 2, 1);
  staticBox(0, 4.5, 61, 48, 9, 9, [side, side, mat(0xadb5bd), mat(0xadb5bd), side, new THREE.MeshStandardMaterial({ map: front, roughness: 0.7 })]);
  for (const [x, z, w, d] of [[0, 56.6, 48.6, 0.3], [0, 65.4, 48.6, 0.3], [-24.2, 61, 0.3, 9], [24.2, 61, 0.3, 9]]) staticBox(x, 9.45, z, w, 0.9, d, mat(0xff922b));
  const bigSign = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.2), labelMat('겜마트', '#e8590c', '#fff9db', 640, 128, 96));
  bigSign.position.set(0, 7.6, 56.45); bigSign.rotation.y = Math.PI; scene.add(bigSign);
  for (const [x, z] of [[-14, 61], [-4, 62.5], [12, 60]]) staticBox(x, 9.7, z, 3, 1.2, 2.2, mat(0xced4da, { metalness: 0.5, roughness: 0.4 }));
  town.gamepadSpots.push(new THREE.Vector3(6, 10.8, 60.5));
  trampoline(town, 27.6, 0.08, 61, 2.0, 0xff922b);
  // 카트 보관대 + 리셋 발판
  const cartRail = mat(0xadb5bd, { metalness: 0.7, roughness: 0.3 });
  for (const z of [53.4, 54.6]) staticBox(-25, 0.55, z, 6, 0.1, 0.1, cartRail);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.12, 28), new THREE.MeshStandardMaterial({ color: 0x51cf66, emissive: 0x1f6f2f, emissiveIntensity: 0.6 }));
  pad.position.set(27, 0.14, 24); scene.add(pad);
  const padLabel = textSprite(['🚗 밟으면 새 차 입고!', '(주차장 리셋)'], { size: 38, bg: 'rgba(43,138,62,0.88)' }, 0.75); padLabel.position.set(27, 2.0, 24); scene.add(padLabel);
  town.lotReset = new THREE.Vector3(27, 0, 24);
  for (const [x, z] of [[-19, 37.2], [-6, 36.6], [6.5, 38.2], [18.5, 36.8], [-26.5, 25], [25, 52.5]]) town.trolleySpots.push([x, z]);
  signBoard('겜마트 주차장 · 차 24대 연쇄 폭파!', -27, 0.08, 21.2, 0.35, '#e8590c', 3.9);
  rect(town, 0, 38, 46, 32, '#868e96');
  rect(town, 0, 61, 48, 9, '#ff922b');
}

// ───────────── 구역: 상점가 ─────────────
function buildHighStreet(town) {
  const pave = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#e7e1d6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#cfc6b6'; c.lineWidth = 3; for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) c.strokeRect(i * 64 + (j % 2) * 32, j * 32, 64, 32); }, { repeat: [14, 6] });
  floor(0, -34, 60, 24, new THREE.MeshStandardMaterial({ map: pave, roughness: 0.9 }));
  const H = [7, 6.5, 6.8, 7.5, 6.5, 6.8, 6.5, 8, 6.5];
  const list = [
    ['#74c0fc', '장난감 가게', (x, y, z) => { const cols = [0xff6b6b, 0xffd43b, 0x4dabf7, 0x69db7c, 0xda77f2]; for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), mat(cols[i], { roughness: 0.25 })); b.scale.y = 1.2; b.position.set(x + (i - 2) * 0.9, y + 2.4 + (i % 2) * 0.7, z + 1); b.castShadow = true; scene.add(b); } }],
    ['#d9a066', '방귀콩 가게', (x, y, z) => { const can = beanCanMesh(); can.children[1].visible = false; can.scale.setScalar(3.2); can.position.set(x, y + 1.0, z + 1); scene.add(can); }],
    ['#ffc9de', '빵집', (x, y, z) => { const donut = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.65, 16, 32), mat(0xd9a066, { roughness: 0.6 })); const icing = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.66, 16, 32), mat(0xff8cc6, { roughness: 0.35 })); icing.scale.set(1.01, 1.01, 0.6); icing.position.z = 0.25; const g = new THREE.Group(); g.add(donut, icing); g.position.set(x, y + 2.1, z + 1); g.rotation.x = -0.2; shadowed(g); scene.add(g); }],
    ['#ff922b', '겜브링 굿즈샵', (x, y, z) => { const gp = gamepadMesh(); gp.children.at(-1).visible = false; gp.scale.setScalar(2.2); gp.position.set(x, y + 1.6, z + 1); gp.rotation.x = -0.3; scene.add(gp); }],
    ['#c8a27a', '겜브카페', (x, y, z) => { const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.8, 1.8, 20), mat(0xffffff, { roughness: 0.4 })); cup.position.set(x, y + 1.0, z + 1); const coffee = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20), mat(0x6b3e1f)); coffee.rotation.x = -Math.PI / 2; coffee.position.set(x, y + 1.85, z + 1); const handle = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.12, 8, 16), mat(0xffffff)); handle.position.set(x + 1.1, y + 1.0, z + 1); for (const m of [cup, coffee, handle]) { m.castShadow = true; scene.add(m); } }],
    ['#b2f2bb', '아이스크림', (x, y, z) => { const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 18), mat(0xe8b06a, { roughness: 0.8 })); cone.rotation.x = Math.PI; cone.position.set(x, y + 1.3, z + 1); const s1 = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 16), mat(0xffc9de, { roughness: 0.5 })); s1.position.set(x, y + 2.9, z + 1); const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 16), mat(0xfff3bf, { roughness: 0.5 })); s2.position.set(x, y + 3.9, z + 1); for (const m of [cone, s1, s2]) { m.castShadow = true; scene.add(m); } }],
    ['#ffd8a8', '꽃집', (x, y, z) => { const c = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), mat(0xffd43b)); c.position.set(x, y + 1.8, z + 1); scene.add(c); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const p = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), mat(0xff6b9a, { roughness: 0.5 })); p.position.set(x + Math.cos(a) * 0.95, y + 1.8 + Math.sin(a) * 0.95, z + 1); p.scale.z = 0.4; p.castShadow = true; scene.add(p); } }],
    ['#e9ecef', '은행', (x, y, z) => { const coin = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.25, 28), new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 0.9, roughness: 0.25 })); coin.rotation.x = Math.PI / 2; coin.position.set(x, y + 1.5, z + 1); coin.castShadow = true; scene.add(coin); town.spinners.push(coin); }],
    ['#63e6be', '편의점', (x, y, z) => { const s = textSprite('24시', { size: 80, bg: 'rgba(12,166,120,0.95)', radius: 20 }, 1.4); s.position.set(x, y + 1.2, z + 1); scene.add(s); }],
  ];
  list.forEach(([color, name, deco], i) => shop(town, -28 + i * 7, -30, 6.6, 8, H[i], color, name, deco));
  // 벌룬건 받침대 (장난감 가게 앞)
  const bx = -28, bz = -22.6;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.9, 20), new THREE.MeshStandardMaterial({ color: 0xf783ac, emissive: 0x6b1a3a, emissiveIntensity: 0.5 }));
  ped.position.set(bx, 0.53, bz); shadowed(ped); scene.add(ped);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.45, 0.65).setTranslation(bx, 0.53, bz));
  const gun = balloonGunMesh(); gun.scale.setScalar(2); gun.position.set(bx, 1.7, bz); scene.add(gun);
  const gl = textSprite('🎈 벌룬건 (만지면 장착!)', { size: 38, bg: 'rgba(214,51,108,0.88)' }, 0.45); gl.position.set(bx, 3.1, bz); scene.add(gl);
  town.balloonGun = { pos: new THREE.Vector3(bx, 1.7, bz), mesh: gun, label: gl, taken: false };
  // 거리 소품
  for (const x of [-24.5, -3.5, 17.5]) bench(x, -23.2, Math.PI);
  for (const x of [-17.5, 3.5, 24.5]) bin(x, -22.6);
  // 공중전화 (빨간 박스)
  staticBox(31, 1.3, -23, 1.2, 2.6, 1.2, [mat(0xc92a2a), mat(0xc92a2a), mat(0xa61e1e), mat(0xa61e1e), windowTex('#c92a2a', 1, 3), mat(0xc92a2a)]);
  // 버스 정류장
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.35, roughness: 0.1 });
  staticBox(10.5, 1.3, -24.6, 4, 2.4, 0.08, glass);
  staticBox(10.5, 2.6, -23.6, 4.4, 0.15, 2.2, mat(0x1c7ed6));
  bench(10.5, -24.2, 0);
  plate('겜브링 상점가 정류장', '#1c7ed6', 10.5, 3.1, -23.5, 3.6, 0);
  // 뒷골목: 쓰레기통, 하프파이프, 트램펄린(지붕 올라가기)
  for (const x of [-24, -6, 12, 26]) staticBox(x, 0.8, -38.2, 2.6, 1.5, 1.4, mat(0x2b8a3e, { roughness: 0.6 }));
  trampoline(town, -12, 0.08, -42, 2.0, 0x7950f2);
  trampoline(town, 6, 0.08, -42, 2.0, 0xf76707);
  ramp(20, -43, 5, 1.6, 5, -Math.PI / 2, 0xadb5bd);
  portaloo(town, 30.5, -42, -Math.PI / 2);
  // 바나나 (미끄덩!)
  for (const [x, z] of [[1.5, -23.5], [4.5, -21.6], [-1.5, -21.4], [6.2, -23.8], [-4, -23.6], [8.5, -21.8]]) town.bananaSpots.push([x, z]);
  signBoard('겜브링 상점가 · 바나나 조심!', -30.5, 0.08, -21, 0.35, '#e8590c', 3.6);
  rect(town, 0, -40, 60, 10, '#ced4da');
}

// ───────────── 구역: 경찰서 ─────────────
function buildPolice(town) {
  floor(-56, -26, 28, 8, new THREE.MeshStandardMaterial({ map: noiseTex('#b8bcc2', ['#a5a9af', '#c6cacf'], [6, 2]), roughness: 0.9 }));
  const wall = windowTex('#dbe4ff', 6, 2, { door: true }), side = windowTex('#dbe4ff', 3, 2);
  staticBox(-56, 3.75, -38, 26, 7.5, 12, [side, side, mat(0x364fc7), mat(0x364fc7), wall, side]);
  plate('경찰서', '#364fc7', -56, 6.3, -31.95, 6, 0);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), new THREE.MeshStandardMaterial({ color: 0x4dabf7, emissive: 0x1c7ed6, emissiveIntensity: 1.2 }));
  lamp.position.set(-56, 8.0, -33); scene.add(lamp); town.blinkers.push({ m: lamp, a: 0x1c7ed6, b: 0xe03131 });
  town.streetCarSpots.push({ x: -63, z: -26, yaw: Math.PI / 2, type: 'police' }, { x: -50, z: -26, yaw: -Math.PI / 2, type: 'police' });
  rect(town, -56, -38, 26, 12, '#364fc7');
}

// ───────────── 구역: 소방서 + 훈련탑 (제트팩) ─────────────
function buildFireStation(town) {
  floor(56, -26, 28, 8, new THREE.MeshStandardMaterial({ map: noiseTex('#b8bcc2', ['#a5a9af', '#c6cacf'], [6, 2]), roughness: 0.9 }));
  const front = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#c0392b'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 2; for (let y = 0; y < h; y += 12) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (let i = 0; i < 3; i++) { const x = 30 + i * 160; c.fillStyle = '#e9ecef'; c.fillRect(x, h * 0.38, 130, h * 0.62); c.strokeStyle = '#adb5bd'; c.lineWidth = 3; for (let k = 1; k < 6; k++) { c.beginPath(); c.moveTo(x, h * 0.38 + k * h * 0.1); c.lineTo(x + 130, h * 0.38 + k * h * 0.1); c.stroke(); } }
  });
  const side = windowTex('#c0392b', 3, 2, { brick: true });
  staticBox(52, 4, -38, 20, 8, 12, [side, side, mat(0x7a1f16), mat(0x7a1f16), new THREE.MeshStandardMaterial({ map: front, roughness: 0.8 }), side]);
  plate('소방서', '#e03131', 52, 6.9, -31.95, 6, 0);
  // 훈련탑
  const tw = windowTex('#e8590c', 2, 5, { brick: true });
  staticBox(67, 9, -38, 6, 18, 6, [tw, tw, mat(0x7a1f16), mat(0x7a1f16), tw, tw]);
  staticBox(67, 7, -33.5, 6, 0.4, 3, mat(0x868e96, { metalness: 0.5 }));
  for (const [x, z, w, d] of [[67, -32.05, 6, 0.1], [64.05, -33.5, 0.1, 3], [69.95, -33.5, 0.1, 3]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.8, d), mat(0xffd43b)); r.position.set(x, 7.6, z); scene.add(r); }
  trampoline(town, 67, 7.2, -33.6, 1.2, 0xffd43b);
  trampoline(town, 67, 0.08, -29.2, 2.0, 0xe03131);
  for (const [x, z, w, d] of [[67, -41, 6.4, 0.3], [67, -35, 6.4, 0.3], [63.85, -38, 0.3, 6.4], [70.15, -38, 0.3, 6.4]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), mat(0x7a1f16)); r.position.set(x, 18.3, z); scene.add(r); }
  town.gamepadSpots.push(new THREE.Vector3(67, 19.6, -38));
  // 제트팩
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.9, 20), new THREE.MeshStandardMaterial({ color: 0x339af0, emissive: 0x0b3d75, emissiveIntensity: 0.7 }));
  ped.position.set(58, 0.53, -25.5); shadowed(ped); scene.add(ped);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.45, 0.85).setTranslation(58, 0.53, -25.5));
  town.jetpack = { pos: new THREE.Vector3(58, 1.7, -25.5), taken: false };
  const jet = jetpackMesh(); jet.scale.setScalar(1.6); jet.position.copy(town.jetpack.pos); scene.add(jet);
  town.jetpack.mesh = jet;
  const jl = textSprite('🚀 제트팩 (만지면 장착!)', { size: 40, bg: 'rgba(25,113,194,0.85)' }, 0.45); jl.position.set(58, 3.3, -25.5); scene.add(jl);
  town.jetpack.label = jl;
  town.streetCarSpots.push({ x: 48, z: -25.5, yaw: Math.PI / 2, type: 'truck' });
  signBoard('소방서 · 훈련탑 꼭대기에 뭔가 있대요', 41.5, 0.08, -21, 0.3, '#e03131', 3.8);
  rect(town, 52, -38, 20, 12, '#c0392b');
  rect(town, 67, -38, 6, 6, '#e8590c');
}

// ───────────── 구역: 놀이공원 ─────────────
function buildFunfair(town) {
  const rubber = canvasTex(256, 256, (c, w, h) => { const cols = ['#ff8787', '#ffd43b', '#74c0fc', '#8ce99a']; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = cols[(i + j) % 4]; c.fillRect(i * 64, j * 64, 64, 64); } c.fillStyle = 'rgba(0,0,0,0.06)'; for (let i = 0; i < 800; i++) c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }, { repeat: [7, 5] });
  floor(-56, 0, 28, 20, new THREE.MeshStandardMaterial({ map: rubber, roughness: 0.95 }));
  // 관람차 (빙글빙글, 장식)
  const wx = -66, wy = 10, wz = -2, rr = 7.5;
  const wheel = new THREE.Group(); wheel.position.set(wx, wy, wz);
  const rimMat = mat(0xf8f9fa, { roughness: 0.4, metalness: 0.3 });
  for (const s of [-0.5, 0.5]) { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.15, 8, 64), rimMat); t.rotation.y = Math.PI / 2; t.position.x = s; wheel.add(t); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, rr * 2, 6), rimMat); sp.rotation.x = a; wheel.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.6, 16), mat(0xff6b6b)); hub.rotation.z = Math.PI / 2; wheel.add(hub);
  const gondolas = [];
  const gc = [0xff6b6b, 0xffd43b, 0x4dabf7, 0x69db7c, 0xda77f2, 0xff922b, 0x20c997, 0xf06595];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.4, 1.2, 1.4, 2, 0.2), mat(gc[i], { roughness: 0.4 })); cab.position.y = -0.9;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.5, 4), mat(0xffffff)); roof.position.y = -0.1; roof.rotation.y = Math.PI / 4;
    g.add(cab, roof); shadowed(g); scene.add(g);
    gondolas.push({ g, a: (i / 8) * Math.PI * 2 });
  }
  shadowed(wheel); scene.add(wheel);
  for (const s of [-1, 1]) for (const dz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 11.2, 8), mat(0x495057, { metalness: 0.5 }));
    leg.position.set(wx + s * 1.3, 5, wz + dz * 2.6); leg.rotation.x = dz * -0.25; leg.castShadow = true; scene.add(leg);
    staticCollider(RAPIER.ColliderDesc.cylinder(5.6, 0.25).setTranslation(wx + s * 1.3, 5, wz + dz * 2.6).setRotation(rq(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), dz * -0.25))));
  }
  town.ferris = { wheel, gondolas, c: new THREE.Vector3(wx, wy, wz), r: rr };
  // 트램펄린 탑 → 미끄럼틀 → 공 풀장
  const tx = -48, tz = -6;
  staticBox(tx, 6, tz, 2, 12, 2, mat(0xf76707));
  staticBox(tx, 6, tz, 7, 0.4, 7, mat(0x4dabf7));
  staticBox(tx, 12.2, tz, 4, 0.4, 4, mat(0xffd43b));
  trampoline(town, tx + 2.3, 6.2, tz, 1.1, 0xff6b6b);
  trampoline(town, tx + 5.5, 0.08, tz, 2.0, 0x4dabf7);
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(tx, 12.1 - t * 9.4, tz + 2.2 + t * 9.6)); }
  slide(town, pts, 0xe64980);
  // 공 풀장
  const cx = -48, cz = 7.5, size = 7, wh = 1.4, th = 0.4, wallMat = mat(0xffffff);
  staticBox(cx, wh / 2, cz - size / 2, size + th, wh, th, wallMat);
  staticBox(cx, wh / 2, cz + size / 2, size + th, wh, th, wallMat);
  staticBox(cx - size / 2, wh / 2, cz, th, wh, size, wallMat);
  staticBox(cx + size / 2, wh / 2, cz, th, wh, size, wallMat);
  const BR = 0.32, palette = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c], count = 150;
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
  town.zones.ballPit = { minX: cx - size / 2, maxX: cx + size / 2, minZ: cz - size / 2, maxZ: cz + size / 2 };
  trampoline(town, -57, 0.08, 6.5, 2.0, 0xff6b6b);
  trampoline(town, -62, 0.08, 8, 1.8, 0xffd43b);
  trampoline(town, -57.5, 0.08, -7, 1.8, 0x7950f2);
  signBoard('놀이공원 · 트램펄린 탑 → 미끄럼틀!', -41.5, 0.08, 10.8, 0.4, '#e64980', 3.8);
  rect(town, cx, cz, size, size, '#ffd43b');
  rect(town, tx, tz, 7, 7, '#4dabf7');
  rect(town, wx, wz, 3, 15, '#f1f3f5');
}

// ───────────── 구역: 공사장 (빨간 드럼통!) ─────────────
function buildConstruction(town) {
  floor(56, 0, 28, 20, new THREE.MeshStandardMaterial({ map: noiseTex('#c4a27a', ['#b08d63', '#d2b48c', '#a07d55'], [6, 4], 5000), roughness: 1 }));
  // 타워 크레인
  const yellow = mat(0xfab005, { roughness: 0.5, metalness: 0.3 });
  const latticeTex = canvasTex(64, 256, (c, w, h) => { c.fillStyle = '#fab005'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7a5200'; c.lineWidth = 5; c.strokeRect(2, 2, w - 4, h - 4); for (let y = 0; y < h; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 32); c.stroke(); c.beginPath(); c.moveTo(w, y); c.lineTo(0, y + 32); c.stroke(); } }, { repeat: [1, 8] });
  const lattice = new THREE.MeshStandardMaterial({ map: latticeTex, roughness: 0.5 });
  staticBox(66, 13, -6, 1.6, 26, 1.6, lattice);
  staticBox(56, 26.6, -6, 20, 1.0, 1.4, yellow);
  staticBox(70.5, 26.6, -6, 7, 1.0, 1.4, yellow);
  staticBox(72.5, 25.4, -6, 2.4, 2.2, 2.4, mat(0x868e96));
  staticBox(66, 28, -6, 2.2, 2.0, 2.2, windowTex('#fab005', 2, 1));
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 14, 6), mat(0x212529)); cable.position.set(50, 19, -6); scene.add(cable);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.12, 8, 16, Math.PI * 1.4), mat(0x495057, { metalness: 0.6 })); hook.position.set(50, 11.6, -6); scene.add(hook);
  town.gamepadSpots.push(new THREE.Vector3(47.5, 28.4, -6));
  // 비계 계단 (트램펄린으로 한 칸씩)
  const plank = mat(0xa47148, { roughness: 0.9 });
  [[46, 4, -9.5], [50, 8, -9.5], [54, 12, -9.5]].forEach(([x, y, z], i) => {
    staticBox(x, y, z, 4, 0.35, 4, plank);
    for (const sx of [-1.8, 1.8]) for (const sz of [-1.8, 1.8]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, y, 6), mat(0xadb5bd, { metalness: 0.6 })); p.position.set(x + sx, y / 2, z + sz); scene.add(p); }
    trampoline(town, x, y + 0.18, z, 1.2, i === 2 ? 0xffd43b : 0x2f80ed, i === 2 ? 30 : 20);
  });
  trampoline(town, 42.5, 0.08, -9.5, 1.6, 0x2f80ed);
  // 흙더미 (카트 점프)
  for (const [x, z, r] of [[60, 0, 5], [47, 2, 3.5]]) {
    const pile = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xa47148, { roughness: 1 }));
    pile.scale.y = 0.32; pile.position.set(x, 0, z); pile.receiveShadow = true; scene.add(pile);
    staticCollider(RAPIER.ColliderDesc.ball(r * 1.6).setTranslation(x, r * 0.32 - r * 1.6, z).setFriction(0.9));
  }
  ramp(45.5, 7, 6, 2.2, 4, Math.PI / 2, 0, stripeTex('#ffd43b', '#212529', 10));
  // 드럼통 자리
  for (const [x, z] of [[53, 6], [54.2, 6.6], [53.6, 7.8], [54.8, 7.6], [58, 8], [59.2, 8.4], [58.6, 9.4], [63, 3], [64, 4], [63.4, 5], [44.5, -2], [45.6, -2.4], [52, -3.5], [53.1, -3.8]]) town.barrelSpots.push([x, z]);
  for (const [x, z] of [[62, 8], [65, 8]]) town.pipeSpots.push([x, z]);
  for (let i = 0; i < 6; i++) town.coneSpots.push([42 + i * 1.6, 10.5]);
  // 줄무늬 바리케이드
  const barMat = new THREE.MeshStandardMaterial({ map: stripeTex('#e03131', '#ffffff', 8), roughness: 0.6 });
  for (const [x, z, yaw] of [[41.5, -4, Math.PI / 2], [70.5, 4, Math.PI / 2], [56, -10.6, 0]]) {
    const g = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3, 0.35, 0.12), barMat); bar.position.y = 0.9; g.add(bar);
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.5), mat(0xffffff)); l.position.set(1.3 * s, 0.5, 0); g.add(l); }
    g.position.set(x, 0.08, z); g.rotation.y = yaw; shadowed(g); scene.add(g);
  }
  portaloo(town, 42.6, 9.2, Math.PI / 2);
  signBoard('공사장 · 빨간 드럼통 쾅 조심!', 41.5, 0.08, -10.8, 0.4, '#fab005', 3.6);
  rect(town, 66, -6, 2, 2, '#fab005');
  rect(town, 56, -6, 20, 1.4, '#fab005');
}

// ───────────── 구역: 주택가 ─────────────
function buildResidential(town) {
  const H = [['#fff3bf', 0xe8590c], ['#d0ebff', 0x1971c2], ['#ffdeeb', 0x9c36b5], ['#d3f9d8', 0x2b8a3e], ['#fff4e6', 0xc92a2a], ['#e5dbff', 0x5f3dc4]];
  [28, 42, 56].forEach((z, i) => {
    house(town, -64, z, -Math.PI / 2, ...H[i * 2]);
    house(town, -48, z, Math.PI / 2, ...H[i * 2 + 1]);
  });
  const posts = [];
  for (let z = 22.5; z <= 63.5; z += 1.3) posts.push([-56, z]);
  for (const zz of [35, 49]) for (let x = -60; x <= -52; x += 1.3) posts.push([x, zz]);
  const fence = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.9, 0.12).translate(0, 0.45, 0), mat(0xffffff), posts.length);
  posts.forEach(([x, z], i) => { _m.makeTranslation(x, 0, z); fence.setMatrixAt(i, _m); });
  fence.castShadow = true; scene.add(fence);
  trampoline(town, -58.3, 0, 28.5, 1.6, 0x40c057);
  trampoline(town, -53.7, 0, 42, 1.6, 0xff6b6b);
  trampoline(town, -58.3, 0, 56, 1.6, 0x4dabf7);
  for (const [x, z] of [[-53.5, 24], [-58.5, 37], [-53.5, 52], [-58.5, 63]]) tree('round', x, z, 0.85);
  town.streetCarSpots.push({ x: -38.6, z: 30, yaw: 0 }, { x: -38.6, z: 52, yaw: Math.PI }, { x: -73.4, z: 40, yaw: 0 });
  portaloo(town, -41.6, 63.5, Math.PI / 2);
  signBoard('주택가', -41.5, 0.08, 21.2, 0.3, '#2b8a3e');
}

// ───────────── 구역: 경기장 (대왕 축구공) ─────────────
function buildStadium(town) {
  const px = 16, PW = 22, PD = 38;
  const pitch = canvasTex(PW * px, PD * px, (c, w, h) => {
    for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#4caf50' : '#43a047'; c.fillRect(0, (h / 12) * i, w, h / 12 + 1); }
    c.strokeStyle = '#ffffff'; c.lineWidth = 4;
    c.strokeRect(8, 8, w - 16, h - 16);
    c.beginPath(); c.moveTo(8, h / 2); c.lineTo(w - 8, h / 2); c.stroke();
    c.beginPath(); c.arc(w / 2, h / 2, 4.5 * px, 0, 7); c.stroke();
    c.strokeRect(w / 2 - 6 * px, 8, 12 * px, 5 * px); c.strokeRect(w / 2 - 6 * px, h - 8 - 5 * px, 12 * px, 5 * px);
  });
  const pm = new THREE.Mesh(new THREE.PlaneGeometry(PW, PD), new THREE.MeshStandardMaterial({ map: pitch, roughness: 0.95 }));
  pm.rotation.x = -Math.PI / 2; pm.position.set(56, 0.02, 43); pm.receiveShadow = true; scene.add(pm);
  // 골대
  const white = mat(0xffffff, { roughness: 0.4 });
  const netTex = canvasTex(128, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 2; for (let i = 0; i <= w; i += 12) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } }, { repeat: [3, 2] });
  const netMat = new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, roughness: 0.9, alphaTest: 0.1 });
  town.goals = [];
  for (const [gz, dir] of [[24.6, -1], [61.4, 1]]) {
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 3.2, 10), white); p.position.set(56 + s * 3.6, 1.6, gz); p.castShadow = true; scene.add(p); staticCollider(RAPIER.ColliderDesc.cylinder(1.6, 0.13).setTranslation(56 + s * 3.6, 1.6, gz)); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 7.4, 10), white); bar.rotation.z = Math.PI / 2; bar.position.set(56, 3.2, gz); bar.castShadow = true; scene.add(bar);
    staticCollider(RAPIER.ColliderDesc.cylinder(3.7, 0.13).setTranslation(56, 3.2, gz).setRotation(rq(_q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2))));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.2), netMat); back.position.set(56, 1.6, gz + dir * 2.2); scene.add(back);
    staticCollider(RAPIER.ColliderDesc.cuboid(3.6, 1.6, 0.05).setTranslation(56, 1.6, gz + dir * 2.25).setRestitution(0.1));
    for (const s of [-1, 1]) { const sideN = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.2), netMat); sideN.rotation.y = Math.PI / 2; sideN.position.set(56 + s * 3.6, 1.6, gz + dir * 1.1); scene.add(sideN); staticCollider(RAPIER.ColliderDesc.cuboid(0.05, 1.6, 1.1).setTranslation(56 + s * 3.6, 1.6, gz + dir * 1.1)); }
    const topN = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.2), netMat); topN.rotation.x = Math.PI / 2; topN.position.set(56, 3.2, gz + dir * 1.1); scene.add(topN);
    town.goals.push({ x0: 52.5, x1: 59.5, z0: Math.min(gz, gz + dir * 2.2), z1: Math.max(gz, gz + dir * 2.2), name: dir < 0 ? '북쪽' : '남쪽' });
  }
  // 관중석 + 관중
  const tiers = [0xe03131, 0xf8f9fa, 0x1c7ed6];
  const crowdSpots = [];
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = side < 0 ? 43.6 - i * 1.3 : 68.4 + i * 1.3, h = 0.6 + i * 0.9;
    staticBox(x, h / 2, 43, 1.3, h, 34, mat(tiers[i], { roughness: 0.6 }));
    for (let k = 0; k < 9; k++) if (R() < 0.7) crowdSpots.push([x, h, 28 + k * 3.6 + R() * 1.5]);
  }
  const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.4, 4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), crowdSpots.length);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8), mat(0xffd6ae, { roughness: 0.6 }), crowdSpots.length);
  const cc = new THREE.Color(), CROWD = [0xff6b6b, 0x4dabf7, 0xffd43b, 0x69db7c, 0xda77f2, 0xff922b, 0xffffff];
  crowdSpots.forEach(([x, h, z], i) => { _m.makeTranslation(x, h + 0.5, z); crowd.setMatrixAt(i, _m); crowd.setColorAt(i, cc.setHex(CROWD[i % CROWD.length])); _m.makeTranslation(x, h + 1.05, z); head.setMatrixAt(i, _m); });
  crowd.castShadow = true; head.castShadow = true; scene.add(crowd, head);
  town.crowd = { crowd, head, spots: crowdSpots, cheer: 0 };
  // 전광판
  const boardTex = canvasTex(512, 256, (c, w, h) => { c.fillStyle = '#111'; c.fillRect(0, 0, w, h); });
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, 6.4), [new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.8 }), mat(0x212529), mat(0x212529), mat(0x212529), mat(0x212529), mat(0x212529)]);
  board.position.set(70.6, 8.6, 22.6); board.rotation.y = Math.PI; shadowed(board); scene.add(board);
  staticCollider(RAPIER.ColliderDesc.cuboid(0.2, 1.7, 3.2).setTranslation(70.6, 8.6, 22.6));
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 7, 10), mat(0x495057)); pole.position.set(70.6, 3.5, 22.6); scene.add(pole);
  staticCollider(RAPIER.ColliderDesc.cylinder(3.5, 0.3).setTranslation(70.6, 3.5, 22.6));
  town.scoreboard = { tex: boardTex, score: [0, 0] };
  drawScore(town);
  town.gamepadSpots.push(new THREE.Vector3(70.6, 11.4, 22.6));
  trampoline(town, 66.6, 0.08, 22.6, 1.4, 0x1c7ed6);
  // 대왕 축구공
  const ballTex = canvasTex(256, 128, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#212529'; for (let i = 0; i < 10; i++) { const x = (i % 5) * 52 + (i < 5 ? 0 : 26), y = i < 5 ? 34 : 94; c.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; c.lineTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16); } c.fill(); } });
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(1.5, 32, 22), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45 }));
  ballMesh.castShadow = true; scene.add(ballMesh);
  const ballBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(56, 1.6, 43).setLinearDamping(0.25).setAngularDamping(0.3).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.ball(1.5).setDensity(0.12).setFriction(0.7).setRestitution(0.55).setCollisionGroups(GROUPS.props), ballBody);
  town.dynamics.push({ mesh: ballMesh, body: ballBody, floats: true, ball: true, kick: true, r: 1.5 });
  town.soccer = { body: ballBody, mesh: ballMesh, home: new THREE.Vector3(56, 1.6, 43), cd: 0, resetT: 0, kickCd: 0 };
  town.streetCarSpots.push({ x: 38.6, z: 34, yaw: 0, type: 'taxi' }, { x: 38.6, z: 56, yaw: Math.PI });
  signBoard('겜브링 경기장 · 대왕 축구공을 골대에!', 41.5, 0.08, 21.2, 0.35, '#2f9e44', 3.8);
  rect(town, 56, 43, 22, 38, '#43a047');
}
export function drawScore(town) {
  const sb = town.scoreboard, c = sb.tex.image.getContext('2d'), w = 512, h = 256;
  c.fillStyle = '#111'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffd43b'; c.font = `900 46px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('겜브링 FC', w / 2, 52);
  c.fillStyle = '#ff6b6b'; c.font = `900 110px ${FONT}`;
  c.fillText(`${sb.score[0]} : ${sb.score[1]}`, w / 2, 160);
  sb.tex.needsUpdate = true;
}

// ───────────── 구역: 카트 서킷 ─────────────
function buildCircuit(town) {
  const cx = 93, cz = 8;
  const outer = new THREE.Shape(); outer.absellipse(0, 0, 13, 43, 0, Math.PI * 2);
  const hole = new THREE.Path(); hole.absellipse(0, 0, 6, 36, 0, Math.PI * 2); outer.holes.push(hole);
  const dirt = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#c49a6c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(${120 + Math.random() * 60 | 0},${90 + Math.random() * 40 | 0},60,0.5)`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, { repeat: [0.2, 0.2] });
  const track = new THREE.Mesh(new THREE.ShapeGeometry(outer, 64), new THREE.MeshStandardMaterial({ map: dirt, roughness: 1 }));
  track.rotation.x = -Math.PI / 2; track.position.set(cx, 0.05, cz); track.receiveShadow = true; scene.add(track);
  const rx = cx - 9.5, L = 10, Hh = 4, ang = Math.atan2(Hh, L), len = Math.hypot(L, Hh);
  _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang);
  const rampM = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.5, len), new THREE.MeshStandardMaterial({ map: stripeTex('#ffd43b', '#212529', 12), roughness: 0.6 }));
  rampM.quaternion.copy(_q); rampM.position.set(rx, Hh / 2 - 0.25 * Math.cos(ang), cz); shadowed(rampM); scene.add(rampM);
  staticCollider(RAPIER.ColliderDesc.cuboid(3.2, 0.25, len / 2).setTranslation(rx, Hh / 2 - 0.25 * Math.cos(ang), cz).setRotation(rq(_q)).setFriction(0.8));
  const sup = new THREE.Mesh(new THREE.BoxGeometry(6, Hh - 0.3, 0.6), mat(0x495057)); sup.position.set(rx, (Hh - 0.3) / 2, cz - L / 2 + 0.4); scene.add(sup);
  staticCollider(RAPIER.ColliderDesc.cuboid(3, (Hh - 0.3) / 2, 0.3).setTranslation(rx, (Hh - 0.3) / 2, cz - L / 2 + 0.4));
  town.gamepadSpots.push(new THREE.Vector3(rx, 7.4, cz - 15));
  for (const [x, z] of [[104, 44], [82, 46], [104, -30], [82, -32], [107, 8]]) for (let k = 0; k < 3; k++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.25, 8, 16), mat(0x212529, { roughness: 0.9 })); t.rotation.x = Math.PI / 2; t.position.set(x, 0.25 + k * 0.5, z); t.castShadow = true; scene.add(t);
  }
  for (const z of [cz - 30, cz + 30]) { const fl = textSprite('🏁', { size: 80, bg: null }, 1.6); fl.position.set(rx, 3, z); scene.add(fl); }
  for (let i = 0; i < 8; i++) town.coneSpots.push([rx - 1.5 + (i % 2) * 3, cz + 14 + i * 2.2]);
  town.kartSpawns.push({ x: rx, z: cz + 30, yaw: Math.PI, color: 0xfab005, num: '7' });
  signBoard('카트 서킷 · 큰 점프대!', 80.5, 0.08, 20, -Math.PI / 2 + 0.3, '#fab005');
}

// ───────────── 구역: 숲 ─────────────
function buildForest(town) {
  for (let x = -105; x <= -83; x += 6) for (let z = -46; z <= 12; z += 6) {
    const jx = x + (R() - 0.5) * 3.5, jz = z + (R() - 0.5) * 3.5;
    if (Math.hypot(jx + 94, jz + 20) < 8) continue;
    if (Math.abs(jz + 4) < 3) continue;
    tree(R() < 0.55 ? 'pine' : 'round', jx, jz, 0.9 + R() * 0.6);
  }
  for (const [x, z, s] of [[-86, -6, 1.1], [-98, -34, 1.3], [-100, 4, 1.0], [-88, -40, 1.2]]) mushroom(town, x, z, s);
  const tx = -94, tz = -20, ty = heightAt(tx, tz);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 12, 12), mat(0x8b5a2b, { roughness: 0.95 })); trunk.position.set(tx, ty + 6, tz - 3); shadowed(trunk); scene.add(trunk);
  staticCollider(RAPIER.ColliderDesc.cylinder(6, 1.1).setTranslation(tx, ty + 6, tz - 3));
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(4.5, 1), new THREE.MeshStandardMaterial({ color: 0x3f9e4d, flatShading: true, roughness: 0.85 })); crown.position.set(tx, ty + 14, tz - 3); shadowed(crown); scene.add(crown);
  staticBox(tx, ty + 9, tz, 7, 0.4, 6, mat(0xa47148));
  const hut = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 3), mat(0xd9a066)); hut.position.set(tx, ty + 10.5, tz - 1.2); shadowed(hut); scene.add(hut);
  staticCollider(RAPIER.ColliderDesc.cuboid(2, 1.3, 1.5).setTranslation(tx, ty + 10.5, tz - 1.2));
  const hr = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 4), mat(0x2b8a3e)); hr.position.set(tx, ty + 12.6, tz - 1.2); hr.rotation.y = Math.PI / 4; shadowed(hr); scene.add(hr);
  for (const [x, z, w, d] of [[tx, tz + 2.9, 7, 0.1], [tx - 3.4, tz, 0.1, 6], [tx + 3.4, tz, 0.1, 6]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), mat(0xa47148)); r.position.set(x, ty + 9.55, z); scene.add(r); }
  trampoline(town, tx + 5, ty, tz + 4, 1.8, 0x2b8a3e);
  town.gamepadSpots.push(new THREE.Vector3(tx, ty + 10.6, tz + 1.4));
  signBoard('숲 · 버섯은 통통!', -79.5, 0.08, -4, Math.PI / 2, '#2b8a3e');
}

// ───────────── 구역: 대왕 변기 ─────────────
function buildToilet(town) {
  const { x, z } = TOILET;
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xfdfdfd, roughness: 0.18, metalness: 0.05 });
  const bowl = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(4.4, 0), new THREE.Vector2(5.2, 0.6), new THREE.Vector2(5.9, 1.9), new THREE.Vector2(6.1, 3.05), new THREE.Vector2(5.7, 3.3), new THREE.Vector2(4.6, 3.2), new THREE.Vector2(4.2, 2.4), new THREE.Vector2(3.0, 1.75), new THREE.Vector2(0, 1.7),
  ], 48), ceramic);
  bowl.position.set(x, 0, z); shadowed(bowl); scene.add(bowl);
  const seat = new THREE.Mesh(new THREE.TorusGeometry(5.15, 0.4, 12, 48), mat(0xf1f3f5, { roughness: 0.3 })); seat.rotation.x = Math.PI / 2; seat.position.set(x, 3.4, z); shadowed(seat); scene.add(seat);
  const water = new THREE.Mesh(new THREE.CircleGeometry(4.3, 40), waterMaterial(2, 0x4dabf7)); water.rotation.x = -Math.PI / 2; water.position.set(x, 2.05, z); scene.add(water);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    _q.setFromAxisAngle(UP, -a);
    staticCollider(RAPIER.ColliderDesc.cuboid(0.75, 1.65, 0.75).setTranslation(x + Math.cos(a) * 5.3, 1.65, z + Math.sin(a) * 5.3).setRotation(rq(_q)).setFriction(0.4));
  }
  staticCollider(RAPIER.ColliderDesc.cylinder(0.15, 4.7).setTranslation(x, TOILET.floorY - 0.15, z));
  // 물탱크 + 뚜껑 + 손잡이
  staticBox(x - 7.4, 5.2, z, 3.2, 10.4, 10, ceramic);
  staticBox(x - 7.4, 10.6, z, 3.8, 0.5, 10.6, mat(0xf1f3f5, { roughness: 0.3 }));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.35, 40), mat(0xf1f3f5, { roughness: 0.3 })); lid.rotation.z = Math.PI / 2 - 0.25; lid.position.set(x - 5.6, 8.6, z); shadowed(lid); scene.add(lid);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 2.2), mat(0xced4da, { metalness: 0.9, roughness: 0.2 })); handle.position.set(x - 5.6, 9.2, z + 3.6); handle.rotation.x = -0.3; scene.add(handle);
  town.toiletHandle = handle;
  // 계단 (동쪽)
  // 경사로 (카트로 올라가서 변기 속으로 풍덩!)
  ramp(-81.1, z, 12.2, 3.3, 4, -Math.PI / 2, 0, stripeTex('#74c0fc', '#ffffff', 10));
  // 물 내리기 버튼
  const bx = -85.5, bz = 47;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.0, 20), mat(0xdee2e6, { roughness: 0.3, metalness: 0.4 })); ped.position.set(bx, 0.5, bz); shadowed(ped); scene.add(ped);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.5, 0.55).setTranslation(bx, 0.5, bz));
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 24), new THREE.MeshStandardMaterial({ color: 0x4dabf7, emissive: 0x1864ab, emissiveIntensity: 0.6, roughness: 0.3 })); btn.position.set(bx, 1.08, bz); scene.add(btn);
  const bl = textSprite(['🚽 물 내리기', 'E 누르기'], { size: 36, bg: 'rgba(28,126,214,0.9)' }, 0.62); bl.position.set(bx, 2.2, bz); scene.add(bl);
  town.toiletButton = { pos: new THREE.Vector3(bx, 0, bz), mesh: btn };
  trampoline(town, x, 0.0, z + 8.5, 1.8, 0x4dabf7);
  town.gamepadSpots.push(new THREE.Vector3(x - 7.4, 12.2, z));
  town.toilet = { ...TOILET, water, handle };
  signBoard('대왕 변기 · 뭐든 넣고 물 내려요!', -73.5, 0, 33.5, Math.PI / 2 + 0.4, '#1c7ed6', 3.8);
  buildCroc(town, -77, 49);
  rect(town, x, z, 12, 12, '#f8f9fa', true);
  rect(town, x - 7.4, z, 3.2, 10, '#e9ecef');
}

// ───────────── 구역: 바닷가 (부두·등대섬·하수구) ─────────────
function buildBeach(town) {
  // 파라솔·수건
  for (const [x, c] of [[-42, '#ff6b6b'], [-6, '#4dabf7'], [10, '#ffd43b'], [44, '#69db7c'], [62, '#da77f2']]) {
    const z = -54.6;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), mat(0xffffff)); pole.position.set(x, 1.3, z);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.6, 12, 1, true), new THREE.MeshStandardMaterial({ map: stripeTex('#ffffff', c, 12), side: THREE.DoubleSide })); top.position.set(x, 2.7, z);
    const towel = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2), new THREE.MeshStandardMaterial({ map: stripeTex(c, '#ffffff', 6), roughness: 0.9 })); towel.rotation.x = -Math.PI / 2; towel.position.set(x + 1.4, 0.03, z - 0.4);
    shadowed(pole); shadowed(top); scene.add(pole, top, towel);
  }
  for (const [x, z] of [[-10, -55], [6, -55.4], [30, -55]]) town.beachBallSpots.push([x, z]);
  portaloo(town, -30, -54.4, 0);
  // 하수구 배출구 (대왕 변기에 내린 게 여기로 슝!)
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 6, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.8, side: THREE.DoubleSide }));
  pipe.rotation.x = Math.PI / 2; pipe.position.set(PIPE_OUT.x, 0.6, -57.5); shadowed(pipe); scene.add(pipe);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.2, 8, 24), mat(0x6c727a)); lip.position.set(PIPE_OUT.x, 0.6, -60.5); scene.add(lip);
  staticCollider(RAPIER.ColliderDesc.cuboid(1.6, 0.4, 3).setTranslation(PIPE_OUT.x, 2.0, -57.5));
  plate('하수구 출구', '#495057', PIPE_OUT.x, 2.8, -54.4, 2.4, 0);
  // 부두 + 다이빙대
  const wood = mat(0xa47148, { roughness: 0.9 });
  staticBox(24, 0.75, -76, 4, 0.3, 40, wood);
  for (let z = -57; z > -96; z -= 3) for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 5, 8), wood); post.position.set(24 + s * 1.8, -1.6, z); post.castShadow = true; scene.add(post); }
  staticBox(24, 0.75, -99, 8, 0.3, 6, wood);
  staticBox(26, 4.8, -100.5, 1.2, 8, 1.2, mat(0xf4a261));
  staticBox(26, 8.9, -100.5, 3, 0.3, 3, mat(0xe8590c));
  const db = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 3.4), mat(0x339af0)); db.position.set(26, 9.0, -103.4); scene.add(db);
  staticCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.06, 1.7).setTranslation(26, 9.0, -103.4));
  trampoline(town, 22, 0.9, -98.6, 1.4, 0xe8590c);
  // 등대섬
  const lx = ISLAND.x, lz = ISLAND.z, ly = heightAt(lx, lz);
  const lhTex = canvasTex(64, 256, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#e03131' : '#ffffff'; c.fillRect(0, (h / 8) * i, w, h / 8 + 1); } }, { repeat: [3, 1] });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.9, 16, 28), new THREE.MeshStandardMaterial({ map: lhTex, roughness: 0.6 }));
  tower.position.set(lx, ly + 8, lz); shadowed(tower); scene.add(tower);
  staticCollider(RAPIER.ColliderDesc.cylinder(8, 2.6).setTranslation(lx, ly + 8, lz));
  const balcony = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.35, 32), mat(0x343a40)); balcony.position.set(lx, ly + 16, lz); shadowed(balcony); scene.add(balcony);
  staticCollider(RAPIER.ColliderDesc.cylinder(0.18, 3.9).setTranslation(lx, ly + 16, lz));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.2, 20), new THREE.MeshStandardMaterial({ color: 0xfff3bf, emissive: 0xffe066, emissiveIntensity: 1.1, transparent: true, opacity: 0.85 }));
  lamp.position.set(lx, ly + 17.3, lz); scene.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.6, 20), mat(0xe03131)); cap.position.set(lx, ly + 19.2, lz); shadowed(cap); scene.add(cap);
  staticCollider(RAPIER.ColliderDesc.cylinder(1.9, 1.6).setTranslation(lx, ly + 17.6, lz));
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.5, 26, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3bf, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.geometry.translate(0, -13, 0); beam.rotation.z = Math.PI / 2;
  const beamG = new THREE.Group(); beamG.position.set(lx, ly + 17.3, lz); beamG.add(beam); scene.add(beamG);
  town.lighthouse = beamG;
  staticBox(lx + 4.4, ly + 7.5 - ly + heightAt(lx, lz) - heightAt(lx, lz), lz, 3, 0.4, 3, mat(0x868e96));
  trampoline(town, lx + 4.4, ly + 7.7 - ly + heightAt(lx, lz) - heightAt(lx, lz), lz, 1.1, 0xe03131);
  trampoline(town, lx + 7.6, heightAt(lx + 7.6, lz), lz, 1.4, 0xffd43b);
  town.gamepadSpots.push(new THREE.Vector3(lx, ly + 17.4, lz + 3.2));
  // 대왕 고무오리 (물에 뜸)
  const duck = new THREE.Group();
  const yellow = mat(0xffd43b, { roughness: 0.35 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 18), yellow); b.scale.set(1.2, 0.85, 1);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 16), yellow); h.position.set(0, 1.35, 0.9);
  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10), mat(0xff922b)); beak.scale.set(1, 0.45, 1.2); beak.position.set(0, 1.2, 1.8);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(0x111111)); e.position.set(0.38 * s, 1.6, 1.65); duck.add(e); }
  duck.add(b, h, beak); shadowed(duck); scene.add(duck);
  const duckBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(2, 0, -76).setLinearDamping(0.6).setAngularDamping(1.5));
  world.createCollider(RAPIER.ColliderDesc.ball(1.6).setDensity(0.12).setRestitution(0.5).setCollisionGroups(GROUPS.props), duckBody);
  town.dynamics.push({ mesh: duck, body: duckBody, floats: true });
  signBoard('바닷가 · 상어 조심!!', 6, 0.08, -47.2, 0, '#1c7ed6');
  rect(town, 24, -76, 4, 40, '#a47148');
  rect(town, lx, lz, 6, 6, '#e03131', true);
}

// 대왕 악어 인형 (바람 넣은 고무 인형, 차서 굴릴 수 있어요)
function buildCroc(town, x, z) {
  const g = new THREE.Group();
  const green = mat(0x40c057, { roughness: 0.25 }), dark = mat(0x2b8a3e, { roughness: 0.3 }), belly = mat(0xd8f5a2, { roughness: 0.3 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), green); body.scale.set(0.75, 0.55, 1.7);
  const under = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), belly); under.scale.set(0.68, 0.4, 1.55); under.position.y = -0.18;
  const head = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.5, 1.5, 3, 0.22), green); head.position.set(0, 0.05, 2.1);
  const jaw = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.22, 1.35, 3, 0.1), belly); jaw.position.set(0, -0.26, 2.05);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.2, 14), green); tail.rotation.x = -Math.PI / 2; tail.position.set(0, 0, -2.6);
  g.add(body, under, head, jaw, tail);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), mat(0xffffff, { roughness: 0.2 })); eye.position.set(0.26 * s, 0.4, 1.6);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mat(0x111111)); pupil.position.set(0.28 * s, 0.44, 1.74);
    const nost = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), dark); nost.position.set(0.16 * s, 0.32, 2.78);
    g.add(eye, pupil, nost);
    for (const zz of [0.9, -0.9]) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 4, 8), green); leg.position.set(0.68 * s, -0.4, zz); leg.rotation.z = s * 0.7; g.add(leg); }
    for (let i = 0; i < 5; i++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 6), mat(0xffffff)); tooth.position.set(0.42 * s, -0.17, 1.6 + i * 0.25); tooth.rotation.x = Math.PI; g.add(tooth); }
  }
  for (let i = 0; i < 7; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 6), dark); sp.position.set(0, 0.55 - Math.abs(i - 2) * 0.04, 1.0 - i * 0.55); g.add(sp); }
  shadowed(g); scene.add(g);
  const y = heightAt(x, z) + 0.8;
  const rbody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(rq(_q.setFromAxisAngle(UP, 0.6))).setLinearDamping(0.4).setAngularDamping(0.8));
  _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  world.createCollider(RAPIER.ColliderDesc.capsule(1.7, 0.55).setRotation(rq(_q)).setTranslation(0, 0, 0.2).setDensity(0.5).setFriction(0.6).setRestitution(0.4).setCollisionGroups(GROUPS.props), rbody);
  const entry = { mesh: g, body: rbody, floats: true, kick: true, r: 1.6, croc: true };
  town.dynamics.push(entry);
  town.croc = entry;
  const label = textSprite('🐊 대왕 악어 인형', { size: 34, bg: 'rgba(43,138,62,0.85)' }, 0.42);
  label.position.set(x, 2.6, z); scene.add(label);
  town.crocLabel = label;
}

// ───────────── 구역: 언덕 (초대형 대포) ─────────────
function buildHill(town) {
  const fc = makeCannon(town, { x: 0, z: 98, yaw: Math.PI, elev: deg(72), speed: 60, scale: 2.2, color: 0x5f3dc4 });
  fc.zone.set(0, 0, 98 + 3.6 * 2.2); fc.zone.y = heightAt(fc.zone.x, fc.zone.z);
  fc.ring.position.set(fc.zone.x, fc.zone.y + 0.15, fc.zone.z); fc.ring.scale.setScalar(1.5);
  const lock = new THREE.Group();
  const chainMat = mat(0x868e96, { metalness: 0.8, roughness: 0.3 });
  for (let i = 0; i < 2; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.12, 8, 30), chainMat); c.position.set(0, 4.5 + i * 1.6, 0); c.rotation.x = Math.PI / 2 - 0.4; lock.add(c); }
  const padlock = new THREE.Mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 2, 0.15), mat(0xfab005, { metalness: 0.7, roughness: 0.3 })); padlock.position.set(0, 3.6, 2.4); lock.add(padlock);
  lock.position.set(0, fc.pivotPos.y - 3.3, 98); scene.add(lock);
  const lockSign = textSprite(['🔒 초대형 대포', '미션 8개를 깨면 열려요'], { size: 46, bg: 'rgba(95,61,196,0.88)' }, 1.1);
  lockSign.position.set(0, fc.zone.y + 3.4, fc.zone.z - 2.5); scene.add(lockSign);
  town.finalCannon = Object.assign(fc, { lock, lockSign, unlocked: false });
  const pts = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16, x = -9 - t * 26, z = 93 - t * 18 + Math.sin(t * Math.PI) * 3; pts.push(new THREE.Vector3(x, heightAt(x, z) + 0.9 + (1 - t) * 0.5, z)); }
  staticBox(pts[0].x + 1.5, pts[0].y - 0.1, pts[0].z, 4, 0.4, 4, mat(0xff922b));
  slide(town, pts);
  signBoard('대왕 미끄럼틀', pts[0].x + 2, pts[0].y, pts[0].z + 3, 0, '#1c7ed6');
  signBoard('언덕 · 초대형 대포 ↑', 8, 0.08, 76, 0, '#5f3dc4');
  for (const [x, z] of [[18, 84], [-22, 96], [26, 92]]) trampoline(town, x, heightAt(x, z), z, 1.8, 0x7950f2);
}

// ───────────── 마을 전체 만들기 ─────────────
export function buildTown() {
  const town = {
    heightAt, waterAt, LOT,
    trampolines: new Map(), slides: new Set(), ballHandles: new Set(),
    bananaSpots: [], coneSpots: [], bananas: [], cannons: [], gamepadSpots: [], kartSpawns: [],
    lotSpots: [], streetCarSpots: [], barrelSpots: [], trolleySpots: [], beachBallSpots: [], pipeSpots: [],
    beanSpots: [], loos: [], spinners: [], blinkers: [],
    zones: {}, rects: [], dynamics: [], instanced: [],
    pipeOut: PIPE_OUT,
    npcZones: [
      { cx: FX, cz: 0, r: 9.5, avoidR: 7.4, n: 4 }, { cx: 16, cz: 4, r: 4, n: 2 },
      { cx: -18, cz: -23, r: 3, n: 2 }, { cx: 4, cz: -22.6, r: 3, n: 2 }, { cx: 22, cz: -23, r: 2.5, n: 1 },
      { cx: -56, cz: 0, r: 5, n: 3 }, { cx: -56, cz: 42, r: 4, n: 2 }, { cx: 56, cz: 43, r: 7, n: 2 },
      { cx: -56, cz: -26.5, r: 3, n: 1, costume: 'police' }, { cx: 44, cz: -26, r: 2, n: 1, costume: 'fire' },
      { cx: 56, cz: 1, r: 2.5, n: 1, costume: 'cone' }, { cx: 26, cz: 40, r: 2.5, n: 1 }, { cx: 0, cz: -55, r: 2.5, n: 2 },
    ],
  };
  buildTerrain();
  buildSea();
  const inter = buildRoads();
  buildPlaza(town);
  buildParkingLot(town);
  buildHighStreet(town);
  buildPolice(town);
  buildFireStation(town);
  buildFunfair(town);
  buildConstruction(town);
  buildResidential(town);
  buildStadium(town);
  buildCircuit(town);
  buildForest(town);
  buildToilet(town);
  buildBeach(town);
  buildHill(town);
  buildLamps(inter);
  // 길가에 세워 둔 차
  for (const [x, z, yaw] of [[-18, 18.4, Math.PI / 2], [18, 13.6, -Math.PI / 2], [-54, -13.6, -Math.PI / 2], [54, -18.4, Math.PI / 2], [60, 18.4, Math.PI / 2], [-60, 13.6, -Math.PI / 2], [-12, -49.6, Math.PI / 2]]) town.streetCarSpots.push({ x, z, yaw });
  // 방귀콩 자리
  for (const [x, z] of [[-21, -22.4], [8, -9], [-27.5, 21.6], [0, -54.6], [-44.5, 9.5], [44.5, -9], [43.5, 22.5], [-56, 24], [10, 79], [45, -23], [-88, 30], [24, -86]]) town.beanSpots.push([x, z]);
  // 나무
  for (const [x, z] of [[-31, -10.5], [31, 10.5], [-31, 10.5], [-70.5, -21.5], [70.5, -21.5], [-70.5, 64.5], [41.5, 64.5], [-41.5, -46.5], [41.5, -46.5]]) tree('round', x, z, 0.9 + R() * 0.3);
  for (let i = 0; i < 26; i++) { const x = (R() - 0.5) * 190, z = 76 + R() * 28; if (Math.abs(x) < 14 && z > 86) continue; if (x < -3 && x > -40 && z > 70 && z < 98) continue; tree(R() < 0.5 ? 'round' : 'pine', x, z, 1 + R() * 0.5); }
  for (let t = -108; t <= 108; t += 7) for (const [x, z] of [[t, 108 + R() * 3], [108 + R() * 3, t], [-108 - R() * 3, t]]) { if (z < -54) continue; tree(R() < 0.6 ? 'pine' : 'round', x, z, 1.2 + R() * 0.6); }
  for (const [x, z] of [[-84, 56], [-84, 64], [-100, 60], [-104, 24], [-84, 20], [82, 62], [104, 62], [82, -46], [104, -46]]) tree('round', x, z, 1.1);
  buildTrees();
  buildPlants(town);
  // 바나나
  const bGeo = new THREE.TorusGeometry(0.26, 0.075, 8, 18, Math.PI * 0.85), bMat = mat(0xffd93d, { roughness: 0.5 });
  for (const [x, z] of town.bananaSpots) {
    const m = new THREE.Mesh(bGeo, bMat); m.rotation.set(-Math.PI / 2, 0, rand(0, 6)); m.position.set(x, 0.16, z); m.castShadow = true; scene.add(m);
    town.bananas.push({ mesh: m, x, z, cd: 0 });
  }
  // 고깔·쇼핑카트·비치볼·콘크리트관 (움직이는 소품)
  const coneGeo = mergeGeometries([new THREE.ConeGeometry(0.32, 0.9, 16).translate(0, 0.5, 0), new THREE.BoxGeometry(0.7, 0.06, 0.7).translate(0, 0.03, 0)]);
  for (const [x, z] of town.coneSpots) {
    const m = new THREE.Mesh(coneGeo, mat(0xff6b00, { roughness: 0.5 }));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.1, z));
    world.createCollider(RAPIER.ColliderDesc.cone(0.45, 0.32).setTranslation(0, 0.45, 0).setDensity(0.4).setCollisionGroups(GROUPS.props), body);
    m.castShadow = true; scene.add(m);
    town.dynamics.push({ mesh: m, body, kick: true, r: 0.4 });
  }
  const wire = mat(0xced4da, { metalness: 0.8, roughness: 0.3 });
  for (const [x, z] of town.trolleySpots) {
    const g = new THREE.Group();
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 1.0), new THREE.MeshStandardMaterial({ color: 0xced4da, metalness: 0.7, roughness: 0.3, wireframe: true }));
    basket.position.y = 0.75; g.add(basket);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 1.0), wire); bottom.position.y = 0.48; g.add(bottom);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), mat(0xe03131)); handle.rotation.z = Math.PI / 2; handle.position.set(0, 1.1, -0.55); g.add(handle);
    for (const [sx, sz] of [[0.3, 0.4], [-0.3, 0.4], [0.3, -0.4], [-0.3, -0.4]]) { const w = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(0x212529)); w.position.set(sx, 0.08, sz); g.add(w); }
    shadowed(g); scene.add(g);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.1, z).setRotation(rq(_q.setFromAxisAngle(UP, rand(0, 6)))).setLinearDamping(0.6).setAngularDamping(1.2));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.36, 0.42, 0.52).setTranslation(0, 0.6, 0).setDensity(0.5).setFriction(0.3).setCollisionGroups(GROUPS.props), body);
    town.dynamics.push({ mesh: g, body });
  }
  const BB = [['#ff6b6b', '#ffffff'], ['#4dabf7', '#ffd43b'], ['#69db7c', '#ffffff']];
  town.beachBallSpots.forEach(([x, z], i) => {
    const tex = canvasTex(128, 64, (c, w, h) => { for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? BB[i][0] : BB[i][1]; c.fillRect((w / 6) * k, 0, w / 6 + 1, h); } });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 }));
    m.castShadow = true; scene.add(m);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.7, z).setLinearDamping(0.3).setAngularDamping(0.4));
    world.createCollider(RAPIER.ColliderDesc.ball(0.55).setDensity(0.08).setRestitution(0.8).setCollisionGroups(GROUPS.props), body);
    town.dynamics.push({ mesh: m, body, floats: true, kick: true, r: 0.55 });
  });
  for (const [x, z] of town.pipeSpots) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.4, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xadb5bd, roughness: 0.9, side: THREE.DoubleSide }));
    m.castShadow = true; scene.add(m);
    _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 1.0, z).setRotation(rq(_q)).setLinearDamping(0.2).setAngularDamping(0.4));
    world.createCollider(RAPIER.ColliderDesc.cylinder(1.2, 0.9).setDensity(0.6).setFriction(0.6).setCollisionGroups(GROUPS.props), body);
    town.dynamics.push({ mesh: m, body });
  }
  // 게임패드 · 방귀콩
  town.gamepads = town.gamepadSpots.map((p) => { const m = gamepadMesh(); m.position.copy(p); scene.add(m); return { mesh: m, pos: p, taken: false }; });
  town.beans = town.beanSpots.map(([x, z]) => { const y = Math.max(0.08, heightAt(x, z)) + 0.9; const m = beanCanMesh(); m.position.set(x, y, z); scene.add(m); return { mesh: m, pos: new THREE.Vector3(x, y, z), taken: false, t: 0 }; });
  // 투명 벽
  for (const [x, z, w, d] of [[0, 113, 230, 2], [0, -113, 230, 2], [113, 0, 2, 230], [-113, 0, 2, 230]]) staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, 40, d / 2).setTranslation(x, 30, z));

  const t0 = performance.now();
  town.time = () => (performance.now() - t0) / 1000;
  town.update = (dt) => {
    const time = town.time();
    for (const t of waterTexs) { t.offset.x += dt * 0.018; t.offset.y += dt * 0.011; }
    for (const tr of town.trampolines.values()) {
      tr.squash = Math.max(0, tr.squash - dt * 3);
      const s = 1 + Math.sin(tr.squash * Math.PI * 3) * tr.squash * (tr.mushroom ? 0.18 : 0.12);
      if (tr.mushroom) tr.frame.scale.set(s, 0.55 / s, s); else tr.frame.scale.set(s, s, 1);
    }
    const { drops, n } = town.fountain;
    for (let i = 0; i < n; i++) {
      const jet = i % 8, ph = ((time * 0.9 + (i / n) * 7.3) % 1), a = (jet / 8) * Math.PI * 2;
      const r = 1.3 + ph * 3.6, y = 2.6 + ph * 3.2 - ph * ph * 5.4;
      _m.compose(_v.set(FX + Math.cos(a) * r, Math.max(0.6, y), Math.sin(a) * r), _q.identity(), _s.set(1, 1, 1)); drops.setMatrixAt(i, _m);
    }
    drops.instanceMatrix.needsUpdate = true;
    // 관람차
    const F = town.ferris;
    F.wheel.rotation.x += dt * 0.12;
    for (const g of F.gondolas) { const a = g.a + F.wheel.rotation.x; g.g.position.set(F.c.x, F.c.y + Math.sin(a) * F.r, F.c.z + Math.cos(a) * F.r); }
    town.lighthouse.rotation.y += dt * 0.9;
    for (const s of town.spinners) s.rotation.z += dt * 1.2;
    for (const b of town.blinkers) b.m.material.emissive.setHex(Math.floor(time * 3) % 2 ? b.a : b.b);
    for (const g of town.gamepads) if (!g.taken) { g.mesh.rotation.y += dt * 1.8; g.mesh.position.y = g.pos.y + Math.sin(time * 2 + g.pos.x) * 0.25; }
    for (const b of town.beans) {
      if (b.taken) { b.t -= dt; if (b.t <= 0) { b.taken = false; b.mesh.visible = true; } continue; }
      b.mesh.rotation.y += dt * 2.2; b.mesh.position.y = b.pos.y + Math.sin(time * 2.5 + b.pos.z) * 0.18;
    }
    if (town.jetpack && !town.jetpack.taken) { town.jetpack.mesh.rotation.y += dt * 1.5; town.jetpack.mesh.position.y = town.jetpack.pos.y + Math.sin(time * 2) * 0.15; }
    if (town.balloonGun && !town.balloonGun.taken) { town.balloonGun.mesh.rotation.y += dt * 1.5; town.balloonGun.mesh.position.y = town.balloonGun.pos.y + Math.sin(time * 2.2) * 0.15; }
    for (const c of town.cannons) c.ring.material.opacity = 0.55 + Math.sin(time * 5) * 0.35;
    town.finalCannon.ring.material.opacity = town.finalCannon.unlocked ? 0.55 + Math.sin(time * 6) * 0.4 : 0.15;
    for (const b of town.bananas) b.mesh.rotation.z += dt * 0.5;
    if (town.crocLabel) { const t = town.croc.body.translation(); town.crocLabel.position.set(t.x, t.y + 1.9, t.z); }
    // 관중 들썩
    const cr = town.crowd;
    cr.cheer = Math.max(0, cr.cheer - dt);
    if (cr.cheer > 0 || Math.floor(time * 4) % 7 === 0) {
      cr.spots.forEach(([x, h, z], i) => { const j = cr.cheer > 0 ? Math.abs(Math.sin(time * 10 + i)) * 0.5 : 0; _m.makeTranslation(x, h + 0.5 + j, z); cr.crowd.setMatrixAt(i, _m); _m.makeTranslation(x, h + 1.05 + j, z); cr.head.setMatrixAt(i, _m); });
      cr.crowd.instanceMatrix.needsUpdate = true; cr.head.instanceMatrix.needsUpdate = true;
    }
  };
  town.syncDynamics = () => {
    for (const d of town.dynamics) { const t = d.body.translation(), r = d.body.rotation(); d.mesh.position.set(t.x, t.y, t.z); d.mesh.quaternion.set(r.x, r.y, r.z, r.w); }
    for (const it of town.instanced) {
      for (let i = 0; i < it.bodies.length; i++) { const t = it.bodies[i].translation(), r = it.bodies[i].rotation(); _m.compose(_v.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1)); it.inst.setMatrixAt(i, _m); }
      it.inst.instanceMatrix.needsUpdate = true;
    }
  };
  // 물에 뜨는 소품 + 축구 골 판정
  town.stepProps = (dt) => {
    for (const d of town.dynamics) {
      if (!d.floats) continue;
      const t = d.body.translation(), w = waterAt(t.x, t.z);
      if (!w || w.kind !== 'sea' || t.y > w.surface + 0.6) continue;
      const m = d.body.mass(), v = d.body.linvel(), depth = w.surface + 0.6 - t.y;
      d.body.applyImpulse({ x: -v.x * m * 0.5 * dt, y: m * 26 * Math.min(depth / 1.2, 1.4) * dt - v.y * m * 1.5 * dt, z: -v.z * m * 0.5 * dt }, true);
    }
    const S = town.soccer;
    S.cd -= dt; S.kickCd -= dt;
    const bt = S.body.translation();
    if (S.resetT > 0) {
      S.resetT -= dt;
      if (S.resetT <= 0) { S.body.setTranslation(S.home, true); S.body.setLinvel({ x: 0, y: 0, z: 0 }, true); S.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    } else if (S.cd <= 0) {
      for (const g of town.goals) {
        if (bt.x > g.x0 + 0.6 && bt.x < g.x1 - 0.6 && bt.z > g.z0 && bt.z < g.z1 && bt.y < 3.2) {
          S.cd = 4; S.resetT = 3.2;
          town.scoreboard.score[g.name === '북쪽' ? 1 : 0]++;
          drawScore(town);
          town.crowd.cheer = 3;
          emit('goal', g);
          break;
        }
      }
    }
    if (bt.y < -10 || Math.abs(bt.x) > 115 || Math.abs(bt.z) > 115) S.resetT = 0.01;
  };
  return town;
}

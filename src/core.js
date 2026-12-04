// 공용 모듈: 렌더러, 물리 세계, 충돌 그룹, 자잘한 도우미
import * as THREE from 'three';
import RAPIER from 'rapier';

await RAPIER.init();
export { THREE, RAPIER };

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);
export const canvas = renderer.domElement;
export const maxAniso = renderer.capabilities.getMaxAnisotropy();

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1500);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

export const GRAVITY = -22;
export const FIXED = 1 / 60;
export const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
world.timestep = FIXED;

// 충돌 그룹: 위 16비트 = 소속, 아래 16비트 = 부딪히는 대상
export const G = { WORLD: 0x1, PLAYER: 0x2, RAGDOLL: 0x4, PROPS: 0x8, NPC: 0x10, KART: 0x20 };
const ALL = 0xffff;
export const groups = (m, f) => ((m & 0xffff) << 16) | (f & 0xffff);
export const GROUPS = {
  world: groups(G.WORLD, ALL),
  props: groups(G.PROPS, ALL),
  player: groups(G.PLAYER, G.WORLD | G.PROPS | G.NPC | G.KART),
  npc: groups(G.NPC, ALL),
  ragdoll: groups(G.RAGDOLL, G.WORLD | G.PROPS | G.NPC | G.KART),
  kart: groups(G.KART, ALL),
  qGround: groups(G.PLAYER, G.WORLD | G.PROPS | G.KART),
  qCamera: groups(G.PLAYER, G.WORLD),
  qWheel: groups(G.KART, G.WORLD | G.PROPS),
};

// 여러 모듈이 같이 쓰는 상태
export const game = {
  started: false, elapsed: 0, flops: 0, maxHeight: 0,
  keys: new Set(),
  cam: { yaw: 0, pitch: 0.3, dist: 7.5, lastMouse: -10 },
  player: null, town: null, missions: null, ending: null, npcs: [], karts: [],
};
export const hooks = { step: [], postStep: [], frame: [] };

// ── 수학 도우미 ──
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const approach = (cur, target, step) => cur < target ? Math.min(cur + step, target) : Math.max(cur - step, target);
export const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
export const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const rq = (q) => ({ x: q.x, y: q.y, z: q.z, w: q.w });
export function seeded(seed) { // 항상 같은 배치를 위한 난수
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── 물리 질의 ──
export function ray(o, d, max, grp, exclude) {
  return world.castRay(new RAPIER.Ray(o, d), max, true, undefined, grp, undefined, exclude);
}
export function rayN(o, d, max, grp, exclude) {
  return world.castRayAndGetNormal(new RAPIER.Ray(o, d), max, true, undefined, grp, undefined, exclude);
}

// ── 재질·텍스처 ──
const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + '|' + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts }); matCache.set(key, m); }
  return m;
}
export function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
export const FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

export function textTexture(lines, o = {}) {
  const arr = Array.isArray(lines) ? lines : [lines];
  const size = o.size ?? 56, pad = o.pad ?? 24, weight = o.weight ?? 900;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = `${weight} ${size}px ${FONT}`;
  const tw = Math.max(...arr.map((l) => g.measureText(l).width));
  const lh = size * 1.25;
  c.width = Math.ceil(tw + pad * 2);
  c.height = Math.ceil(lh * arr.length + pad * 2 - (lh - size) + 6);
  g.font = `${weight} ${size}px ${FONT}`;
  if (o.bg !== null) {
    g.fillStyle = o.bg ?? 'rgba(0,0,0,0.5)';
    g.beginPath(); g.roundRect(3, 3, c.width - 6, c.height - 6, o.radius ?? Math.min(36, c.height / 2)); g.fill();
    if (o.border) { g.strokeStyle = o.border; g.lineWidth = 6; g.stroke(); }
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  arr.forEach((l, i) => {
    const y = pad + size / 2 + i * lh + 3;
    if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = o.strokeW ?? 10; g.lineJoin = 'round'; g.strokeText(l, c.width / 2, y); }
    g.fillStyle = o.color ?? '#fff';
    g.fillText(l, c.width / 2, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, w: c.width, h: c.height };
}
export function textSprite(lines, o = {}, height = 0.5) {
  const { tex, w, h } = textTexture(lines, o);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: o.depthTest ?? true, transparent: true, fog: false }));
  s.scale.set(height * w / h, height, 1);
  s.renderOrder = o.renderOrder ?? 5;
  return s;
}

// ── 정적 물체 ──
export function shadowed(o, cast = true, receive = true) {
  o.traverse((m) => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = receive; } });
  return o;
}
export function staticCollider(desc) {
  return world.createCollider(desc.setCollisionGroups(GROUPS.world));
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function staticBox(x, y, z, w, h, d, material, o = {}) {
  const rot = o.rot ?? [0, 0, 0];
  let mesh = null;
  if (material) {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = o.cast ?? true; mesh.receiveShadow = true;
    (o.parent ?? scene).add(mesh);
  }
  _q.setFromEuler(_e.set(rot[0], rot[1], rot[2]));
  const col = staticCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
    .setTranslation(x, y, z).setRotation(rq(_q))
    .setFriction(o.friction ?? 0.9).setRestitution(o.restitution ?? 0));
  return { mesh, col };
}

// 표지판: 쇠기둥 + 진한 초록 도로 표지판 (흰 글씨)
export function signBoard(text, x, y, z, rotY = 0, color = '#ff7a2f', width = 3.2) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), mat(0x8a9096, { metalness: 0.6, roughness: 0.45 }));
  post.position.y = 1.2;
  const tex = canvasTex(640, 200, (c, w, h) => {
    c.fillStyle = '#2f5a45'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#e9ecef'; c.lineWidth = 8; c.strokeRect(14, 14, w - 28, h - 28);
    c.fillStyle = '#f1f3f5'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = 72; c.font = `700 ${size}px ${FONT}`;
    while (c.measureText(text).width > w - 90 && size > 22) { size -= 4; c.font = `700 ${size}px ${FONT}`; }
    c.fillText(text, w / 2, h / 2 + 4);
  });
  const edge = mat(0x6c757d, { metalness: 0.5, roughness: 0.5 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, width * 0.3125, 0.06),
    [edge, edge, edge, edge, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })]);
  board.position.y = 2.55;
  g.add(post, board);
  g.position.set(x, y, z); g.rotation.y = rotY;
  shadowed(g);
  scene.add(g);
  return g;
}

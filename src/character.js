// 흐물흐물 캐릭터: 겜브링과 주민들이 같이 쓰는 몸
// 국수 팔다리(팔꿈치·무릎) + 스프링 애니메이션(출렁출렁) + 10마디 래그돌
import { THREE, RAPIER, world, scene, mat, GROUPS, rq, rand, clamp, lerp } from './core.js';

const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion();
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc23d, metalness: 1, roughness: 0.22 });
const TORSO_Y = 0.25;
const ZAX = new THREE.Vector3(0, 0, 1);

// 개구리 겜브링 색
const FROG = { skin: 0x5cbf3c, belly: 0xf2eec0, spot: 0x3e8e28, pad: 0xa8e063, mouth: 0x2a1a10, cheek: 0xff9aa2 };

// 겜브링 기본 모습: 개구리 겜브링 (거꾸로 쓴 파란 모자 + 주황 스카프)
export const GAMBRING_LOOK = { frog: true, top: 0xff7a2f, topDark: 0xe0601a, hat: 'cap', hatColor: 0x2f80ed };

// 배 볼록 물방울 몸통: 어깨는 좁고, 아래로 갈수록 통통, 앞으로 배가 볼록
function bellyBulge(geo) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), z = pos.getZ(i);
    const k = z > 0 ? 1 + 0.22 * Math.exp(-(((y + 0.08) / 0.16) ** 2)) : 0.96;
    pos.setZ(i, z * k * 0.92);
  }
  geo.computeVertexNormals();
  return geo;
}
const latheGeo = (pts, seg = 30) => bellyBulge(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
// 꼭짓점마다 색 칠하기 (배·턱만 크림색)
function paint(geo, fn) {
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { fn(pos.getX(i), pos.getY(i), pos.getZ(i), c); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ── 간이 화장실에서 나오는 옷 (머리 위 소품 + 망토) ──
const sh = (m) => { m.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return m; };
const G = (...ms) => { const g = new THREE.Group(); g.add(...ms); return g; };
const at = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; };
const halfSphere = (r, k = 0.5) => new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI * k);
export const COSTUMES = {
  cap: { name: '겜브링 모자' },
  crown: {
    name: '황금 왕관', build: () => {
      const gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, metalness: 1, roughness: 0.25 });
      const ring = at(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.16, 24, 1, true), gold), 0, 0.68, 0);
      ring.material.side = THREE.DoubleSide;
      const g = G(ring);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 6), gold), Math.sin(a) * 0.26, 0.84, Math.cos(a) * 0.26)); }
      [[0, 0xe03131], [1.05, 0x1c7ed6], [-1.05, 0x2f9e44]].forEach(([a, c]) => g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), mat(c, { roughness: 0.15 })), Math.sin(a) * 0.27, 0.68, Math.cos(a) * 0.27)));
      g.rotation.z = 0.12;
      return g;
    },
  },
  pirate: {
    name: '해적 모자', build: () => {
      const black = mat(0x1d1d1f, { roughness: 0.7 });
      const brim = at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 3), black), 0, 0.62, -0.02, 0, Math.PI, 0);
      const top = at(new THREE.Mesh(halfSphere(0.3), black), 0, 0.62, 0);
      top.scale.y = 0.9;
      const skull = at(new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), mat(0xffffff)), 0, 0.78, 0.25);
      const bone = at(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.02), mat(0xffffff)), 0, 0.72, 0.27, 0, 0, 0.6);
      const bone2 = at(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.02), mat(0xffffff)), 0, 0.72, 0.27, 0, 0, -0.6);
      return G(brim, top, skull, bone, bone2);
    },
  },
  police: {
    name: '경찰 모자', build: () => {
      const navy = mat(0x1f2a5a, { roughness: 0.6 });
      const crown = at(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.31, 0.2, 24), navy), 0, 0.72, -0.02, -0.1);
      const band = at(new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.07, 24), mat(0x111111)), 0, 0.64, -0.01, -0.1);
      const visor = at(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 24, 1, false, -Math.PI / 2, Math.PI), mat(0x111111, { roughness: 0.3 })), 0, 0.6, 0.12, 0.25);
      const badge = at(new THREE.Mesh(new THREE.CircleGeometry(0.07, 6), new THREE.MeshStandardMaterial({ color: 0xffd43b, metalness: 0.9, roughness: 0.3 })), 0, 0.73, 0.33, -0.25);
      return G(crown, band, visor, badge);
    },
  },
  fire: {
    name: '소방관 헬멧', build: () => {
      const red = mat(0xe03131, { roughness: 0.35 });
      const dome = at(new THREE.Mesh(halfSphere(0.4), red), 0, 0.5, 0);
      const brim = at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 28), red), 0, 0.51, -0.06);
      brim.scale.z = 1.2;
      const ridge = at(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.62), red), 0, 0.88, 0);
      const shield = at(new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), mat(0xffd43b)), 0, 0.75, 0.37, -0.45);
      return G(dome, brim, ridge, shield);
    },
  },
  astro: {
    name: '우주 헬멧', build: () => {
      const glass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false });
      const bubble = at(new THREE.Mesh(new THREE.SphereGeometry(0.56, 28, 20), glass), 0, 0.33, 0);
      bubble.castShadow = false;
      const collar = at(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.08, 10, 26), mat(0xf1f3f5, { roughness: 0.5 })), 0, -0.07, 0, Math.PI / 2);
      const ant = at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), mat(0xadb5bd)), 0.25, 0.95, -0.1, 0, 0, -0.3);
      const tip = at(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff6b6b, emissive: 0xff2020, emissiveIntensity: 0.8 })), 0.3, 1.09, -0.1);
      const g = G(bubble, collar, ant, tip);
      sh(g); bubble.castShadow = false;
      return g;
    },
  },
  wizard: {
    name: '마법사 모자', build: () => {
      const purple = mat(0x6741d9, { roughness: 0.7 });
      const cone = at(new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 22), purple), 0, 1.04, -0.05, -0.2);
      const brim = at(new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.03, 28), purple), 0, 0.62, 0);
      const g = G(cone, brim);
      for (let i = 0; i < 4; i++) g.add(at(new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 })), Math.sin(i * 1.7) * 0.2, 0.8 + i * 0.13, 0.2 - i * 0.06));
      return g;
    },
  },
  chef: {
    name: '요리사 모자', build: () => {
      const white = mat(0xffffff, { roughness: 0.9 });
      const band = at(new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.22, 22), white), 0, 0.72, 0);
      const g = G(band);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), white), Math.sin(a) * 0.17, 0.95, Math.cos(a) * 0.17)); }
      g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), white), 0, 1.05, 0));
      return g;
    },
  },
  banana: {
    name: '바나나 모자', build: () => {
      const b = at(new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.1, 10, 22, Math.PI * 0.95), mat(0xffd93d, { roughness: 0.5 })), 0, 0.45, 0, 0, Math.PI / 2, 0.08);
      const tip = at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x5c3d1e)), 0, 0.45, -0.33);
      return G(b, tip);
    },
  },
  cone: {
    name: '고깔 모자', build: () => {
      const org = mat(0xff6b00, { roughness: 0.5 });
      const cone = at(new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 20), org), 0, 1.02, 0);
      const stripe = at(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.1, 20), mat(0xffffff)), 0, 1.04, 0);
      const base = at(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.52), org), 0, 0.66, 0);
      return G(cone, stripe, base);
    },
  },
  party: {
    name: '파티 선글라스', build: () => {
      const hat = at(new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.45, 16), mat(0xf06595, { roughness: 0.5 })), 0.08, 0.9, 0, 0, 0, -0.25);
      const pom = at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), mat(0xffe066)), 0.14, 1.13, 0);
      const dark = mat(0x111111, { roughness: 0.15, metalness: 0.4 });
      const l = at(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 18), dark), 0.13, 0.38, 0.36, Math.PI / 2);
      const r = at(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 18), dark), -0.13, 0.38, 0.36, Math.PI / 2);
      const bridge = at(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), dark), 0, 0.4, 0.37);
      return G(hat, pom, l, r, bridge);
    },
  },
  tophat: {
    name: '신사 콧수염', build: () => {
      const black = mat(0x1a1a1a, { roughness: 0.5 });
      const tube = at(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 22), black), 0, 0.93, 0);
      const brim = at(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 26), black), 0, 0.68, 0);
      const band = at(new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.08, 22), mat(0xc92a2a)), 0, 0.73, 0);
      const brown = mat(0x4a2c17, { roughness: 0.8 });
      const ml = at(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 12, Math.PI), brown), 0.07, 0.24, 0.37, 0, 0, Math.PI);
      const mr = at(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 12, Math.PI), brown), -0.07, 0.24, 0.37, 0, 0, Math.PI);
      const mono = at(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 18), new THREE.MeshStandardMaterial({ color: 0xffd43b, metalness: 0.9, roughness: 0.2 })), -0.13, 0.37, 0.35);
      return G(tube, brim, band, ml, mr, mono);
    },
  },
  hero: {
    name: '슈퍼 망토', keepHat: true, cape: true, build: () => {
      const mask = at(new THREE.Mesh(new THREE.TorusGeometry(0.352, 0.045, 8, 32), mat(0x111111)), 0, 0.38, 0, Math.PI / 2);
      mask.scale.set(1, 1, 1.4);
      return G(mask);
    },
  },
};
export const COSTUME_KEYS = Object.keys(COSTUMES);

// 마디별 스프링 [단단함, 감쇠] — 윗마디는 적당히, 아랫마디는 흐물흐물
const JOINTS = {
  armL: { k: 620, d: 28, side: 1, lower: false }, armR: { k: 620, d: 28, side: -1, lower: false },
  foreL: { k: 240, d: 8.5, side: 1, lower: true }, foreR: { k: 240, d: 8.5, side: -1, lower: true },
  legL: { k: 820, d: 38, side: 1, lower: false }, legR: { k: 820, d: 38, side: -1, lower: false },
  shinL: { k: 430, d: 15, side: 1, lower: true }, shinR: { k: 430, d: 15, side: -1, lower: true },
};
const JKEYS = Object.keys(JOINTS);

export class Character {
  constructor(look = {}) {
    const o = this.look = Object.assign({
      skin: 0xffd6ae, top: 0x4dabf7, topDark: null, pants: 0x343a40, shoe: 0x2b2b2b, sole: 0xf5f5f5,
      hat: 'hair', hatColor: 0x3b2a20, hair: 0x3b2a20, hood: false, gold: false, eye: 0x3a2618,
    }, look);
    if (o.topDark == null) o.topDark = new THREE.Color(o.top).multiplyScalar(0.82).getHex();
    const M = (c, extra) => (o.gold ? goldMat : mat(c, extra));
    const cloth = { roughness: 0.88 }, skinOpt = { roughness: 0.55 };

    this.root = new THREE.Group();
    const torso = this.torso = new THREE.Group();
    torso.position.set(0, TORSO_Y, 0);
    this.root.add(torso);
    if (o.frog) this.buildFrogBody(torso, o, M);
    else {
      const lathe = (pts) => latheGeo(pts);
      const hoodie = new THREE.Mesh(lathe([[0.372, -0.17], [0.375, -0.1], [0.362, 0], [0.322, 0.1], [0.262, 0.2], [0.212, 0.28], [0.17, 0.34], [0.12, 0.38], [0, 0.41]]), M(o.top, cloth));
      const shorts = new THREE.Mesh(lathe([[0, -0.36], [0.12, -0.35], [0.22, -0.32], [0.29, -0.27], [0.335, -0.21], [0.355, -0.13]]), M(o.pants, cloth));
      torso.add(hoodie, shorts);
      if (o.hood) {
        const hood = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.07, 10, 22), M(o.topDark, cloth));
        hood.position.set(0, 0.34, -0.07); hood.rotation.x = Math.PI / 2 - 0.4;
        torso.add(hood);
        for (const s of [-1, 1]) {
          const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.15, 6), M(0xffffff));
          str.position.set(0.06 * s, 0.24, 0.235); str.rotation.x = -0.55;
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), M(0xffffff));
          tip.position.set(0.06 * s, 0.17, 0.276);
          torso.add(str, tip);
        }
        // 배 위 캥거루 주머니
        const pocket = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), M(o.topDark, cloth));
        pocket.position.set(0, -0.06, 0.37); pocket.scale.set(1.1, 0.55, 0.3);
        torso.add(pocket);
      } else {
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.032, 8, 20), M(o.topDark, cloth));
        collar.position.set(0, 0.37, 0); collar.rotation.x = Math.PI / 2;
        torso.add(collar);
      }
    }

    const head = this.head = new THREE.Group();
    head.position.set(0, 0.36, 0);
    torso.add(head);
    const face = this.face = {};
    if (o.frog) this.buildFrogHead(head, o, M);
    else {
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), M(o.skin, skinOpt));
      skull.position.y = 0.32;
      head.add(skull);
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), M(o.skin, skinOpt));
        ear.position.set(0.345 * s, 0.3, 0); ear.scale.z = 0.6;
        head.add(ear);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), M(new THREE.Color(o.skin).multiplyScalar(0.93).getHex(), skinOpt));
      nose.position.set(0, 0.29, 0.355);
      head.add(nose);
      face.eyes = [];
      face.brows = [];
      for (const s of [-1, 1]) {
        const eye = new THREE.Group();
        eye.position.set(0.13 * s, 0.37, 0.29);
        const white = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), M(0xffffff, { roughness: 0.25 }));
        white.scale.set(1, 1.15, 0.55);
        const iris = new THREE.Group();
        iris.position.z = 0.042;
        const irisM = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), M(o.eye, { roughness: 0.2 }));
        irisM.scale.z = 0.45;
        const shine = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), o.gold ? goldMat : new THREE.MeshBasicMaterial({ color: 0xffffff }));
        shine.position.set(0.022, 0.025, 0.03);
        iris.add(irisM, shine);
        eye.add(white, iris);
        head.add(eye);
        face.eyes.push({ g: eye, iris });
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.026, 0.03), M(o.hat === 'hair' || o.hat === 'pigtails' ? o.hair : 0x4a3426));
        brow.position.set(0.13 * s, 0.5, 0.31);
        head.add(brow);
        face.brows.push({ m: brow, s });
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), M(0xff9aa2, { roughness: 0.9 }));
        cheek.position.set(0.22 * s, 0.24, 0.27); cheek.scale.z = 0.45;
        head.add(cheek);
      }
      face.smile = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 8, 16, Math.PI), M(0x7a2e1f));
      face.smile.position.set(0, 0.215, 0.338); face.smile.rotation.z = Math.PI;
      face.oh = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 12), M(0x5c1a14));
      face.oh.position.set(0, 0.19, 0.33); face.oh.scale.set(0.9, 1.15, 0.5); face.oh.visible = false;
      head.add(face.smile, face.oh);
      this.buildHat(head, o, M);
      // 어질어질 별
      face.stars = new THREE.Group();
      face.stars.position.y = 0.82;
      for (let i = 0; i < 3; i++) {
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
        const a = (i / 3) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32);
        face.stars.add(st);
      }
      face.stars.visible = false;
      head.add(face.stars);
    }

    // 팔: 좁은 어깨 → 길고 가는 위팔 → 팔꿈치 → 아래팔 + 큰 벙어리장갑 손 (무릎 근처까지 닿음)
    const arm = (side) => {
      const up = new THREE.Group();
      up.position.set(0.2 * side, 0.26, 0);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), M(o.top, cloth));
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.26, 6, 12), M(o.top, cloth));
      sleeve.position.y = -0.19;
      up.add(shoulder, sleeve);
      const fore = new THREE.Group();
      fore.position.y = -0.38;
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.24, 6, 12), M(o.top, cloth));
      forearm.position.y = -0.15;
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.02, 6, 14), M(o.topDark, cloth));
      cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.3;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), M(o.skin, skinOpt));
      hand.position.y = -0.41; hand.scale.set(0.95, 1.3, 0.6);
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), M(o.skin, skinOpt));
      thumb.position.set(-0.065 * side, -0.37, 0.05);
      fore.add(forearm, cuff, hand, thumb);
      up.add(fore);
      torso.add(up);
      return [up, fore];
    };
    // 다리: 길고 가는 허벅지 → 무릎 → 정강이 + 크고 납작한 신발 (발바닥이 몸 중심 -0.9)
    const leg = (side) => {
      const th = new THREE.Group();
      th.position.set(0.13 * side, -0.25, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 6, 12), M(o.pants, cloth));
      thigh.position.y = -0.2;
      th.add(thigh);
      const shin = new THREE.Group();
      shin.position.y = -0.4;
      const shinM = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.3, 6, 12), M(o.pants, cloth));
      shinM.position.y = -0.2;
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.06, 12), M(0xffffff, cloth));
      sock.position.y = -0.39;
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.27, 6, 14), M(o.shoe, { roughness: 0.6 }));
      shoe.rotation.x = Math.PI / 2; shoe.scale.set(1.12, 1, 0.48); shoe.position.set(0, -0.445, 0.11);
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.116, 0.27, 6, 14), M(o.sole, { roughness: 0.7 }));
      sole.rotation.x = Math.PI / 2; sole.scale.set(1.12, 1, 0.12); sole.position.set(0, -0.487, 0.11);
      shin.add(shinM, sock, shoe, sole);
      th.add(shin);
      torso.add(th);
      return [th, shin];
    };
    const A = o.frog ? (sd) => this.frogArm(torso, sd, o, M) : arm, L = o.frog ? (sd) => this.frogLeg(torso, sd, o, M) : leg;
    [this.armL, this.foreL] = A(1); [this.armR, this.foreR] = A(-1);
    [this.legL, this.shinL] = L(1); [this.legR, this.shinR] = L(-1);
    this.root.traverse((m) => { if (m.isMesh && !(m.material instanceof THREE.MeshBasicMaterial)) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(this.root);

    // 래그돌 마디: anchor = 몸체 중심에서 본 관절 위치(마디 좌표)
    const C = RAPIER.ColliderDesc;
    const part = (key, pivot, parent, anchor, shape, density) => ({ key, pivot, parent, parentPivot: pivot.parent, anchor: new THREE.Vector3(...anchor), shape, density, restPos: pivot.position.clone() });
    this.parts = [
      part('torso', torso, null, [0, 0, 0], () => C.capsule(0.1, 0.3), 1.2),
      part('head', head, 'torso', [0, -0.32, 0], () => C.ball(0.34), 0.6),
      part('armL', this.armL, 'torso', [0, 0.19, 0], () => C.capsule(0.13, 0.07), 2.0),
      part('armR', this.armR, 'torso', [0, 0.19, 0], () => C.capsule(0.13, 0.07), 2.0),
      part('foreL', this.foreL, 'armL', [0, 0.26, 0], () => C.capsule(0.19, 0.08), 2.0),
      part('foreR', this.foreR, 'armR', [0, 0.26, 0], () => C.capsule(0.19, 0.08), 2.0),
      part('legL', this.legL, 'torso', [0, 0.2, 0], () => C.capsule(0.13, 0.08), 2.0),
      part('legR', this.legR, 'torso', [0, 0.2, 0], () => C.capsule(0.13, 0.08), 2.0),
      part('shinL', this.shinL, 'legL', [0, 0.25, 0], () => C.capsule(0.17, 0.09), 2.0),
      part('shinR', this.shinR, 'legR', [0, 0.25, 0], () => C.capsule(0.17, 0.09), 2.0),
    ];
    this.byKey = Object.fromEntries(this.parts.map((p) => [p.key, p]));
    this.rag = null;
    this.expr = 'happy'; this.exprT = 0; this.blinkT = rand(1, 4); this.dizzyT = 0;
    this.a = { t: rand(0, 10), phase: rand(0, 6), lean: 0, hx: 0, hxv: 0, hz: 0, hzv: 0, tjx: 0, tjxv: 0, tjz: 0, tjzv: 0, sq: 0, sqv: 0, prev: new THREE.Vector3(), init: false };
    this.sp = {};
    this.tg = {};
    for (const k of JKEYS) { this.sp[k] = { x: 0, z: 0, vx: 0, vz: 0 }; this.tg[k] = { x: 0, z: 0 }; }
  }

  // ── 개구리 겜브링 ──
  frogMats(o) {
    if (this.fm) return this.fm;
    const gold = o.gold ? goldMat : null;
    this.fm = {
      skinV: gold ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.02 }),
      skin: gold ?? mat(FROG.skin, { roughness: 0.42 }),
      spot: gold ?? mat(FROG.spot, { roughness: 0.5 }),
      pad: gold ?? mat(FROG.pad, { roughness: 0.5 }),
      belly: gold ?? mat(FROG.belly, { roughness: 0.6 }),
    };
    return this.fm;
  }
  buildFrogBody(torso, o, M) {
    const fm = this.frogMats(o), cG = new THREE.Color(FROG.skin), cB = new THREE.Color(FROG.belly);
    // 통통한 배 + 앞쪽 크림색 배
    const geo = paint(latheGeo([[0, -0.37], [0.15, -0.36], [0.27, -0.31], [0.345, -0.22], [0.378, -0.1], [0.372, 0.02], [0.342, 0.14], [0.29, 0.25], [0.22, 0.34], [0.12, 0.4], [0, 0.425]], 32), (x, y, z, c) => {
      const r = Math.hypot(x, z) || 1;
      const k = smooth(0.05, 0.45, z / r) * smooth(0.32, 0.12, y) * smooth(-0.4, -0.25, y);
      c.copy(cG).lerp(cB, k);
    });
    const body = new THREE.Mesh(geo, fm.skinV);
    torso.add(body);
    // 등 무늬
    for (const [x, y, z, r] of [[0.13, 0.13, -0.3, 0.06], [-0.15, 0.06, -0.31, 0.055], [0.02, -0.06, -0.34, 0.07], [0.2, -0.16, -0.28, 0.05], [-0.19, -0.2, -0.28, 0.06], [-0.04, 0.27, -0.2, 0.045]]) {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), fm.spot);
      sp.position.set(x, y, z); sp.scale.set(1, 0.85, 0.32);
      sp.quaternion.setFromUnitVectors(ZAX, _v1.set(x, 0, z).normalize());
      torso.add(sp);
    }
    // 겜브링 주황 스카프 + 매듭
    const scarfM = M(o.top, { roughness: 0.85 }), knotM = M(o.topDark, { roughness: 0.85 });
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.058, 10, 28), scarfM);
    scarf.position.set(0, 0.34, 0); scarf.rotation.x = Math.PI / 2 + 0.12;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), knotM);
    knot.position.set(0.09, 0.3, 0.19);
    torso.add(scarf, knot);
    for (const [rz, x] of [[0.35, 0.1], [-0.15, 0.05]]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.18, 0.03), scarfM);
      tail.geometry.translate(0, -0.09, 0);
      tail.position.set(x, 0.29, 0.21); tail.rotation.set(-0.25, 0, rz);
      torso.add(tail);
    }
  }
  buildFrogHead(head, o, M) {
    const fm = this.frogMats(o), face = this.face, cG = new THREE.Color(FROG.skin), cB = new THREE.Color(FROG.belly);
    // 넓적한 머리 (턱·목은 크림색)
    const R = 0.36, SX = 1.22, SY = 0.8, SZ = 1.02, CY = 0.24;
    const skullGeo = paint(new THREE.SphereGeometry(R, 36, 26), (x, y, z, c) => c.copy(cG).lerp(cB, smooth(-0.32, -0.62, y / R) * smooth(-0.35, 0.1, z / R)));
    const skull = new THREE.Mesh(skullGeo, fm.skinV);
    skull.position.y = CY; skull.scale.set(SX, SY, SZ);
    head.add(skull);
    // 머리 위로 툭 튀어나온 큰 눈
    face.eyes = []; face.brows = [];
    for (const s of [-1, 1]) {
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 16), fm.skin);
      lid.position.set(0.2 * s, 0.47, 0.1);
      head.add(lid);
      const eye = new THREE.Group();
      eye.position.set(0.2 * s, 0.5, 0.15);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 16), M(0xffffff, { roughness: 0.2 }));
      const iris = new THREE.Group();
      iris.position.set(0.012 * s, 0.01, 0.1);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), M(0x151515, { roughness: 0.15 }));
      pupil.scale.z = 0.5;
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), o.gold ? goldMat : new THREE.MeshBasicMaterial({ color: 0xffffff }));
      shine.position.set(0.025, 0.03, 0.035);
      iris.add(pupil, shine);
      eye.add(white, iris);
      head.add(eye);
      face.eyes.push({ g: eye, iris });
      // 개구리는 눈썹이 없어요 (표정 코드용 자리만)
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), M(FROG.spot));
      brow.visible = false; brow.position.set(0.2 * s, 0.6, 0.2);
      head.add(brow);
      face.brows.push({ m: brow, s });
      // 볼 터치 + 콧구멍
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M(FROG.cheek, { roughness: 0.9 }));
      cheek.position.set(0.3 * s, 0.255, 0.262); cheek.scale.set(1, 0.65, 0.35);
      cheek.quaternion.setFromUnitVectors(ZAX, _v1.set(0.6 * s, 0, 0.8).normalize());
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), M(FROG.mouth));
      nostril.position.set(0.065 * s, 0.31, 0.348);
      head.add(cheek, nostril);
    }
    // 얼굴을 가로지르는 큰 입 (입꼬리 살짝 위로)
    const ry = 0.13, k = Math.sqrt(1 - ((ry - CY) / (R * SY)) ** 2), ax = R * SX * k * 1.02, az = R * SZ * k * 1.02;
    const pts = [];
    for (let i = 0; i <= 16; i++) { const a = -1.15 + (2.3 * i) / 16; pts.push(new THREE.Vector3(ax * Math.sin(a), ry + 0.035 * (a / 1.15) ** 2, az * Math.cos(a))); }
    face.smile = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.016, 6, false), M(FROG.mouth));
    // 놀란 입: 쩍 벌어진 입 + 혀
    face.oh = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), M(0x5c1a14));
    hole.scale.set(1.7, 0.75, 0.4);
    const tg = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), M(0xff6b8a, { roughness: 0.6 }));
    tg.position.set(0, -0.035, 0.02); tg.scale.set(1.3, 0.5, 0.6);
    face.oh.add(hole, tg);
    face.oh.position.set(0, 0.12, 0.315); face.oh.visible = false;
    head.add(face.smile, face.oh);
    // 개굴개굴 목주머니
    face.sac = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), fm.belly);
    face.sac.position.set(0, 0.02, 0.21); face.sac.scale.setScalar(0.55);
    head.add(face.sac);
    // 겜브링 파란 모자 (거꾸로)
    const hc = o.hatColor ?? 0x2f80ed;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(hc, { roughness: 0.7 }));
    cap.position.set(0, 0.43, -0.13); cap.rotation.x = -0.3;
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.032, 24, 1, false, -Math.PI / 2, Math.PI), M(hc, { roughness: 0.7 }));
    visor.position.set(0, 0.45, -0.39); visor.rotation.set(-0.15, Math.PI, 0); visor.scale.z = 1.05;
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0xffffff));
    btn.position.set(0, 0.715, -0.22);
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.07, 18), M(0xffd43b));
    badge.position.set(0, 0.645, 0.03); badge.rotation.x = -0.75;
    head.add(cap, visor, btn, badge);
    this.hatParts = [cap, visor, btn, badge];
    // 어질어질 별
    face.stars = new THREE.Group();
    face.stars.position.y = 0.86;
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      const a = (i / 3) * Math.PI * 2;
      st.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
      face.stars.add(st);
    }
    face.stars.visible = false;
    head.add(face.stars);
    // 혀 (파리 잡을 때 쭉!) — 장면에 직접 붙여서 머리 밖으로 뻗어요
    const tGeo = new THREE.CylinderGeometry(0.03, 0.042, 1, 8, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const tMat = mat(0xff6b8a, { roughness: 0.45 });
    const tongue = new THREE.Mesh(tGeo, tMat), tip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), tMat);
    tongue.visible = tip.visible = false;
    scene.add(tongue, tip);
    this.tongue = { mesh: tongue, tip, t: -1, target: new THREE.Vector3(), mouth: new THREE.Vector3(0, 0.12, 0.32) };
    this.croakT = 0;
  }
  frogArm(torso, side, o) {
    const fm = this.frogMats(o);
    const up = new THREE.Group();
    up.position.set(0.2 * side, 0.26, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), fm.skin);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.26, 6, 12), fm.skin);
    upper.position.y = -0.19;
    up.add(shoulder, upper);
    const fore = new THREE.Group();
    fore.position.y = -0.38;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.047, 0.24, 6, 12), fm.skin);
    forearm.position.y = -0.15;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), fm.skin);
    palm.position.y = -0.33; palm.scale.set(1.05, 0.85, 0.6);
    fore.add(forearm, palm);
    // 쫙 벌린 손가락 4개 + 동글동글 빨판
    for (let i = 0; i < 4; i++) {
      const ang = (-0.75 + i * 0.5) * side;
      const dx = Math.sin(ang), dy = -Math.cos(ang);
      const fin = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.07, 4, 6), fm.skin);
      fin.position.set(dx * 0.07, -0.36 + dy * 0.05, 0.005); fin.rotation.z = ang;
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.027, 8, 6), fm.pad);
      pad.position.set(dx * 0.115, -0.36 + dy * 0.1, 0.005);
      fore.add(fin, pad);
    }
    up.add(fore);
    torso.add(up);
    return [up, fore];
  }
  frogLeg(torso, side, o) {
    const fm = this.frogMats(o);
    const th = new THREE.Group();
    th.position.set(0.13 * side, -0.25, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.28, 6, 12), fm.skin);
    thigh.position.y = -0.2;
    th.add(thigh);
    const shin = new THREE.Group();
    shin.position.y = -0.4;
    const shinM = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.3, 6, 12), fm.skin);
    shinM.position.y = -0.2;
    // 넓적한 물갈퀴 발 + 발가락 빨판
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.24, 6, 14), fm.pad);
    foot.rotation.x = Math.PI / 2; foot.scale.set(1.45, 1, 0.3); foot.position.set(0, -0.45, 0.12);
    shin.add(shinM, foot);
    for (const dx of [-0.11, 0, 0.11]) {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), fm.pad);
      toe.position.set(dx, -0.455, 0.34 - Math.abs(dx) * 0.3); toe.scale.y = 0.6;
      shin.add(toe);
    }
    th.add(shin);
    torso.add(th);
    return [th, shin];
  }
  // 개굴! (목주머니 두 번 부풀기)
  croak() { if (this.face.sac) this.croakT = 0.75; }
  // 혀를 쭉 뻗어서 pos를 낚아채기
  tongueTo(pos) {
    if (!this.tongue) return false;
    this.tongue.t = 0; this.tongue.target.copy(pos);
    return true;
  }

  buildHat(head, o, M) {
    const hc = o.hatColor;
    this.hatParts = [];
    if (o.hat === 'cap') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.378, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), M(hc, { roughness: 0.7 }));
      cap.position.set(0, 0.38, 0); cap.rotation.x = -0.12;
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.035, 24, 1, false, -Math.PI / 2, Math.PI), M(hc, { roughness: 0.7 }));
      visor.position.set(0, 0.42, 0.24); visor.scale.set(1, 1, 1.1); visor.rotation.x = 0.1;
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M(0xffffff));
      btn.position.set(0, 0.74, -0.04);
      const badge = new THREE.Mesh(new THREE.CircleGeometry(0.08, 18), M(0xffd43b));
      badge.position.set(0, 0.56, 0.33); badge.rotation.x = -0.35;
      head.add(cap, visor, btn, badge);
      this.hatParts.push(cap, visor, btn, badge);
    } else if (o.hat === 'beanie') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.385, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), M(hc, { roughness: 0.95 }));
      b.position.set(0, 0.35, 0);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.05, 8, 28), M(new THREE.Color(hc).multiplyScalar(0.8).getHex(), { roughness: 0.95 }));
      band.rotation.x = Math.PI / 2; band.position.y = 0.42;
      const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), M(0xffffff, { roughness: 1 }));
      pom.position.y = 0.76;
      head.add(b, band, pom);
      this.hatParts.push(b, band, pom);
    } else if (o.hat === 'hair' || o.hat === 'pigtails') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.378, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), M(o.hair, { roughness: 0.8 }));
      hair.position.set(0, 0.35, -0.02); hair.rotation.x = -0.25;
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), M(o.hair, { roughness: 0.8 }));
      fringe.position.set(0.09, 0.58, 0.22); fringe.scale.set(1.3, 0.45, 0.7);
      head.add(hair, fringe);
      if (o.hat === 'pigtails') for (const s of [-1, 1]) {
        const tail = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), M(o.hair, { roughness: 0.8 }));
        tail.position.set(0.38 * s, 0.4, -0.12); tail.scale.set(0.8, 1.2, 0.8);
        head.add(tail);
      }
    }
  }

  setExpr(e, dur = 0) {
    this.expr = e; this.exprT = dur;
    const shock = e === 'shock';
    this.face.smile.visible = !shock;
    this.face.oh.visible = shock;
    this.face.stars.visible = e === 'dizzy';
    for (const b of this.face.brows) { b.m.position.y = shock ? 0.54 : 0.5; b.m.rotation.z = shock ? -0.25 * b.s : e === 'dizzy' ? 0.3 * b.s : 0; }
  }

  // 매 화면 갱신: 깜빡임·표정
  update(dt) {
    const f = this.face;
    if (this.exprT > 0) { this.exprT -= dt; if (this.exprT <= 0) this.setExpr('happy'); }
    this.blinkT -= dt;
    let eyeY = this.expr === 'shock' ? 1.2 : 1;
    if (this.blinkT < 0) { eyeY = 0.12; if (this.blinkT < -0.12) this.blinkT = rand(1.8, 4.5); }
    const irisS = this.expr === 'shock' ? 0.7 : 1;
    for (const e of f.eyes) { e.g.scale.y = eyeY; e.iris.scale.setScalar(irisS); }
    if (f.stars.visible) f.stars.rotation.y += dt * 6;
    if (f.sac) {
      if (this.croakT > 0) {
        this.croakT -= dt;
        const t = 0.75 - this.croakT;
        const k = t < 0.32 ? Math.sin((Math.PI * t) / 0.32) : t > 0.38 ? Math.sin(Math.PI * Math.min(1, (t - 0.38) / 0.37)) : 0;
        f.sac.scale.setScalar(0.55 + k * 0.8);
      } else f.sac.scale.setScalar(0.55 + Math.sin(this.a.t * 5) * 0.035);
    }
    const tg = this.tongue;
    if (tg && tg.t >= 0) {
      tg.t += dt;
      const k = tg.t / 0.24;
      if (k >= 1 || !this.root.visible) { tg.t = -1; tg.mesh.visible = tg.tip.visible = false; }
      else {
        this.head.localToWorld(_v1.copy(tg.mouth));
        _v2.subVectors(tg.target, _v1);
        const full = _v2.length() || 1, len = Math.max(0.02, full * Math.sin(Math.PI * k));
        _v2.divideScalar(full);
        tg.mesh.visible = tg.tip.visible = true;
        tg.mesh.position.copy(_v1);
        tg.mesh.quaternion.setFromUnitVectors(ZAX, _v2);
        tg.mesh.scale.set(1, 1, len);
        tg.tip.position.copy(_v1).addScaledVector(_v2, len);
      }
    }
  }

  // 목표 각도 (x: 앞뒤 스윙, +면 뒤로 / z: 옆, +면 몸 왼쪽(+x)으로)
  T(k, x, z) { const t = this.tg[k]; t.x = x; t.z = z; }

  // st: { vel, grounded, mode, steer }
  animate(dt, st) {
    const a = this.a; a.t += dt;
    const v = st.vel, speed = Math.hypot(v.x, v.z);
    // 몸이 받은 속도 변화(내 몸 기준) → 팔다리·머리·몸통이 출렁
    if (!a.init) { a.prev.set(v.x, v.y, v.z); a.init = true; }
    const dv = _v1.set(v.x - a.prev.x, v.y - a.prev.y, v.z - a.prev.z);
    a.prev.set(v.x, v.y, v.z);
    this.root.getWorldQuaternion(_q1);
    dv.applyQuaternion(_q1.invert());
    dv.set(clamp(dv.x, -8, 8), clamp(dv.y, -8, 8), clamp(dv.z, -8, 8));
    const idt = 1 / Math.max(dt, 1e-3);
    a.hxv += ((clamp(-dv.z * idt * 0.012, -0.6, 0.6) - a.hx) * 90 - a.hxv * 9) * dt; a.hx += a.hxv * dt;
    a.hzv += ((clamp(dv.x * idt * 0.012, -0.6, 0.6) - a.hz) * 90 - a.hzv * 9) * dt; a.hz += a.hzv * dt;
    a.hx = clamp(a.hx, -0.8, 0.8); a.hz = clamp(a.hz, -0.8, 0.8);
    a.tjxv += -dv.z * 0.18; a.tjzv += dv.x * 0.18;

    const { torso, head } = this, t = a.t;
    const sw = Math.min(speed / 6, 1.6);
    let lean = 0, bob = 0, sway = 0, twist = 0, snap = false;
    const T = (k, x, z) => this.T(k, x, z);
    switch (st.mode) {
      case 'walk': {
        a.phase += speed * dt * 1.85;
        const ph = a.phase, s = Math.sin(ph), c = Math.cos(ph);
        const runF = clamp((speed - 6.5) / 3.5, 0, 1);
        sway = s * 0.12 * sw;                    // 뒤뚱뒤뚱
        twist = s * 0.17 * sw;
        // 다리: 허벅지 스윙 + 앞으로 나올 때 무릎 굽힘 (몸이 기우는 만큼 반대로)
        T('legL', s * 0.62 * sw, 0.06 - sway); T('legR', -s * 0.62 * sw, -0.06 - sway);
        T('shinL', Math.max(0, -c) * 1.05 * sw + 0.08, 0); T('shinR', Math.max(0, c) * 1.05 * sw + 0.08, 0);
        // 팔: 다리와 반대로 크게 휘적휘적, 뛸 때는 뒤로 펄럭
        const out = 0.24 + Math.abs(s) * 0.12 * sw + runF * 0.4;
        T('armL', -s * 0.85 * sw + runF * 0.45, out); T('armR', s * 0.85 * sw + runF * 0.45, -out);
        T('foreL', -0.25 - runF * 0.5 + s * 0.35 * sw, 0); T('foreR', -0.25 - runF * 0.5 - s * 0.35 * sw, 0);
        bob = Math.abs(s) * 0.075 * sw + Math.sin(t * 2.2) * 0.01;
        lean = Math.min(speed * 0.035, 0.32) + runF * 0.08;
        head.rotation.set(a.hx - lean * 0.4, -twist * 0.6, a.hz - sway * 0.8 + Math.sin(ph * 0.5) * 0.08 * sw);
        break;
      }
      case 'air': {
        // 허우적허우적
        T('armL', Math.sin(t * 9) * 0.7, 2.0 + Math.sin(t * 13) * 0.5); T('armR', -Math.sin(t * 9.5) * 0.7, -2.0 - Math.sin(t * 12) * 0.5);
        T('foreL', -0.4 + Math.sin(t * 15) * 0.9, 0); T('foreR', -0.4 + Math.sin(t * 14 + 1) * 0.9, 0);
        T('legL', Math.sin(t * 11) * 0.8, 0.15); T('legR', -Math.sin(t * 11) * 0.8, -0.15);
        T('shinL', 0.6 + Math.sin(t * 11 + 1) * 0.5, 0); T('shinR', 0.6 - Math.sin(t * 11 + 1) * 0.5, 0);
        head.rotation.set(a.hx - 0.2, 0, a.hz + Math.sin(t * 11) * 0.15);
        lean = 0.1;
        break;
      }
      case 'jet': {
        T('armL', 0.2, 1.15 + Math.sin(t * 9) * 0.15); T('armR', 0.2, -1.15 - Math.sin(t * 9) * 0.15);
        T('foreL', -0.4, 0.2); T('foreR', -0.4, -0.2);
        T('legL', 0.3 + Math.sin(t * 7) * 0.2, 0.1); T('legR', 0.3 - Math.sin(t * 7) * 0.2, -0.1);
        T('shinL', 0.5, 0); T('shinR', 0.5, 0);
        head.rotation.set(a.hx - 0.1, 0, a.hz);
        lean = Math.min(speed * 0.05, 0.5);
        break;
      }
      case 'swim': {
        const s1 = Math.sin(t * 6);
        T('armL', -1.6 + s1 * 1.3, 0.5); T('armR', -1.6 - s1 * 1.3, -0.5);
        T('foreL', -0.3 - Math.max(0, s1) * 0.6, 0); T('foreR', -0.3 - Math.max(0, -s1) * 0.6, 0);
        T('legL', Math.sin(t * 12) * 0.5, 0.1); T('legR', -Math.sin(t * 12) * 0.5, -0.1);
        T('shinL', 0.3 + Math.sin(t * 12 + 0.8) * 0.3, 0); T('shinR', 0.3 - Math.sin(t * 12 + 0.8) * 0.3, 0);
        head.rotation.set(-0.9, 0, Math.sin(t * 3) * 0.1);
        lean = 1.15;
        break;
      }
      case 'sit': {
        const sr = st.steer || 0;
        T('legL', -1.5, 0.1); T('legR', -1.5, -0.1);
        T('shinL', 1.45, 0); T('shinR', 1.45, 0);
        T('armL', -1.0, -0.15 + sr * 0.25); T('armR', -1.0, 0.15 + sr * 0.25);
        T('foreL', -0.55, 0); T('foreR', -0.55, 0);
        head.rotation.set(a.hx * 0.5, -sr * 0.3, a.hz * 0.5);
        break;
      }
      case 'cheer': {
        T('armL', 0, 2.6 + Math.sin(t * 14) * 0.3); T('armR', 0, -2.6 - Math.sin(t * 14) * 0.3);
        T('foreL', -0.2, 0.3 + Math.sin(t * 14 + 1) * 0.4); T('foreR', -0.2, -0.3 - Math.sin(t * 14 + 1) * 0.4);
        T('legL', 0, 0.12); T('legR', 0, -0.12);
        T('shinL', 0.1 + Math.abs(Math.sin(t * 9)) * 0.3, 0); T('shinR', 0.1 + Math.abs(Math.sin(t * 9)) * 0.3, 0);
        bob = Math.abs(Math.sin(t * 9)) * 0.22;
        head.rotation.set(-0.15, 0, Math.sin(t * 7) * 0.15);
        break;
      }
      case 'wave': {
        T('armL', 0, 0.28); T('armR', -0.2, -2.4);
        T('foreL', -0.15, 0); T('foreR', -0.1, Math.sin(t * 12) * 0.75);
        T('legL', 0, 0.02); T('legR', 0, -0.02);
        T('shinL', 0.05, 0); T('shinR', 0.05, 0);
        head.rotation.set(-0.08, 0, Math.sin(t * 4) * 0.1);
        bob = Math.sin(t * 2.2) * 0.012;
        sway = Math.sin(t * 6) * 0.04;
        break;
      }
      case 'superman': {
        T('armL', 0, Math.PI - 0.15); T('armR', 0, -Math.PI + 0.15);
        T('foreL', 0, 0); T('foreR', 0, 0);
        T('legL', 0.15 + Math.sin(t * 8) * 0.1, 0.05); T('legR', 0.15 - Math.sin(t * 8) * 0.1, -0.05);
        T('shinL', 0.2 + Math.sin(t * 8 + 1) * 0.2, 0); T('shinR', 0.2 - Math.sin(t * 8 + 1) * 0.2, 0);
        head.rotation.set(-0.3, 0, 0);
        break;
      }
      case 'aim': { // 벌룬건 겨누기
        T('armR', -1.45, -0.12); T('foreR', -0.15, 0);
        T('armL', 0.1, 0.35); T('foreL', -0.3, 0);
        T('legL', 0, 0.06); T('legR', 0, -0.06); T('shinL', 0.06, 0); T('shinR', 0.06, 0);
        head.rotation.set(a.hx, 0, a.hz);
        break;
      }
      case 'strain': { // 방귀 모으는 중: 엉거주춤 힘주기
        const sh = Math.sin(t * 55) * 0.035;
        T('legL', -0.55, 0.32); T('legR', -0.55, -0.32);
        T('shinL', 0.95, 0); T('shinR', 0.95, 0);
        T('armL', -0.5, 0.75); T('armR', -0.5, -0.75);
        T('foreL', -1.4, 0); T('foreR', -1.4, 0);
        lean = 0.35; bob = -0.13; sway = sh;
        head.rotation.set(0.2 + sh, 0, sh * 2);
        break;
      }
      case 'statue': {
        snap = true;
        T('armL', 0, 2.5); T('foreL', 0, 0.35);
        T('armR', -0.3, -0.5); T('foreR', -1.0, 0);
        T('legL', 0, 0.08); T('legR', 0, -0.08);
        T('shinL', 0, 0); T('shinR', 0, 0);
        head.rotation.set(-0.1, 0, 0);
        break;
      }
      default: { // idle: 숨쉬며 살짝 흔들흔들
        const br = Math.sin(t * 2);
        T('legL', 0, 0.06); T('legR', 0, -0.06);
        T('shinL', 0.06, 0); T('shinR', 0.06, 0);
        T('armL', br * 0.03, 0.3 + br * 0.03); T('armR', -br * 0.03, -0.3 - br * 0.03);
        T('foreL', -0.12, -0.08); T('foreR', -0.12, 0.08);
        head.rotation.set(a.hx, Math.sin(t * 0.7) * 0.15, a.hz);
        bob = Math.sin(t * 2.2) * 0.012;
        sway = Math.sin(t * 1.1) * 0.025;
      }
    }

    // 스프링 (잘게 나눠 안정적으로)
    const sp = this.sp, tg = this.tg;
    if (snap) {
      for (const k of JKEYS) { const s = sp[k]; s.x = tg[k].x; s.z = tg[k].z; s.vx = s.vz = 0; }
    } else {
      for (const k of JKEYS) {
        const J = JOINTS[k], s = sp[k], g = J.lower ? 0.6 : 0.32;
        // 몸이 앞으로 출발하면 팔다리는 뒤로, 옆으로 가면 반대쪽으로, 위아래 충격엔 펄럭
        s.vx += dv.z * g;
        s.vz += -dv.x * g - dv.y * 0.22 * J.side * Math.sin(s.z * J.side);
      }
      const n = Math.min(8, Math.ceil(dt * 120)), h = dt / n;
      for (let i = 0; i < n; i++) {
        for (const k of JKEYS) {
          const J = JOINTS[k], s = sp[k], g = tg[k];
          s.vx += (J.k * (g.x - s.x) - J.d * s.vx) * h; s.x += s.vx * h;
          s.vz += (J.k * (g.z - s.z) - J.d * s.vz) * h; s.z += s.vz * h;
        }
        a.tjxv += (-160 * a.tjx - 9 * a.tjxv) * h; a.tjx += a.tjxv * h;
        a.tjzv += (-160 * a.tjz - 9 * a.tjzv) * h; a.tjz += a.tjzv * h;
      }
      for (const k of JKEYS) { const s = sp[k]; s.x = clamp(s.x, -3.4, 3.4); s.z = clamp(s.z, -3.4, 3.4); }
      a.tjx = clamp(a.tjx, -0.5, 0.5); a.tjz = clamp(a.tjz, -0.5, 0.5);
    }
    for (const k of JKEYS) this[k].rotation.set(sp[k].x, 0, sp[k].z);

    a.lean = lerp(a.lean, lean, 1 - Math.exp(-8 * dt));
    torso.rotation.set(a.lean + (snap ? 0 : a.tjx), twist, sway + (snap ? 0 : a.tjz) - a.hz * 0.3);
    torso.position.y = TORSO_Y + bob;
    a.sqv += (-a.sq * 220 - a.sqv * 11) * dt; a.sq += a.sqv * dt;
    this.root.scale.set(1 - a.sq * 0.5, 1 + a.sq, 1 - a.sq * 0.5);
    if (this.cape) this.flapCape(dt, speed + Math.abs(v.y) * 0.5);
  }
  squash(amount) { this.a.sq = amount; this.a.sqv = 0; }

  // 옷 갈아입기 (간이 화장실)
  setCostume(key) {
    const def = COSTUMES[key] ?? COSTUMES.cap;
    if (this.acc) { this.head.remove(this.acc); this.acc = null; }
    if (this.cape) { this.torso.remove(this.cape); this.cape = null; }
    const keep = key === 'cap' || !!def.keepHat;
    for (const m of this.hatParts ?? []) m.visible = keep;
    if (def.build) {
      this.acc = sh(def.build());
      if (this.look.frog) this.acc.position.set(0, 0.03, -0.1); // 큰 눈 뒤로
      this.head.add(this.acc);
    }
    if (def.cape) {
      const geo = new THREE.PlaneGeometry(0.66, 1.0, 4, 6).translate(0, -0.5, 0);
      this.cape = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe03131, roughness: 0.7, side: THREE.DoubleSide }));
      this.cape.position.set(0, 0.36, -0.3);
      this.cape.rotation.x = 0.2;
      this.cape.castShadow = true;
      this.torso.add(this.cape);
    }
    this.costume = key;
  }
  flapCape(dt, speed) {
    const want = 0.18 + Math.min(speed * 0.1, 1.25) + Math.sin(this.a.t * 15) * 0.07 * Math.min(speed, 5) / 5;
    this.cape.rotation.x += (want - this.cape.rotation.x) * Math.min(1, dt * 10);
  }

  // ── 래그돌 (10마디) ──
  startRagdoll(baseVel, spin) {
    if (this.rag) return;
    this.root.scale.copy(ONE);
    this.root.updateMatrixWorld(true);
    const bodies = {};
    for (const p of this.parts) {
      p.pivot.getWorldPosition(_v1);
      p.pivot.getWorldQuaternion(_q1);
      _v1.sub(_v2.copy(p.anchor).applyQuaternion(_q1));
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(_v1.x, _v1.y, _v1.z).setRotation(rq(_q1))
        .setLinvel(baseVel.x, baseVel.y, baseVel.z).setLinearDamping(0.05)
        .setAngularDamping(p.key === 'torso' ? 0.6 : 0.3).setCcdEnabled(true));
      world.createCollider(p.shape().setDensity(p.density).setFriction(0.8).setRestitution(0.25).setCollisionGroups(GROUPS.ragdoll), b);
      bodies[p.key] = b;
    }
    // 관절: 부모 몸체 기준 = 부모 anchor + 자식 피벗 위치, 자식 몸체 기준 = 자식 anchor
    for (const p of this.parts) {
      if (!p.parent) continue;
      const a1 = _v1.copy(this.byKey[p.parent].anchor).add(p.restPos), a2 = p.anchor;
      world.createImpulseJoint(RAPIER.JointData.spherical({ x: a1.x, y: a1.y, z: a1.z }, { x: a2.x, y: a2.y, z: a2.z }), bodies[p.parent], bodies[p.key], true);
    }
    if (spin) bodies.torso.setAngvel({ x: spin.x, y: spin.y, z: spin.z }, true);
    for (const p of this.parts) if (p.key !== 'torso') scene.attach(p.pivot);
    scene.attach(this.torso);
    this.rag = { bodies, t: 0, still: 0 };
    this.setExpr('shock');
  }
  torsoBody() { return this.rag ? this.rag.bodies.torso : null; }
  syncRagdoll() {
    for (const p of this.parts) {
      const b = this.rag.bodies[p.key], t = b.translation(), r = b.rotation();
      p.pivot.quaternion.set(r.x, r.y, r.z, r.w);
      p.pivot.position.set(t.x, t.y, t.z).add(_v1.copy(p.anchor).applyQuaternion(p.pivot.quaternion));
    }
  }
  // 래그돌이 멈췄는지 (멈추면 true)
  ragStep(dt) {
    const r = this.rag; r.t += dt;
    const lv = r.bodies.torso.linvel(), sp = Math.hypot(lv.x, lv.y, lv.z);
    r.still = r.t > 1.3 && sp < 1.6 ? r.still + dt : 0;
    return r.still > 0.45 || r.t > 9;
  }
  // 물에 뜨게
  buoyancy(dt, waterAt) {
    if (!this.rag) return false;
    let wet = false;
    for (const k in this.rag.bodies) {
      const b = this.rag.bodies[k], t = b.translation(), w = waterAt(t.x, t.z);
      if (!w || t.y > w.surface) continue;
      wet = true;
      const depth = w.surface - t.y, m = b.mass(), v = b.linvel();
      const up = m * 30 * Math.min(depth / 0.45, 1.2) * dt;
      b.applyImpulse({ x: -v.x * m * 1.6 * dt, y: up - v.y * m * 2.2 * dt, z: -v.z * m * 1.6 * dt }, true);
    }
    return wet;
  }
  stopRagdoll() {
    const t = this.rag.bodies.torso.translation(), r = this.rag.bodies.torso.rotation();
    _v1.set(0, 0, 1).applyQuaternion(_q1.set(r.x, r.y, r.z, r.w)); _v1.y = 0;
    const facing = _v1.lengthSq() > 0.02 ? Math.atan2(_v1.x, _v1.z) : null;
    for (const k in this.rag.bodies) world.removeRigidBody(this.rag.bodies[k]);
    this.rag = null;
    this.restorePose();
    return { pos: new THREE.Vector3(t.x, t.y, t.z), facing };
  }
  restorePose() {
    for (const p of this.parts) {
      p.parentPivot.add(p.pivot);
      p.pivot.position.copy(p.restPos);
      p.pivot.rotation.set(0, 0, 0);
      p.pivot.scale.copy(ONE);
    }
    for (const k of JKEYS) { const s = this.sp[k]; s.x = s.z = s.vx = s.vz = 0; }
    const a = this.a;
    a.tjx = a.tjxv = a.tjz = a.tjzv = 0; a.init = false;
    this.root.quaternion.identity();
  }
  headWorld(target) { return this.head.getWorldPosition(target); }
}

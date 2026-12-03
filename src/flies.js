// 파리 떼 🪰: 쓰레기통·화장실·변기 근처를 윙윙~ 머리를 갖다 대면 호로록! 냠
import { THREE, scene, game, rand } from './core.js';
import { sfx } from './audio.js';
import { sparkles, wordPop, toast } from './fx.js';
import { emit } from './events.js';

const RESPAWN = 20;
const _v = new THREE.Vector3(), _h = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

export function createFlies(town, player) {
  // 파리 떼 위치
  const spots = [];
  for (const x of [-17.5, 3.5, 24.5]) spots.push([x, 1.5, -22.6, 3]);   // 거리 쓰레기통
  for (const x of [-24, -6, 12, 26]) spots.push([x, 2.1, -38.2, 4]);    // 뒷골목 큰 쓰레기통
  for (const l of town.loos) spots.push([l.front.x, 1.7, l.front.z, 3]); // 간이 화장실
  spots.push([town.toilet.x, town.toilet.rimY + 1.3, town.toilet.z, 6]);  // 대왕 변기
  spots.push([town.pipeOut.x, 1.6, town.pipeOut.z + 3.5, 4]);            // 하수구 출구

  const flies = [];
  for (const [x, y, z, n] of spots) {
    for (let i = 0; i < n; i++) {
      flies.push({
        home: new THREE.Vector3(x, y, z), pos: new THREE.Vector3(x, y, z),
        r: rand(0.5, 1.1), sp: rand(1.6, 3.2) * (Math.random() < 0.5 ? -1 : 1), ph: rand(0, 6.28), bob: rand(0, 6.28),
        dead: 0,
      });
    }
  }
  const N = flies.length;
  const bodyGeo = new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.85, 1.35);
  const wingGeo = (() => {
    const w = new THREE.PlaneGeometry(0.16, 0.09).translate(0.08, 0, 0).rotateX(-Math.PI / 2);
    const w2 = w.clone().scale(-1, 1, 1);
    const g = new THREE.BufferGeometry();
    const a = w.attributes.position.array, b = w2.attributes.position.array;
    const pos = new Float32Array(a.length + b.length); pos.set(a); pos.set(b, a.length);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const ia = w.index.array, idx = [...ia, ...Array.from(ia, (i) => i + 4)];
    g.setIndex(idx); g.translate(0, 0.06, 0);
    return g;
  })();
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.4, metalness: 0.2 }), N);
  const wings = new THREE.InstancedMesh(wingGeo, new THREE.MeshBasicMaterial({ color: 0xd0ebff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }), N);
  for (const m of [bodies, wings]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }

  let buzzT = 0;
  const api = {
    list: flies,
    eaten: 0,
    step(dt) {
      buzzT -= dt;
      const can = ['walk', 'swim', 'ragdoll', 'kart'].includes(player.mode);
      if (can) player.char.headWorld(_h);
      let nearest = 1e9;
      for (const f of flies) {
        if (f.dead > 0) { f.dead -= dt; continue; }
        if (!can) continue;
        const d2 = f.pos.distanceToSquared(_h);
        nearest = Math.min(nearest, d2);
        if (d2 < (player.char.tongue ? 2.9 : 1.0)) { // 혀로 쭉~ 호로록!
          player.char.tongueTo?.(f.pos);
          f.dead = RESPAWN;
          game.flies = (game.flies ?? 0) + 1;
          api.eaten = game.flies;
          sfx.slurp();
          sparkles(f.pos, 6, 0xc0eb75, 2);
          wordPop(Math.random() < 0.25 ? '냠냠!' : '호로록!', _v.copy(_h).setY(_h.y + 0.7), '#d8f5a2', 0.6);
          if (game.flies === 1) toast('🪰 혀로 쭉~ <b>호로록!</b> 개구리 겜브링이 파리를 먹었어요 <small>(쓰레기통·화장실 근처에 많아요)</small>', 3000);
          emit('fly', game.flies);
        }
      }
      if (nearest < 16 && buzzT <= 0) { sfx.buzz(); buzzT = 1.1; }
    },
    frame(dt) {
      const t = performance.now() / 1000;
      for (let i = 0; i < N; i++) {
        const f = flies[i];
        if (f.dead > 0) { _m.makeScale(0, 0, 0); bodies.setMatrixAt(i, _m); wings.setMatrixAt(i, _m); continue; }
        const a = f.ph + t * f.sp;
        const r = f.r * (1 + Math.sin(t * 2.3 + f.bob) * 0.25);
        f.pos.set(
          f.home.x + Math.cos(a) * r + Math.sin(t * 7.1 + f.bob) * 0.06,
          f.home.y + Math.sin(t * 3.1 + f.bob) * 0.35 + Math.sin(t * 11 + f.ph) * 0.04,
          f.home.z + Math.sin(a) * r + Math.cos(t * 6.3 + f.bob) * 0.06,
        );
        _e.set(0, a + (f.sp > 0 ? 0 : Math.PI), 0);
        _q.setFromEuler(_e);
        _s.set(1, 1, 1);
        _m.compose(f.pos, _q, _s);
        bodies.setMatrixAt(i, _m);
        _s.set(Math.abs(Math.sin(t * 60 + i)) * 0.85 + 0.25, 1, 1); // 날갯짓
        _m.compose(f.pos, _q, _s);
        wings.setMatrixAt(i, _m);
      }
      bodies.instanceMatrix.needsUpdate = true;
      wings.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}

// 바다 상어 🦈: 바다 깊은 곳에서 어슬렁거리다가, 오래 헤엄치고 있으면 슬금슬금 다가와서 꿀꺽! → 바닷가로 퉤!
import { THREE, scene, game, rand, clamp, lerpAngle } from './core.js';
import { waterAt, heightAt } from './town.js';
import { sfx } from './audio.js';
import { splash, bubbles, wordPop, popup, toast } from './fx.js';
import { emit } from './events.js';

const HOME = { x: -4, z: -80 }, RX = 20, RZ = 11; // 순찰 타원
const DEEP_Z = -63;  // 이보다 바다 쪽이면 상어 구역
const Y = -1.25;     // 헤엄 깊이 (지느러미만 물 위로)
const SURF = -0.4;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

function finGeo(w, h, back, depth) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.quadraticCurveTo(-w * 0.15, h * 0.6, -back, h);
  s.quadraticCurveTo(w * 0.2, h * 0.35, w / 2, 0);
  s.lineTo(-w / 2, 0);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -depth / 2).rotateY(-Math.PI / 2);
}

function buildShark() {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const grey = new THREE.MeshStandardMaterial({ color: 0x61768b, roughness: 0.42 });
  const finM = new THREE.MeshStandardMaterial({ color: 0x55697d, roughness: 0.45, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.3 });
  const mouthM = new THREE.MeshStandardMaterial({ color: 0x8a1c2b, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), grey); body.scale.set(0.8, 0.68, 2.5);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), white); belly.scale.set(0.72, 0.5, 2.2); belly.position.set(0, -0.22, 0.12);
  const dorsal = new THREE.Mesh(finGeo(1.05, 1.25, 0.8, 0.12), finM); dorsal.position.set(0, 0.52, -0.05);
  g.add(body, belly, dorsal);
  for (const s of [-1, 1]) {
    const pec = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.25, 10), finM);
    pec.scale.set(1, 1, 0.16); pec.position.set(0.82 * s, -0.32, 0.45); pec.rotation.set(-0.5, 0, -s * 1.95);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), dark); eye.position.set(0.47 * s, 0.2, 1.62);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), white); glint.position.set(0.53 * s, 0.25, 1.68);
    g.add(pec, eye, glint);
    for (let i = 0; i < 3; i++) { const gill = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.34, 0.04), dark); gill.position.set(0.74 * s, 0.0, 1.0 - i * 0.17); gill.rotation.z = s * 0.25; g.add(gill); }
  }
  // 입: 아래턱이 쩍 벌어져요
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mouthM);
  mouth.scale.set(1, 0.5, 0.9); mouth.rotation.x = Math.PI; mouth.position.set(0, -0.26, 1.85);
  g.add(mouth);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.3, 1.25);
  const jawMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white);
  jawMesh.scale.set(0.62, 0.28, 0.95); jawMesh.position.set(0, 0.04, 0.38);
  jaw.add(jawMesh);
  const toothGeo = new THREE.ConeGeometry(0.055, 0.17, 5);
  for (let i = 0; i < 11; i++) {
    const a = (i / 10 - 0.5) * 2.5, x = Math.sin(a) * 0.48, z = Math.cos(a) * 0.62 + 0.25;
    const up = new THREE.Mesh(toothGeo, white); up.rotation.x = Math.PI; up.position.set(x, -0.34, z + 1.18); g.add(up);
    const lo = new THREE.Mesh(toothGeo, white); lo.position.set(x * 0.92, 0.08, z * 0.92 + 0.02); jaw.add(lo);
  }
  g.add(jaw);
  // 꼬리 (흔들흔들)
  const tail = new THREE.Group(); tail.position.set(0, 0.05, -2.15);
  const stem = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.1, 12).rotateX(-Math.PI / 2), grey); stem.position.z = -0.4;
  const top = new THREE.Mesh(finGeo(0.7, 1.35, 0.95, 0.1), finM); top.position.set(0, 0, -0.8);
  const bot = new THREE.Mesh(finGeo(0.55, 0.85, 0.55, 0.1), finM); bot.scale.y = -1; bot.position.set(0, 0, -0.8);
  tail.add(stem, top, bot);
  g.add(tail);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { g, jaw, tail };
}

export function createShark(player, npcs) {
  const S = buildShark();
  scene.add(S.g);
  const st = {
    mode: 'patrol', a: rand(0, 6.28), pos: new THREE.Vector3(HOME.x + RX, Y, HOME.z), head: 0, speed: 3, t: 0,
    sense: 0, victim: null, cool: 4, dunT: 0, jaw: 0, swim: 0, lunge: 0, warned: false, carry: null,
  };
  S.g.position.copy(st.pos);
  const deepAt = (x, z) => z < DEEP_Z + 0.5 && heightAt(x, z) < Y - 0.9 && Math.abs(x) < 98 && z > -103;

  // 헤엄치는 사람 찾기 (겜브링 or 바다에 빠진 주민)
  function swimmerPos(v, out) {
    if (v.kind === 'player') {
      if (player.mode !== 'swim' && !(player.mode === 'ragdoll' && player.wasWet)) return null;
      player.center(out);
    } else {
      const n = v.npc;
      if (n.gone || !n.char.rag || n.wetT <= 0.3 || n.floating) return null;
      out.copy(n.char.torsoBody().translation());
    }
    const w = waterAt(out.x, out.z);
    if (!w || w.kind !== 'sea' || out.y > SURF + 1.2 || !deepAt(out.x, out.z)) return null;
    return out;
  }
  const candidates = () => [{ kind: 'player' }, ...npcs.list.filter((n) => n.char.rag && n.wetT > 0.3).map((npc) => ({ kind: 'npc', npc }))];

  function moveToward(tx, tz, speed, turn, dt) {
    const want = Math.atan2(tx - st.pos.x, tz - st.pos.z);
    st.head = lerpAngle(st.head, want, 1 - Math.exp(-turn * dt));
    st.speed += (speed - st.speed) * Math.min(1, dt * 2.5);
    const nx = st.pos.x + Math.sin(st.head) * st.speed * dt, nz = st.pos.z + Math.cos(st.head) * st.speed * dt;
    if (deepAt(nx, nz)) { st.pos.x = nx; st.pos.z = nz; }
    else if (deepAt(nx, st.pos.z)) st.pos.x = nx;
    else if (deepAt(st.pos.x, nz)) st.pos.z = nz;
    else st.head += dt * 2.5; // 얕은 곳이면 방향 틀기
  }

  function chomp(v) {
    st.mode = 'lunge'; st.t = 0; st.carry = v;
    sfx.chomp(); sfx.bigSplash();
    _v.set(st.pos.x + Math.sin(st.head) * 2, SURF, st.pos.z + Math.cos(st.head) * 2);
    splash(_v, 50, 1.6);
    _v.y = 1.6;
    wordPop('꿀꺽!', _v, '#ffe3e3', 1.0);
    if (v.kind === 'player') {
      player.goAway(_v.set(st.pos.x, SURF, st.pos.z), 'shark');
      popup('으악 상어한테 먹혔다!!', '#ff8787');
      player.shake = Math.max(player.shake ?? 0, 0.8);
    } else {
      v.npc.say('으아아악!!', 1.2);
      v.npc.vanish();
    }
  }

  function spit() {
    const v = st.carry; st.carry = null;
    // 바닷가 쪽으로 퉤!
    const mx = st.pos.x + Math.sin(st.head) * 2.2, mz = st.pos.z + Math.cos(st.head) * 2.2;
    const out = new THREE.Vector3(mx, 0.6, mz);
    const toBeach = clamp((-52 - mz) / 1.25, 8, 17);
    const vel = new THREE.Vector3(clamp(-mx * 0.05, -2, 2) + rand(-1.5, 1.5), 13, toBeach);
    sfx.whoosh(); sfx.splash();
    splash(_v.set(mx, SURF, mz), 30, 1.2);
    wordPop('퉤!', _v.set(mx, 2.2, mz), '#ffffff', 1.0);
    if (v.kind === 'player') {
      if (player.mode === 'away' && player.awayWhy === 'shark') {
        player.comeBack(out, { rag: true, vel, line: '퉤! 맛없대요…', flight: 'shark' });
        toast('🦈 <b>상어한테 꿀꺽!</b> …했는데 맛없다고 뱉었어요 😂', 3200);
      }
    } else v.npc.appear(out, vel);
    emit('sharkEat', { who: v.kind, npc: v.npc });
    st.mode = 'cool'; st.t = 0; st.cool = 9; st.sense = 0; st.warned = false;
  }

  return {
    get mode() { return st.mode; },
    get pos() { return st.pos; },
    step(dt) {
      st.t += dt; st.cool -= dt;
      const vp = _v2;
      switch (st.mode) {
        case 'patrol':
        case 'cool': {
          st.a += dt * 0.16;
          moveToward(HOME.x + Math.cos(st.a) * RX, HOME.z + Math.sin(st.a) * RZ, st.mode === 'cool' ? 2.6 : 3.4, 1.4, dt);
          if (st.mode === 'cool' && st.cool <= 0) st.mode = 'patrol';
          if (st.mode !== 'patrol' || !game.started) break;
          // 헤엄치는 사람 감지
          let best = null, bd = 1e9;
          for (const v of candidates()) {
            if (!swimmerPos(v, vp)) continue;
            const d = Math.hypot(vp.x - st.pos.x, vp.z - st.pos.z);
            if (d < bd) { bd = d; best = v; }
          }
          st.sense = best ? st.sense + dt : Math.max(0, st.sense - dt * 2);
          if (best && st.sense > 2.5) {
            st.mode = 'hunt'; st.t = 0; st.victim = best; st.dunT = 0;
            if (best.kind === 'player' && !st.warned) { st.warned = true; toast('🦈 <b>상어다!!</b> 빨리 바닷가로 헤엄쳐요! <small>(Shift 빠르게 · Space 점프)</small>', 3000); }
          }
          break;
        }
        case 'hunt': {
          const v = st.victim;
          if (!swimmerPos(v, vp)) { st.mode = 'cool'; st.t = 0; st.cool = 3; st.sense = 0; if (v.kind === 'player' && player.mode === 'walk') popup('휴~ 살았다!', '#a5d8ff'); break; }
          const d = Math.hypot(vp.x - st.pos.x, vp.z - st.pos.z);
          // 둥… 둥… (가까울수록 빨라져요)
          st.dunT -= dt;
          if (st.dunT <= 0 && v.kind === 'player') { sfx.shark(); st.dunT = clamp(d / 14, 0.35, 1.3); }
          moveToward(vp.x, vp.z, Math.min(4.6 + st.t * 1.1, 8.2), 3.2, dt);
          st.jaw += ((d < 6 ? 1 : 0) - st.jaw) * Math.min(1, dt * 6);
          // 입이 사람한테 닿으면 꿀꺽
          const mx = st.pos.x + Math.sin(st.head) * 2.1, mz = st.pos.z + Math.cos(st.head) * 2.1;
          if (Math.hypot(vp.x - mx, vp.z - mz) < 1.5 || d < 1.6) chomp(v);
          else if (st.t > 22) { st.mode = 'cool'; st.cool = 6; }
          break;
        }
        case 'lunge': { // 물 위로 뛰어올라 덥석
          const k = clamp(st.t / 0.75, 0, 1);
          st.jaw = k < 0.35 ? 1 : Math.max(0, 1 - (k - 0.35) * 5);
          st.pos.x += Math.sin(st.head) * 3 * dt; st.pos.z += Math.cos(st.head) * 3 * dt;
          if (player.mode === 'away' && player.awayWhy === 'shark' && st.carry?.kind === 'player') player.awayPos.set(st.pos.x, 0.5, st.pos.z);
          if (k >= 1) { st.mode = 'carry'; st.t = 0; splash(_v.set(st.pos.x, SURF, st.pos.z), 36, 1.3); sfx.splash(); }
          break;
        }
        case 'carry': { // 우물우물… 바닷가 쪽으로 가서 퉤
          if (st.carry?.kind === 'player' && !(player.mode === 'away' && player.awayWhy === 'shark')) { st.carry = null; st.mode = 'cool'; st.cool = 6; break; }
          moveToward(st.pos.x, -66, 6.5, 3, dt);
          st.jaw = Math.max(0, Math.sin(st.t * 14)) * 0.25;
          if (st.carry?.kind === 'player') player.awayPos.set(st.pos.x, 0.5, st.pos.z);
          if (Math.random() < dt * 6) bubbles(_v.set(st.pos.x, SURF - 0.3, st.pos.z), 3);
          if (st.t > 1.3 || st.pos.z > -67) spit();
          break;
        }
      }
    },
    frame(dt) {
      const time = performance.now() / 1000;
      st.swim += dt * (2 + st.speed * 0.9);
      let y = Y, pitch = 0;
      if (st.mode === 'lunge') {
        const k = clamp(st.t / 0.75, 0, 1);
        y = Y + Math.sin(k * Math.PI) * 2.6;
        pitch = -0.9 + k * 1.6;
      } else y += Math.sin(time * 1.3) * 0.08;
      if (st.mode === 'hunt') y += 0.12;
      S.g.position.set(st.pos.x, y, st.pos.z);
      S.g.rotation.y = st.head;
      S.g.rotation.x = pitch;
      S.g.rotation.z = Math.sin(st.swim * 0.5) * 0.05;
      S.tail.rotation.y = Math.sin(st.swim) * (0.35 + st.speed * 0.03);
      S.jaw.rotation.x = st.jaw * 0.75;
      // 지느러미가 물을 가르며 물보라
      if (st.speed > 4 && Math.random() < dt * st.speed * 1.2) splash(_v.set(st.pos.x + Math.sin(st.head) * 0.4, SURF + 0.05, st.pos.z + Math.cos(st.head) * 0.4), 2, 0.3);
    },
  };
}

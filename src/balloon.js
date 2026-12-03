// 벌룬건: 풍선을 쏴서 붙이면 주민·자동차·공·악어·카트가 둥실둥실~ (풍선이 터지면 쿵!)
import { THREE, RAPIER, world, scene, camera, game, G, groups, rand, pick, clamp } from './core.js';
import { balloonGunMesh, heightAt } from './town.js';
import { sfx } from './audio.js';
import { puff, sparkles, toast, popup, confetti } from './fx.js';
import { on, emit } from './events.js';

const COLORS = [0xff6b6b, 0xffd43b, 0x4dabf7, 0x69db7c, 0xda77f2, 0xff922b, 0xf06595, 0x20c997];
const Q_SHOOT = groups(G.PLAYER | G.PROPS, G.WORLD | G.PROPS | G.NPC | G.KART | G.RAGDOLL);
const LIFE = 20, MAX_BALLOONS = 40;
const balloonGeo = new THREE.SphereGeometry(0.45, 18, 14);
const knotGeo = new THREE.ConeGeometry(0.08, 0.14, 8);
const mats = new Map();
const bMat = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.22, metalness: 0.05 })); return mats.get(c); };
const lineMat = new THREE.LineBasicMaterial({ color: 0xf8f9fa });
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3();

function makeBalloonMesh(color) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(balloonGeo, bMat(color)); b.scale.set(1, 1.2, 1); b.castShadow = true;
  const k = new THREE.Mesh(knotGeo, bMat(color)); k.position.y = -0.58; k.rotation.x = Math.PI;
  g.add(b, k);
  scene.add(g);
  return g;
}

export function createBalloons(town, player, cars, npcs) {
  const gun = balloonGunMesh();
  gun.visible = false; gun.scale.setScalar(0.8);
  gun.position.set(0, -0.44, 0.06); gun.rotation.set(Math.PI / 2, 0, 0);
  player.char.foreR.add(gun);

  const targets = new Map(); // key → target
  const shots = [], free = [];
  let cd = 0, count = 0;
  const dynByBody = new Map(town.dynamics.map((d) => [d.body.handle, d]));
  const ballBodies = new Set(town.instanced.flatMap((it) => it.bodies.map((b) => b.handle)));

  function resolve(body) {
    if (!body) return null;
    const h = body.handle;
    const car = cars.byBody.get(h);
    if (car) return { key: 'car' + h, kind: 'car', car, body, needed: car.barrel ? 1 : car.def.size > 1.3 ? 5 : 3, top: car.def.roofY };
    for (const n of npcs.list) {
      if (n.body.handle === h || (n.char.rag && Object.values(n.char.rag.bodies).some((b) => b.handle === h))) return { key: 'npc' + n.id, kind: 'npc', npc: n, needed: 1, top: 0.6 };
    }
    const k = (game.karts ?? []).find((kk) => kk.body.handle === h);
    if (k) return { key: 'kart' + h, kind: 'kart', kart: k, body, needed: 2, top: 0.8 };
    const d = dynByBody.get(h);
    if (d) return { key: 'dyn' + h, kind: 'prop', dyn: d, body, needed: d.body.mass() > 30 ? 2 : 1, top: d.r ?? 0.6 };
    if (ballBodies.has(h)) return { key: 'ball' + h, kind: 'prop', body, needed: 1, top: 0.35 };
    return null;
  }
  const liftBody = (tg) => (tg.kind === 'npc' ? (tg.npc.char.rag ? tg.npc.char.torsoBody() : null) : tg.body);
  function totalMass(tg) {
    if (tg.kind === 'npc') return tg.npc.char.rag ? Object.values(tg.npc.char.rag.bodies).reduce((s, b) => s + b.mass(), 0) : 1;
    return tg.body.mass();
  }

  function attach(tg, color) {
    let t = targets.get(tg.key);
    if (!t) {
      t = Object.assign(tg, { balloons: [], hoverY: 0, floated: false });
      if (t.kind === 'npc') t.npc.setFloating(true);
      const lb = liftBody(t);
      const y = lb ? lb.translation().y : 0;
      t.hoverY = y + 11;
      targets.set(t.key, t);
    } else t.hoverY = Math.min(t.hoverY + 3, heightAt(0, 0) + 40);
    const mesh = makeBalloonMesh(color);
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geo, lineMat); line.frustumCulled = false; scene.add(line);
    const a = rand(0, Math.PI * 2), r = t.balloons.length ? rand(0.4, 0.9) : 0;
    t.balloons.push({ mesh, line, ox: Math.cos(a) * r, oz: Math.sin(a) * r, h: 2.0 + rand(0, 0.6), age: 0, ph: rand(0, 6) });
    count++;
    if (t.kind === 'car') t.car.balloons = t.balloons.length;
    sfx.balloonTie();
    if (t.kind === 'npc') t.npc.say(pick(['으아~ 몸이 떠요!', '내려 주세요~!', '하늘을 날아요!!', '꺄아 둥실둥실~']), 2.4);
    if (count > MAX_BALLOONS) popOldest();
  }
  function popBalloon(t, i, quiet) {
    const b = t.balloons[i];
    if (!quiet) { sfx.balloonPop(); confetti(b.mesh.position, 8, 1.5); }
    scene.remove(b.mesh, b.line); b.line.geometry.dispose();
    t.balloons.splice(i, 1);
    count--;
    if (t.kind === 'car') t.car.balloons = t.balloons.length;
    if (!t.balloons.length) release(t);
  }
  function release(t) {
    targets.delete(t.key);
    if (t.kind === 'npc') t.npc.setFloating(false);
    if (t.kind === 'car') t.car.balloons = 0;
  }
  function popAll(t, quiet) { while (t.balloons.length) popBalloon(t, t.balloons.length - 1, quiet); }
  function popOldest() {
    let best = null, bi = -1, age = -1;
    for (const t of targets.values()) t.balloons.forEach((b, i) => { if (b.age > age) { age = b.age; best = t; bi = i; } });
    if (best) popBalloon(best, bi);
  }

  on('carReset', (car) => { const t = targets.get('car' + car.body.handle); if (t) popAll(t, true); });
  on('explode', (car) => { const t = targets.get('car' + car.body.handle); if (t) popAll(t); });

  function muzzle(out) {
    if (gun.visible) { gun.updateWorldMatrix(true, false); return gun.localToWorld(out.set(0, 0.02, 0.65)); }
    return player.focus(out);
  }
  function shoot() {
    if (!player.hasGun || cd > 0) return;
    if (!['walk', 'swim', 'kart', 'ragdoll'].includes(player.mode)) return;
    cd = 0.28;
    camera.getWorldDirection(_d);
    const focus = player.focus(new THREE.Vector3());
    const origin = camera.position.clone();
    origin.addScaledVector(_d, Math.max(0, origin.distanceTo(focus) - 0.4));
    if (player.mode === 'walk' || player.mode === 'swim') {
      player.facing = Math.atan2(_d.x, _d.z);
      player.emote = { mode: 'aim', t: 0.45 };
    }
    const own = new Set(player.char.rag ? Object.values(player.char.rag.bodies).map((b) => b.handle) : []);
    const hit = world.castRay(new RAPIER.Ray(origin, _d), 70, true, undefined, Q_SHOOT, undefined, undefined, (c) => !own.has(c.parent()?.handle));
    const from = muzzle(new THREE.Vector3());
    const color = pick(COLORS);
    const to = hit ? origin.clone().addScaledVector(_d, hit.timeOfImpact) : origin.clone().addScaledVector(_d, 70);
    const tg = hit ? resolve(hit.collider.parent()) : null;
    const mesh = makeBalloonMesh(color);
    mesh.position.copy(from); mesh.scale.setScalar(0.6);
    shots.push({ mesh, from, to, t: 0, dur: Math.max(0.08, from.distanceTo(to) / 70), tg, color, wall: !!hit && !tg });
    sfx.balloonShoot();
    emit('balloonShot');
  }

  const api = {
    shoot,
    get count() { return count; },
    targets,
    step(dt) {
      cd -= dt;
      // 벌룬건 줍기
      const bg = town.balloonGun;
      if (!player.hasGun && bg && !bg.taken && ['walk', 'swim'].includes(player.mode)) {
        player.center(_v);
        if (_v.distanceToSquared(bg.pos) < 2.0 * 2.0) {
          bg.taken = true; player.hasGun = true;
          scene.remove(bg.mesh); bg.label.visible = false;
          gun.visible = true;
          sparkles(bg.pos, 30, 0xf783ac, 6);
          toast('🎈 <b>벌룬건 장착!</b> 마우스 클릭(또는 G)으로 풍선 발사<br><small>주민·자동차·공·악어에 붙이면 둥실둥실 떠올라요</small>', 4600);
          sfx.unlock();
          emit('balloonGun');
        }
      }
      // 둥실둥실 힘
      for (const t of [...targets.values()]) {
        if (t.kind === 'npc' && !t.npc.char.rag) { t.npc.setFloating(true); }
        const lb = liftBody(t);
        if (!lb || !lb.isEnabled()) { popAll(t, true); continue; }
        const n = t.balloons.length, frac = Math.min(n / t.needed, 2), M = totalMass(t);
        const p = lb.translation(), v = lb.linvel();
        let ay;
        if (frac >= 1) {
          const vyWant = clamp((t.hoverY - p.y) * 0.7, -1.5, 2.2 + frac);
          ay = 22 + (vyWant - v.y) * 3;
        } else ay = 22 * frac * 0.85;
        lb.applyImpulse({ x: -v.x * 0.8 * M * dt, y: ay * M * dt, z: -v.z * 0.8 * M * dt }, true);
        const av = lb.angvel();
        lb.setAngvel({ x: av.x * 0.95, y: av.y * 0.97, z: av.z * 0.95 }, true);
        if (t.kind === 'car' && !t.floated && p.y - t.car.y0 > 6) { t.floated = true; popup('자동차가 둥실~!', '#f783ac'); emit('carFloat', t.car); }
        if (t.kind === 'npc' && !t.floated && p.y > heightAt(p.x, p.z) + 6) { t.floated = true; emit('npcFloat', t.npc); }
        for (let i = t.balloons.length - 1; i >= 0; i--) {
          const b = t.balloons[i];
          b.age += dt;
          if (b.age > LIFE + i * 0.6) popBalloon(t, i);
        }
      }
    },
    frame(dt) {
      const time = performance.now() / 1000;
      // 날아가는 풍선
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i];
        s.t += dt;
        const k = Math.min(1, s.t / s.dur);
        s.mesh.position.lerpVectors(s.from, s.to, k);
        s.mesh.scale.setScalar(0.6 + k * 0.4);
        if (k >= 1) {
          shots.splice(i, 1);
          if (s.tg) { scene.remove(s.mesh); attach(s.tg, s.color); }
          else if (s.wall) { scene.remove(s.mesh); sfx.balloonPop(); confetti(s.to, 8, 1.4); puff(s.to, 3, undefined, s.color, 0.5); }
          else free.push({ mesh: s.mesh, t: 0, ph: rand(0, 6) });
        }
      }
      // 놓친 풍선은 하늘로
      for (let i = free.length - 1; i >= 0; i--) {
        const f = free[i];
        f.t += dt;
        f.mesh.position.y += dt * 2.2;
        f.mesh.position.x += Math.sin(time * 1.3 + f.ph) * dt * 0.4;
        if (f.t > 7) { scene.remove(f.mesh); free.splice(i, 1); }
      }
      // 붙은 풍선 위치 + 줄
      for (const t of targets.values()) {
        const lb = liftBody(t);
        if (!lb) continue;
        const p = lb.translation();
        _v.set(p.x, p.y + t.top, p.z);
        for (const b of t.balloons) {
          const sw = Math.sin(time * 1.6 + b.ph) * 0.25;
          b.mesh.position.set(_v.x + b.ox + sw, _v.y + b.h, _v.z + b.oz + Math.cos(time * 1.3 + b.ph) * 0.2);
          b.mesh.rotation.z = sw * 0.3;
          const pos = b.line.geometry.attributes.position;
          pos.setXYZ(0, _v.x, _v.y, _v.z);
          pos.setXYZ(1, b.mesh.position.x, b.mesh.position.y - 0.6, b.mesh.position.z);
          pos.needsUpdate = true;
        }
      }
    },
    give() { // 테스트용
      const bg = town.balloonGun;
      if (bg && !bg.taken) { bg.taken = true; scene.remove(bg.mesh); bg.label.visible = false; }
      player.hasGun = true; gun.visible = true;
    },
  };
  return api;
}

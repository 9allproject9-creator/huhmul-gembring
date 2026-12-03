// 간이 화장실 (들어갔다 나오면 옷이 바뀜!) + 대왕 변기 (물 내리면 하수구 타고 바다로 슝~)
import { THREE, game, rand, pick, clamp } from './core.js';
import { COSTUMES, COSTUME_KEYS } from './character.js';
import { PIPE_OUT } from './town.js';
import { sfx } from './audio.js';
import { puff, sparkles, splash, bubbles, popup, toast, confetti, wordPop } from './fx.js';
import { emit } from './events.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export function createToilets(town, player, cars, npcs) {
  const list = game.interactables ?? (game.interactables = []);
  const groundY = 1.0; // 서 있는 겜브링 몸 중심 높이

  // ───── 간이 화장실 ─────
  let loo = null;
  for (const l of town.loos) {
    l.door = 0; l.doorWant = 0;
    list.push({
      prompt: '<kbd>E</kbd> 간이 화장실 들어가기 (옷 뽑기 👕)',
      near: (t) => !loo && (t.x - l.front.x) ** 2 + (t.z - l.front.z) ** 2 < 1.6 * 1.6 && Math.abs(t.y - groundY) < 1.6,
      act: () => { loo = { l, t: 0, stage: 0 }; l.doorWant = 1; sfx.door(); },
    });
  }
  function looStep(dt) {
    const L = loo, l = L.l;
    L.t += dt;
    if (L.stage === 0 && L.t > 0.3) { // 쏙 들어가기
      L.stage = 1;
      player.goAway(_v.set(l.x, 1.4, l.z), 'loo');
      l.doorWant = 0;
    }
    if (L.stage === 1 && L.t > 0.95) { L.stage = 2; sfx.fart(0.55); wordPop('뿌직~', _v.set(l.x, 3.4, l.z), '#d8f5a2'); }
    if (L.stage === 2 && L.t > 1.45) { L.stage = 3; sfx.flush(); }
    if (L.stage >= 1 && L.stage < 4) l.group.rotation.z = Math.sin(L.t * 38) * 0.035 * clamp((L.t - 0.5) * 2, 0, 1);
    if (L.stage === 3 && L.t > 2.3) { L.stage = 4; l.doorWant = 1; sfx.door(); l.group.rotation.z = 0; }
    if (L.stage === 4 && L.t > 2.55) { // 짜잔!
      L.stage = 5;
      const choices = COSTUME_KEYS.filter((k) => k !== player.char.costume && !(k === 'cap' && !player.char.costume));
      const key = pick(choices);
      player.char.setCostume(key);
      const out = _v.copy(l.front); out.y = groundY + 0.1;
      player.comeBack(out, { facing: l.yaw, line: `짜잔! ${COSTUMES[key].name}` });
      player.char.setExpr('happy');
      player.emote = { mode: 'cheer', t: 1.3 };
      player.char.headWorld(_v2);
      sparkles(_v2, 26, 0xffe066, 5); confetti(_v2, 30, 2.5);
      sfx.sparkle();
      emit('costume', key);
    }
    if (L.stage === 5 && L.t > 3.4) { l.doorWant = 0; loo = null; }
  }

  // ───── 대왕 변기 ─────
  const T = town.toilet, btn = town.toiletButton;
  const inBowl = (p, pad = 0) => (p.x - T.x) ** 2 + (p.z - T.z) ** 2 < (T.r + pad) ** 2 && p.y > T.floorY - 1 && p.y < T.rimY + 2;
  let flush = null;
  list.push({
    prompt: '<kbd>E</kbd> 대왕 변기 물 내리기 🚽',
    near: (t) => !flush && (t.x - btn.pos.x) ** 2 + (t.z - btn.pos.z) ** 2 < 2.3 * 2.3,
    act: () => doFlush(),
  });
  list.push({
    prompt: '<kbd>E</kbd> 물 내리기 (나도 같이 슝~!) 🚽',
    near: (t) => !flush && inBowl(t),
    act: () => doFlush(),
  });
  function doFlush() {
    if (flush) return;
    flush = { t: 0, items: [], playerIn: false, crocIn: false };
    sfx.flush();
    btn.mesh.position.y -= 0.08;
    const add = (it) => flush.items.push(Object.assign(it, { out: false }));
    if (['walk', 'swim', 'ragdoll'].includes(player.mode)) {
      player.center(_v);
      if (inBowl(_v, 0.3)) { flush.playerIn = true; add({ kind: 'player' }); }
    }
    for (const n of npcs.list) {
      if (n.gone) continue;
      const pos = n.char.rag ? n.char.torsoBody().translation() : n.pos;
      if (inBowl(pos, 0.3)) add({ kind: 'npc', n });
    }
    for (const c of cars.list) if (c.body.isEnabled() && inBowl(c.body.translation(), 0.6)) add({ kind: 'body', body: c.body, car: c });
    for (const k of game.karts) if (!k.driver && inBowl(k.body.translation(), 0.4)) add({ kind: 'body', body: k.body, kart: k });
    for (const d of town.dynamics) if (inBowl(d.body.translation(), 0.4)) { add({ kind: 'body', body: d.body, dyn: d }); if (d.croc) flush.crocIn = true; }
    let i = 0;
    for (const it of flush.items) it.outAt = 1.7 + (i++) * 0.28;
    if (flush.playerIn) { player.goAway(_v.set(T.x, T.rimY + 1, T.z), 'flush'); popup('꾸르륵 꾸르륵~'); }
    for (const it of flush.items) if (it.kind === 'npc') { it.n.say('으아아 빨려 들어가!!', 1.5); it.n.vanish(); }
    emit('flushStart', flush);
  }
  function flushStep(dt) {
    const F = flush;
    F.t += dt;
    T.water.rotation.z += dt * (F.t < 1.6 ? 9 : 3);
    T.water.position.y = 2.05 - Math.sin(Math.min(F.t / 2.2, 1) * Math.PI) * 0.35;
    if (F.t < 1.7 && Math.random() < dt * 30) { const a = rand(0, 6.28), r = rand(0, T.r * 0.8); bubbles(_v.set(T.x + Math.cos(a) * r, 2.0, T.z + Math.sin(a) * r), 3); }
    if (F.t < 1.2 && Math.random() < dt * 8) splash(_v.set(T.x + rand(-2, 2), 2.05, T.z + rand(-2, 2)), 4, 0.5);
    // 하수구 여행 (카메라가 따라가요)
    if (F.playerIn && player.mode === 'away' && player.awayWhy === 'flush') {
      const k = clamp((F.t - 0.5) / 1.2, 0, 1);
      player.awayPos.set(T.x + (PIPE_OUT.x - T.x) * k, T.rimY + 1 - k * 2, T.z + (PIPE_OUT.z - T.z) * k);
    }
    for (const it of F.items) {
      if (it.out) continue;
      if (F.t < it.outAt) {
        if (it.kind === 'body') { // 빙글빙글 소용돌이
          const p = it.body.translation(), dx = p.x - T.x, dz = p.z - T.z, r = Math.hypot(dx, dz) || 1;
          const spin = 7, inward = 2.2;
          it.body.setLinvel({ x: (-dz / r) * spin - (dx / r) * inward, y: -1.2, z: (dx / r) * spin - (dz / r) * inward }, true);
          it.body.setAngvel({ x: 0, y: 4, z: 0 }, true);
          if (F.t > 1.2) { it.body.setEnabled(false); if (it.car) it.car.group.visible = false; if (it.dyn) it.dyn.mesh.visible = false; if (it.kart) it.kart.group.visible = false; }
        }
        continue;
      }
      it.out = true;
      const out = _v.set(PIPE_OUT.x + rand(-0.3, 0.3), PIPE_OUT.y + 0.3, PIPE_OUT.z - 0.5);
      const vel = new THREE.Vector3(rand(-2.5, 2.5), rand(5, 7), rand(-16, -12));
      splash(_v2.set(PIPE_OUT.x, 0.4, PIPE_OUT.z - 1), 20, 1.0);
      sfx.whoosh();
      if (it.kind === 'player') {
        player.comeBack(out.clone(), { rag: true, vel, line: '하수구 탈출!!' });
        toast('🚽 <b>슈와아아~</b> 하수구 타고 바다로 슝! <small>(상어 조심!)</small>', 3000);
      } else if (it.kind === 'npc') it.n.appear(out.clone(), vel);
      else {
        it.body.setEnabled(true);
        if (it.car) it.car.group.visible = true;
        if (it.dyn) it.dyn.mesh.visible = true;
        if (it.kart) it.kart.group.visible = true;
        it.body.setTranslation(out, true);
        it.body.setLinvel(vel, true);
        it.body.setAngvel({ x: rand(-3, 3), y: rand(-3, 3), z: rand(-3, 3) }, true);
      }
    }
    if (F.items.every((it) => it.out) && F.t > 2.4) {
      if (F.playerIn || F.crocIn || F.items.length) emit('flushed', { player: F.playerIn, croc: F.crocIn, count: F.items.length });
      if (F.crocIn) setTimeout(() => toast('🐊 <b>대왕 악어</b>가 하수구 타고 바다로 돌아갔어요!', 3200), 400);
      else if (!F.items.length) toast('🚽 쏴아아~ <small>(변기 안에 아무것도 없었어요. 뭔가 넣고 내려 봐요!)</small>', 2600);
      btn.mesh.position.y += 0.08;
      T.water.position.y = 2.05;
      flush = null;
    }
  }

  return {
    step(dt) {
      if (loo) looStep(dt);
      if (flush) flushStep(dt);
    },
    frame(dt) {
      for (const l of town.loos) {
        l.door += (l.doorWant - l.door) * Math.min(1, dt * 9);
        l.hinge.rotation.y = -1.9 * l.door;
      }
    },
    flushNow: doFlush,
    get busy() { return !!(loo || flush); },
  };
}

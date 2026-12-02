// 겜브링 (플레이어): 걷기·수영·제트팩·흐물(래그돌)·대포·카트
import { THREE, RAPIER, world, scene, game, GROUPS, clamp, rand, pick, approach, lerpAngle, ray, rayN, textSprite } from './core.js';
import { Character, GAMBRING_LOOK } from './character.js';
import { jetpackMesh, heightAt, waterAt } from './town.js';
import { sfx, setJet, setEngine } from './audio.js';
import { puff, splash, popup, sparkles, flame, toast } from './fx.js';
import { emit } from './events.js';

const UP = new THREE.Vector3(0, 1, 0), DOWN = { x: 0, y: -1, z: 0 };
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
export const SPAWN = new THREE.Vector3(0, 1.1, 14);
const key = (...c) => c.some((k) => game.keys.has(k));
const FLOP_LINES = ['흐물~', '털썩!', '으악!', '흐무ㄹ…', '꾸엑!', '철퍼덕!'];
const MILESTONES = [15, 25, 40, 50, 60, 80, 100];

export function createPlayer(town) {
  const char = new Character(GAMBRING_LOOK);
  const jetMesh = jetpackMesh();
  jetMesh.visible = false; jetMesh.scale.setScalar(0.8); jetMesh.position.set(0, 0.08, -0.37);
  char.torso.add(jetMesh);
  const tag = textSprite('겜브링', { size: 42, bg: 'rgba(255,122,47,0.92)', depthTest: false, renderOrder: 20 }, 0.34);
  scene.add(tag);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(SPAWN.x, SPAWN.y, SPAWN.z)
    .lockRotations().setCcdEnabled(true).setCanSleep(false));
  world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
    .setRestitution(0).setDensity(6).setCollisionGroups(GROUPS.player), body);

  const ctrl = { grounded: false, wasGrounded: true, minVy: 0, jumpBuf: 0, trampCd: 0, flopReq: false, useReq: false, airT: 0, wade: false, stepT: 0, lockMsg: 0, lastVx: 0, lastVz: 0, lastN: -9 };
  let stepN = 0;
  const J = { has: false, fuel: 4.5, max: 4.5, on: false };
  const milestones = [...MILESTONES];
  const p = {
    char, body, tag, jetMesh, ctrl, jet: J,
    mode: 'walk', facing: Math.PI,
    kart: null, cannon: null, cannonT: 0, flight: null, ragMinVy: 0, wasWet: false, dived: false,
    emote: null, shake: 0, near: null,
  };

  // ── 도우미 ──
  function inputDir(out) {
    const f = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0);
    const s = (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0);
    const yaw = game.cam.yaw;
    out.set(-Math.sin(yaw) * f + Math.cos(yaw) * s, 0, -Math.cos(yaw) * f - Math.sin(yaw) * s);
    const has = out.lengthSq() > 0.001;
    if (has) out.normalize();
    return has;
  }
  function hForward(out) {
    const v = body.linvel();
    out.set(v.x, 0, v.z);
    if (out.lengthSq() < 0.5) out.set(Math.sin(p.facing), 0, Math.cos(p.facing));
    return out.normalize();
  }
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

  // 지금 몸 중심 (상태와 상관없이)
  p.center = (out) => {
    if (p.mode === 'ragdoll' && char.rag) return out.copy(char.torsoBody().translation());
    if (p.mode === 'kart' && p.kart) return out.copy(p.kart.body.translation());
    if (p.mode === 'cannon' && p.cannon) return out.copy(p.cannon.pivotPos);
    if (p.mode === 'ending') return out.copy(char.root.position);
    return out.copy(body.translation());
  };
  p.feetY = () => (p.mode === 'ragdoll' && char.rag ? char.torsoBody().translation().y - 0.35 : body.translation().y - 0.9);
  p.focus = (out) => {
    p.center(out);
    if (p.mode === 'ragdoll') out.y += 0.3;
    else if (p.mode === 'kart') out.y += 1.0;
    else if (p.mode === 'cannon') out.y += 1.0;
    else out.y += 0.6;
    return out;
  };

  // ── 래그돌 ──
  p.startRag = (vel, spin, line) => {
    if (char.rag) return;
    if (p.mode === 'walk' || p.mode === 'swim') {
      const t = body.translation();
      char.root.position.set(t.x, t.y, t.z);
      char.root.rotation.set(0, p.facing, 0);
    }
    body.setEnabled(false);
    if (J.on) { J.on = false; setJet(false); }
    char.startRagdoll(vel, spin);
    p.mode = 'ragdoll'; p.ragMinVy = 0; p.wasWet = false; p.dived = false;
    game.flops++;
    if (line) popup(line);
    emit('ragdoll');
  };
  function flop() {
    const v = body.linvel(), f = hForward(_v3);
    p.startRag(new THREE.Vector3(v.x + f.x * 2.5, v.y + 3.5, v.z + f.z * 2.5), new THREE.Vector3(rand(-5, 5), rand(-3, 3), rand(-5, 5)), pick(FLOP_LINES));
    sfx.flop();
    emit('flop');
  }
  // 전력 질주하다 벽에 쾅!
  function bonk(dir, was) {
    const t = body.translation(), back = 2 + was * 0.3;
    p.startRag(new THREE.Vector3(-dir.x * back, 4.5, -dir.z * back), new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(-7), pick(['쿵!', '꽝!', '아야!']));
    sfx.thud();
    p.shake = 0.45;
    puff(_v4.set(t.x + dir.x * 0.5, t.y + 0.3, t.z + dir.z * 0.5), 8);
    emit('bonk');
  }
  // 달리다 팬이랑 부딪히면 둘 다 꽈당
  p.bump = () => {
    if (p.mode !== 'walk') return;
    const v = body.linvel();
    p.startRag(new THREE.Vector3(v.x * 0.35, 4, v.z * 0.35), new THREE.Vector3(rand(-6, 6), rand(-2, 2), rand(-6, 6)), '꽈당!');
    sfx.thud();
    p.shake = 0.3;
    emit('bump');
  };
  function slip(b) {
    const v = body.linvel(), f = hForward(_v3);
    p.startRag(new THREE.Vector3(v.x * 1.2, 6.5, v.z * 1.2), new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(-11), '미끄덩!');
    b.cd = 1.5;
    sfx.slip();
    emit('slip');
  }
  function getUp() {
    const { pos, facing } = char.stopRagdoll();
    if (facing != null) p.facing = facing;
    const hit = ray({ x: pos.x, y: pos.y + 0.6, z: pos.z }, DOWN, 60, GROUPS.qGround);
    const gy = hit ? pos.y + 0.6 - hit.timeOfImpact : heightAt(pos.x, pos.z);
    const w = waterAt(pos.x, pos.z);
    body.setEnabled(true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    if (w && w.deep && w.surface - gy > 1.3) {
      p.mode = 'swim';
      body.setTranslation({ x: pos.x, y: w.surface - 0.15, z: pos.z }, true);
    } else {
      p.mode = 'walk';
      body.setTranslation({ x: pos.x, y: gy + 0.92, z: pos.z }, true);
    }
    body.setGravityScale(1, true);
    ctrl.minVy = 0; ctrl.wasGrounded = true; ctrl.airT = 0; ctrl.jumpBuf = 0;
    p.flight = null;
    const t = body.translation();
    char.root.position.set(t.x, t.y, t.z);
    char.squash(-0.35);
    char.setExpr('dizzy', 1.3);
    sfx.pop();
    emit('getUp');
  }

  // ── 대포 ──
  function loadCannon(c) {
    p.mode = 'cannon'; p.cannon = c; p.cannonT = 0;
    body.setEnabled(false);
    char.root.visible = false;
    if (J.on) { J.on = false; setJet(false); }
    popup('대포 장전!');
    sfx.pop();
    puff(c.zone, 6);
  }
  function fireCannon(c) {
    c.pivot.position.copy(c.pivotPos);
    char.root.visible = true;
    char.restorePose();
    char.root.scale.set(1, 1, 1);
    char.root.position.copy(c.muzzle);
    char.root.quaternion.setFromUnitVectors(UP, c.dir);
    char.armL.rotation.set(0, 0, Math.PI - 0.1); char.armR.rotation.set(0, 0, -Math.PI + 0.1);
    p.startRag(c.dir.clone().multiplyScalar(c.speed), new THREE.Vector3(0, rand(-2, 2), 0), '발사!!!');
    p.flight = { from: c === town.cannons[0] ? 'park' : 'other', landed: false };
    p.cannon = null;
    puff(c.muzzle, 16, c.dir, null, 1.3);
    p.shake = 0.7;
    sfx.boom();
    emit('cannonFire', c);
  }

  // ── 카트 ──
  function enterKart(k) {
    p.mode = 'kart'; p.kart = k; k.driver = p;
    body.setEnabled(false);
    if (J.on) { J.on = false; setJet(false); }
    char.restorePose();
    k.seat.add(char.root);
    char.root.position.set(0, -0.17, 0); char.root.rotation.set(0, 0, 0);
    game.cam.lastMouse = -10;
    sfx.honk();
    emit('kartEnter', k);
  }
  p.exitKart = (eject) => {
    const k = p.kart;
    if (!k) return;
    k.driver = null; p.kart = null;
    setEngine(false);
    scene.attach(char.root);
    const lv = k.body.linvel();
    if (eject) {
      p.mode = 'kartEject';
      char.root.updateMatrixWorld(true);
      p.startRag(new THREE.Vector3(lv.x * 1.05, Math.max(lv.y, 0) + 9, lv.z * 1.05), new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 6)), '슝~ 탈출!!');
      sfx.boing();
    } else {
      const t = k.body.translation();
      const side = _v2.set(1, 0, 0).applyQuaternion(k.group.quaternion); side.y = 0;
      if (side.lengthSq() < 0.01) side.set(1, 0, 0);
      side.normalize();
      const x = t.x + side.x * 1.7, z = t.z + side.z * 1.7;
      const hit = ray({ x, y: t.y + 2.5, z }, DOWN, 8, GROUPS.qGround);
      const y = hit ? t.y + 2.5 - hit.timeOfImpact + 0.95 : t.y + 1;
      char.root.quaternion.identity();
      body.setEnabled(true);
      body.setTranslation({ x, y, z }, true);
      body.setLinvel({ x: lv.x * 0.3, y: 0, z: lv.z * 0.3 }, true);
      p.facing = k.heading();
      p.mode = 'walk';
      ctrl.wasGrounded = true; ctrl.minVy = 0;
    }
    emit('kartExit', k);
  };

  function interact() {
    if (p.mode === 'kart') { p.exitKart(false); return; }
    const t = body.translation();
    const npc = game.npcs?.nearest(t, 2.4);
    if (npc) { npc.talk(p); return; }
    const k = nearestKart(t, 3.0);
    if (k) enterKart(k);
  }
  function nearestKart(t, max) {
    let best = null, bd = max * max;
    for (const k of game.karts) {
      if (k.driver) continue;
      const kt = k.body.translation(), dd = d2(t, kt);
      if (dd < bd && Math.abs(kt.y - t.y) < 2.5) { bd = dd; best = k; }
    }
    return best;
  }

  function collectPad(g) {
    g.taken = true;
    scene.remove(g.mesh);
    sparkles(g.mesh.position, 30, 0xffd43b, 6);
    sfx.coin(); sfx.sparkle();
    const n = town.gamepads.filter((x) => x.taken).length;
    toast(`<b>황금 게임패드</b> ${n} / ${town.gamepads.length} 🎮`);
    emit('gamepad', n);
  }

  // ── 물 ──
  function enterSwim(v) {
    p.mode = 'swim';
    const t = body.translation(), w = waterAt(t.x, t.z);
    _v2.set(t.x, w.surface, t.z);
    if (ctrl.minVy < -9) { sfx.bigSplash(); splash(_v2, 40, 1.4); } else { sfx.splash(); splash(_v2, 18, 0.8); }
    ctrl.minVy = 0;
    if (J.on) { J.on = false; setJet(false); }
    body.setLinvel({ x: v.x * 0.5, y: Math.max(v.y, -3), z: v.z * 0.5 }, true);
    emit('swim');
  }
  function swimStep(dt) {
    const t = body.translation(), v = body.linvel();
    const w = waterAt(t.x, t.z);
    if (!w || !w.deep) { p.mode = 'walk'; body.setGravityScale(1, true); return; }
    const dir = _v1, has = inputDir(dir), max = key('ShiftLeft', 'ShiftRight') ? 5.4 : 3.8;
    // 발이 바닥에 닿으면 걸어 나가기 (발밑 + 앞쪽)
    const hit = ray(t, DOWN, 3, GROUPS.qGround, body);
    const ahead = has ? ray({ x: t.x + dir.x * 0.7, y: t.y + 0.3, z: t.z + dir.z * 0.7 }, DOWN, 3, GROUPS.qGround, body) : null;
    if ((hit && hit.timeOfImpact < 1.0) || (ahead && ahead.timeOfImpact < 1.3)) { p.mode = 'walk'; body.setGravityScale(1, true); ctrl.wasGrounded = true; return; }
    const vx = approach(v.x, dir.x * max, 10 * dt), vz = approach(v.z, dir.z * max, 10 * dt);
    let vy = clamp((w.surface - 0.15 - t.y) * 5, -8, 4);
    ctrl.jumpBuf -= dt;
    if (ctrl.jumpBuf > 0) {
      ctrl.jumpBuf = 0; vy = 9;
      p.mode = 'walk'; ctrl.wasGrounded = false; ctrl.airT = 0; ctrl.minVy = 0;
      body.setGravityScale(1, true);
      body.setLinvel({ x: vx, y: vy, z: vz }, true);
      splash(_v2.set(t.x, w.surface, t.z), 10, 0.6);
      sfx.jump();
      return;
    }
    body.setGravityScale(0, true);
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    if (has && Math.random() < dt * 7) splash(_v2.set(t.x, w.surface, t.z), 3, 0.35);
    ctrl.grounded = false; ctrl.minVy = 0;
    if (ctrl.flopReq) { ctrl.flopReq = false; flop(); return; }
    if (ctrl.useReq) { ctrl.useReq = false; interact(); }
  }

  // ── 걷기 ──
  function walkStep(dt) {
    const t = body.translation(), v = body.linvel();
    const hit = rayN(t, DOWN, 1.5, GROUPS.qGround, body);
    const restToi = hit ? 0.5 + 0.4 / Math.max(hit.normal.y, 0.5) : 0.9;
    let grounded = !!hit && hit.timeOfImpact < restToi + 0.12;
    const gh = grounded ? hit.collider.handle : -1;
    const tramp = grounded ? town.trampolines.get(gh) : null;
    const feet = t.y - 0.9;

    const w = waterAt(t.x, t.z);
    if (w && w.deep && w.surface - feet > 1.3) { enterSwim(v); return; }
    ctrl.wade = !!(w && w.surface > feet + 0.1);

    ctrl.trampCd -= dt;
    ctrl.jumpBuf -= dt;

    // 제트팩
    let jetting = false;
    if (J.has && !grounded && key('Space') && J.fuel > 0 && ctrl.airT > 0.15) jetting = true;
    if (grounded) J.fuel = Math.min(J.max, J.fuel + dt * 1.8);

    const dir = _v1, has = inputDir(dir);
    const run = key('ShiftLeft', 'ShiftRight');
    const maxSpeed = (run ? 10 : 6) * (ctrl.wade ? 0.6 : 1) * (jetting ? 1.3 : 1);
    const accel = grounded ? 55 : jetting ? 26 : 15;
    let vx = v.x, vy = v.y, vz = v.z;
    if (has || grounded) {
      vx = approach(vx, dir.x * maxSpeed, accel * dt);
      vz = approach(vz, dir.z * maxSpeed, accel * dt);
    }
    if (jetting) {
      vy = Math.min(vy + (vy < 0 ? 75 : 48) * dt, 11);
      J.fuel = Math.max(0, J.fuel - dt);
      ctrl.minVy = vy;
    }
    if (jetting !== J.on) { J.on = jetting; setJet(jetting); }

    // 벽에 쾅! (방금까지 전력으로 달렸는데 정면으로 막힘)
    if (ctrl.lastN === stepN - 1 && has) {
      const was = Math.hypot(ctrl.lastVx, ctrl.lastVz), now = Math.hypot(v.x, v.z);
      if (was > 7.5 && now < was * 0.35) {
        _v2.set(ctrl.lastVx / was, 0, ctrl.lastVz / was);
        const wh = rayN({ x: t.x, y: t.y + 0.1, z: t.z }, _v2, 0.95, GROUPS.qGround, body);
        const wb = wh ? wh.collider.parent() : null;
        if (wh && Math.abs(wh.normal.y) < 0.6 && (!wb || !wb.isDynamic())) { bonk(_v2.clone(), was); return; }
      }
    }

    // 미끄럼틀
    if (grounded && town.slides.has(gh)) {
      _v2.set(hit.normal.x, 0, hit.normal.z);
      if (_v2.lengthSq() < 1e-4) _v2.set(-1, 0, 0);
      _v2.normalize();
      p.startRag(new THREE.Vector3(vx + _v2.x * 7, -1, vz + _v2.z * 7), new THREE.Vector3(0, rand(-1, 1), 0), '슈우욱~');
      sfx.whoosh();
      emit('slide');
      return;
    }

    // 공 풀장 다이빙
    const bp = town.zones.ballPit;
    if (!ctrl.wasGrounded && ctrl.minVy < -14 && feet < 2.2 && t.x > bp.minX && t.x < bp.maxX && t.z > bp.minZ && t.z < bp.maxZ) {
      emit('ballDive');
      p.startRag(new THREE.Vector3(v.x * 0.5, -4, v.z * 0.5), new THREE.Vector3(rand(-6, 6), rand(-2, 2), rand(-6, 6)), '풍덩!');
      sfx.splash();
      puff(_v2.set(t.x, 1.2, t.z), 12, undefined, 0xfff3bf);
      p.shake = 0.35;
      return;
    }
    // 착지
    if (grounded && !ctrl.wasGrounded && !tramp) {
      const balls = town.ballHandles.has(gh);
      if (balls && ctrl.minVy < -15) emit('ballDive');
      if (ctrl.minVy < -18 || (balls && ctrl.minVy < -15)) {
        p.startRag(new THREE.Vector3(v.x * 0.8, balls ? 2 : 4, v.z * 0.8), new THREE.Vector3(rand(-6, 6), rand(-2, 2), rand(-6, 6)), balls ? '풍덩!' : '쿵!');
        if (balls) sfx.splash(); else sfx.thud();
        p.shake = Math.min(0.6, -ctrl.minVy / 50);
        puff(_v2.set(t.x, feet + 0.2, t.z), 10, undefined, balls ? 0xfff3bf : undefined);
        return;
      }
      if (ctrl.minVy < -7) { char.squash(-0.25); puff(_v2.set(t.x, feet + 0.1, t.z), 4, undefined, undefined, 0.6); }
    }

    if (tramp && ctrl.trampCd <= 0) {
      const bounce = clamp(Math.abs(ctrl.minVy) * 1.08 + 4, 20, 42);
      vy = Math.max(vy, bounce);
      ctrl.trampCd = 0.35; ctrl.minVy = 0;
      tramp.squash = 1;
      char.squash(0.35);
      grounded = false;
      popup(bounce > 30 ? '슈우웅!!' : '보잉!');
      sfx.boing();
      emit('bounce', bounce);
    } else if (grounded && ctrl.jumpBuf > 0 && vy < 5) {
      vy = 9.5; ctrl.jumpBuf = 0; grounded = false;
      char.squash(0.2);
      sfx.jump();
    }

    // 가만히 서 있으면 미끄러지지 않게
    const idle = grounded && !has && Math.abs(vy) < 1 && hit.timeOfImpact < restToi + 0.08;
    body.setGravityScale(idle ? 0 : 1, true);
    if (idle) vy = (restToi - hit.timeOfImpact) * 12;
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    ctrl.lastVx = vx; ctrl.lastVz = vz; ctrl.lastN = stepN;

    if (!grounded) { ctrl.minVy = Math.min(ctrl.minVy, vy); ctrl.airT += dt; } else { ctrl.minVy = 0; ctrl.airT = 0; }
    ctrl.wasGrounded = grounded;
    ctrl.grounded = grounded;

    // 대포
    for (const c of town.cannons) {
      if (d2(t, c.zone) < 1.4 * 1.4 && Math.abs(feet - c.zone.y) < 1.3) { loadCannon(c); return; }
    }
    const fc = town.finalCannon;
    ctrl.lockMsg -= dt;
    if (d2(t, fc.zone) < 2.6 * 2.6 && Math.abs(feet - fc.zone.y) < 2.5) {
      if (fc.unlocked) { emit('finalCannon'); return; }
      if (ctrl.lockMsg <= 0) {
        ctrl.lockMsg = 4;
        toast(`🔒 미션을 7개 깨면 열려요! (지금 ${game.missions?.doneCount ?? 0}개)`);
        sfx.beep();
      }
    }
    // 바나나
    const sp = Math.hypot(v.x, v.z);
    for (const b of town.bananas) {
      if (b.cd > 0) continue;
      if (grounded && sp > 2.5 && d2(t, b) < 0.8 * 0.8 && feet < 0.7) { slip(b); return; }
    }
    // 제트팩 줍기
    const jp = town.jetpack;
    if (!J.has && jp && !jp.taken && d2(t, jp.pos) < 1.9 * 1.9 && Math.abs(t.y - jp.pos.y) < 2) {
      J.has = true; J.fuel = J.max; jp.taken = true;
      scene.remove(jp.mesh); jp.label.visible = false;
      jetMesh.visible = true;
      sparkles(jp.pos, 30, 0x74c0fc, 6);
      toast('<b>제트팩 장착!</b> 점프한 뒤 Space를 꾹 누르면 날아올라요 🚀', 4200);
      sfx.unlock();
      emit('jetpack');
    }
    if (t.y < -25) { p.respawn(); return; }
    if (ctrl.flopReq) { ctrl.flopReq = false; flop(); return; }
    if (ctrl.useReq) { ctrl.useReq = false; interact(); }
  }

  // ── 래그돌 중 ──
  function ragPost(dt) {
    const tb = char.torsoBody(), tt = tb.translation(), lv = tb.linvel();
    p.ragMinVy = Math.min(p.ragMinVy, lv.y);
    const wet = char.buoyancy(dt, waterAt);
    if (wet && !p.wasWet && lv.y < -5) {
      const w = waterAt(tt.x, tt.z);
      splash(_v2.set(tt.x, w ? w.surface : tt.y, tt.z), 30, 1.2);
      sfx.bigSplash();
    }
    p.wasWet = wet;
    if (p.flight && !p.flight.landed && char.rag.t > 0.35) {
      const sp = Math.hypot(lv.x, lv.y, lv.z);
      if (tt.y < heightAt(tt.x, tt.z) + 1.1 || wet || (char.rag.t > 0.8 && sp < 3)) {
        p.flight.landed = true;
        emit('flightLanded', { x: tt.x, z: tt.z, from: p.flight.from });
      }
    }
    const bp = town.zones.ballPit;
    if (!p.dived && tt.x > bp.minX && tt.x < bp.maxX && tt.z > bp.minZ && tt.z < bp.maxZ && tt.y < 2.6 && p.ragMinVy < -15) {
      p.dived = true;
      emit('ballDive');
      popup('풍덩!');
      sfx.splash();
    }
    if (tt.y < -30) { p.respawn(); return; }
    if (char.ragStep(dt)) getUp();
  }

  // ── 매 물리 칸 ──
  p.preStep = (dt) => {
    stepN++;
    for (const b of town.bananas) b.cd -= dt;
    switch (p.mode) {
      case 'walk': walkStep(dt); break;
      case 'swim': swimStep(dt); break;
      case 'cannon': {
        p.cannonT += dt;
        const c = p.cannon;
        c.pivot.position.copy(c.pivotPos).add(_v2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.03 + p.cannonT * 0.06));
        if (p.cannonT > 1.1) fireCannon(c);
        break;
      }
      case 'kart': if (ctrl.useReq) p.exitKart(false); break;
      case 'ragdoll': {
        ctrl.jumpBuf -= dt;
        if (ctrl.jumpBuf > 0 && char.rag && char.rag.t > 1.0) {
          const lv = char.torsoBody().linvel();
          if (Math.hypot(lv.x, lv.y, lv.z) < 5) getUp();
        }
        break;
      }
      default: break;
    }
    ctrl.flopReq = false; ctrl.useReq = false;
  };
  p.postStep = (dt) => {
    if (p.mode === 'ragdoll' && char.rag) ragPost(dt);
    if (p.mode !== 'ending' && p.mode !== 'cannon') {
      p.center(_v3);
      for (const g of town.gamepads) if (!g.taken && g.mesh.position.distanceToSquared(_v3) < 1.9 * 1.9) collectPad(g);
    }
  };

  // ── 매 화면 ──
  p.frame = (dt) => {
    char.update(dt);
    if (p.mode === 'walk' || p.mode === 'swim') {
      const t = body.translation(), v = body.linvel();
      char.root.position.set(t.x, t.y, t.z);
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.6) p.facing = lerpAngle(p.facing, Math.atan2(v.x, v.z), 1 - Math.exp(-12 * dt));
      char.root.rotation.set(0, p.facing, 0);
      let mode = p.mode === 'swim' ? 'swim' : ctrl.grounded ? (sp > 0.3 ? 'walk' : 'idle') : (J.on ? 'jet' : 'air');
      if (p.emote) {
        p.emote.t -= dt;
        if (p.emote.t <= 0) p.emote = null;
        else if (mode === 'idle' || mode === 'walk') mode = p.emote.mode;
      }
      char.animate(dt, { vel: v, grounded: ctrl.grounded, mode, steer: 0 });
      if (mode === 'walk') {
        ctrl.stepT += dt * sp * 0.42;
        if (ctrl.stepT > 1) { ctrl.stepT = 0; sfx.step(sp); }
        if (ctrl.wade && Math.random() < dt * 10) splash(_v2.set(t.x, t.y - 0.4, t.z), 2, 0.3);
      }
      if (J.on) {
        for (const s of [-1, 1]) {
          jetMesh.localToWorld(_v2.set(0.15 * s, -0.5, 0));
          flame(_v2, _v4.set(0, -1, 0));
        }
      }
    } else if (p.mode === 'ragdoll' && char.rag) {
      char.syncRagdoll();
    } else if (p.mode === 'kart' && p.kart) {
      char.animate(dt, { vel: p.kart.body.linvel(), grounded: true, mode: 'sit', steer: p.kart.steer / 0.55 });
    }
    char.headWorld(_v1);
    tag.visible = char.root.visible || !!char.rag;
    tag.position.set(_v1.x, _v1.y + 0.95, _v1.z);
    if (p.mode !== 'ending' && game.started) {
      const h = Math.max(0, _v1.y - 0.6);
      if (h > game.maxHeight) {
        game.maxHeight = h;
        while (milestones.length && h >= milestones[0]) popup(`${milestones.shift()}m 돌파!`, '#8ce99a');
      }
    }
    // 가까운 상호작용 (화면 안내용)
    p.near = null;
    if (p.mode === 'walk' || p.mode === 'swim') {
      const t = body.translation();
      const npc = game.npcs?.nearest(t, 2.4);
      if (npc) p.near = { type: 'npc', signed: npc.signed };
      else if (p.mode === 'walk' && nearestKart(t, 3.0)) p.near = { type: 'kart' };
    } else if (p.mode === 'kart') p.near = { type: 'driving' };
    else if (p.mode === 'ragdoll' && char.rag && char.rag.t > 1.0) p.near = { type: 'ragdoll' };
  };

  p.press = (code) => {
    if (code === 'Space') ctrl.jumpBuf = 0.15;
    else if (code === 'KeyF') { if (p.mode === 'kart') p.exitKart(true); else ctrl.flopReq = true; }
    else if (code === 'KeyE') ctrl.useReq = true;
    else if (code === 'KeyR') { if (p.mode === 'kart') p.kart.reset(); else if (p.mode !== 'cannon') p.respawn(); }
  };

  p.respawn = (at = SPAWN, facing = Math.PI) => {
    if (p.kart) p.exitKart(false);
    if (p.cannon) { p.cannon.pivot.position.copy(p.cannon.pivotPos); p.cannon = null; }
    if (char.rag) char.stopRagdoll();
    char.restorePose();
    if (char.root.parent !== scene) scene.attach(char.root);
    char.root.visible = true;
    body.setEnabled(true);
    body.setTranslation({ x: at.x, y: at.y, z: at.z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setGravityScale(1, true);
    p.mode = 'walk'; p.facing = facing; p.flight = null; ctrl.lastN = -9;
    ctrl.minVy = 0; ctrl.wasGrounded = true; ctrl.airT = 0; ctrl.jumpBuf = 0;
    if (J.on) { J.on = false; setJet(false); }
    char.root.position.set(at.x, at.y, at.z);
    char.root.rotation.set(0, facing, 0);
    game.cam.yaw = facing + Math.PI;
  };
  p.teleport = (x, y, z) => p.respawn(new THREE.Vector3(x, y, z), p.facing);

  char.animate(0.016, { vel: { x: 0, y: 0, z: 0 }, grounded: true, mode: 'idle' });
  char.root.position.copy(SPAWN);
  char.root.rotation.set(0, p.facing, 0);
  return p;
}

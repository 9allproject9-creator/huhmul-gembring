// 겜브링 (플레이어): 걷기·수영·흐물(래그돌)·슈퍼 점프·대포 조준·공중 조종·카트·제트팩
import { THREE, RAPIER, world, scene, game, GROUPS, GRAVITY, clamp, rand, pick, approach, lerpAngle, ray, rayN, textSprite } from './core.js';
import { Character, GAMBRING_LOOK } from './character.js';
import { jetpackMesh, heightAt, waterAt } from './town.js';
import { sfx, setJet, setEngine } from './audio.js';
import { puff, splash, popup, sparkles, flame, toast } from './fx.js';
import { emit } from './events.js';

const UP = new THREE.Vector3(0, 1, 0), DOWN = { x: 0, y: -1, z: 0 }, ZF = new THREE.Vector3(0, 0, 1);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
export const SPAWN = new THREE.Vector3(0, 11.1, -1.2); // 발사대 빌딩 옥상
export const SPAWN_FACING = 0; // 남쪽(+z) = 대포·주차장 쪽
const key = (...c) => c.some((k) => game.keys.has(k));
const randSpin = (s = 6) => new THREE.Vector3(rand(-s, s), rand(-s / 2, s / 2), rand(-s, s));

export function createPlayer(town) {
  const char = new Character(GAMBRING_LOOK);
  const jetMesh = jetpackMesh();
  jetMesh.visible = false; jetMesh.scale.setScalar(0.8); jetMesh.position.set(0, 0.08, -0.37);
  char.torso.add(jetMesh);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(SPAWN.x, SPAWN.y, SPAWN.z)
    .lockRotations().setCcdEnabled(true).setCanSleep(false));
  world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
    .setRestitution(0).setDensity(6).setCollisionGroups(GROUPS.player), body);

  const ctrl = { grounded: false, wasGrounded: true, minVy: 0, jumpBuf: 0, trampCd: 0, flopReq: false, useReq: false, airT: 0, wade: false, stepT: 0, lockMsg: 0, lastVx: 0, lastVz: 0, lastN: -9, kickCd: 0, cannonCd: 0 };
  let stepN = 0, croakIdle = 9;
  const J = { has: false, fuel: 4.5, max: 4.5, on: false };
  const CH = { on: false, hold: 0, k: 0 }; // 슈퍼 점프 힘 모으기
  const p = {
    char, body, jetMesh, ctrl, jet: J, charge: CH,
    mode: 'walk', facing: SPAWN_FACING,
    kart: null, cannon: null, cannonT: 0, flight: null, ragMinVy: 0, wasWet: false, dived: false,
    emote: null, shake: 0, near: null, awayPos: new THREE.Vector3(), awayWhy: '', hasGun: false,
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
  const camForward = (out) => out.set(-Math.sin(game.cam.yaw), 0, -Math.cos(game.cam.yaw));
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
    if (p.mode === 'away') return out.copy(p.awayPos);
    if (p.mode === 'ending') return out.copy(char.root.position);
    return out.copy(body.translation());
  };
  p.feetY = () => (p.mode === 'ragdoll' && char.rag ? char.torsoBody().translation().y - 0.35 : body.translation().y - 0.9);
  p.focus = (out) => {
    p.center(out);
    if (p.mode === 'ragdoll') out.y += 0.3;
    else if (p.mode === 'kart' || p.mode === 'cannon') out.y += 1.0;
    else out.y += 0.6;
    return out;
  };
  p.velocity = (out) => {
    if (p.mode === 'ragdoll' && char.rag) return out.copy(char.torsoBody().linvel());
    if (p.mode === 'kart' && p.kart) return out.copy(p.kart.body.linvel());
    if (p.mode === 'walk' || p.mode === 'swim') return out.copy(body.linvel());
    return out.set(0, 0, 0);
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
  // 폭발 반동·폭풍으로 슝 (이미 흐물이면 속도만 바꿈)
  p.launch = (vel, o = {}) => {
    if (p.mode === 'cannon' || p.mode === 'ending' || p.mode === 'away') return;
    if (p.mode === 'kart') p.exitKart(true);
    if (!char.rag) p.startRag(vel, o.spin ?? randSpin(), o.line);
    else {
      for (const k in char.rag.bodies) {
        const b = char.rag.bodies[k];
        if (o.add) { const v = b.linvel(); b.setLinvel({ x: v.x + vel.x, y: v.y + vel.y, z: v.z + vel.z }, true); } else b.setLinvel(vel, true);
      }
      char.torsoBody().setAngvel(o.spin ?? randSpin(), true);
      if (o.line) popup(o.line);
    }
    char.rag.t = 0; char.rag.still = 0;
    if (o.flight) p.flight = { from: o.flight, t: 0, high: false };
    char.setExpr('shock');
  };
  function flop() {
    const v = body.linvel(), f = hForward(_v3);
    p.startRag(new THREE.Vector3(v.x + f.x * 3, v.y + 4, v.z + f.z * 3), randSpin(6));
    sfx.flop();
    emit('flop');
  }
  function bonk(dir, was) {
    const t = body.translation(), back = 2 + was * 0.3;
    p.startRag(new THREE.Vector3(-dir.x * back, 4.5, -dir.z * back), new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(-8));
    sfx.thud();
    p.shake = 0.45;
    puff(_v4.set(t.x + dir.x * 0.5, t.y + 0.3, t.z + dir.z * 0.5), 8);
    emit('bonk');
  }
  p.bump = () => {
    if (p.mode !== 'walk') return;
    const v = body.linvel();
    p.startRag(new THREE.Vector3(v.x * 0.35, 4, v.z * 0.35), randSpin(7));
    sfx.thud();
    p.shake = 0.3;
    emit('bump');
  };
  function slip(b) {
    const v = body.linvel(), f = hForward(_v3);
    p.startRag(new THREE.Vector3(v.x * 1.2, 6.5, v.z * 1.2), new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(-11));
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

  // ── 대포 (조준해서 발사!) ──
  function loadCannon(c) {
    p.mode = 'cannon'; p.cannon = c; p.cannonT = 0;
    body.setEnabled(false);
    char.restorePose();
    char.root.scale.set(1, 1, 1);
    char.root.visible = c.aimable; // 조준 대포: 포구에 머리가 쏙
    if (J.on) { J.on = false; setJet(false); }
    p.chargeCancel();
    sfx.pop();
    puff(c.zone, 6);
    emit('cannonLoad', c);
  }
  function exitCannon() {
    const c = p.cannon;
    if (!c) return;
    c.pivot.position.copy(c.pivotPos);
    p.cannon = null;
    char.root.visible = true;
    const hx = Math.sin(c.baseYaw), hz = Math.cos(c.baseYaw);
    const x = c.zone.x - hx * 1.6, z = c.zone.z - hz * 1.6;
    body.setEnabled(true);
    body.setTranslation({ x, y: c.zone.y + 1.0, z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.mode = 'walk'; p.facing = c.baseYaw;
    ctrl.cannonCd = 1.0; ctrl.wasGrounded = true; ctrl.minVy = 0;
    char.root.position.set(x, c.zone.y + 1.0, z);
  }
  p.aimCannon = (dYaw, dElev) => {
    const c = p.cannon;
    if (!c || !c.aimable) return;
    c.setAim(clamp(c.yaw + dYaw, c.baseYaw - 0.95, c.baseYaw + 0.95), clamp(c.elev + dElev, c.minElev ?? 0.08, c.maxElev ?? 1.15));
  };
  function fireCannon(c) {
    c.pivot.position.copy(c.pivotPos);
    char.root.visible = true;
    char.restorePose();
    char.root.scale.set(1, 1, 1);
    char.root.position.copy(c.muzzle);
    char.root.quaternion.setFromUnitVectors(UP, c.dir);
    char.armL.rotation.set(0, 0, Math.PI - 0.1); char.armR.rotation.set(0, 0, -Math.PI + 0.1);
    p.cannon = null;
    p.startRag(c.dir.clone().multiplyScalar(c.speed), new THREE.Vector3(rand(-1.5, 1.5), rand(-2, 2), rand(-1.5, 1.5)));
    p.flight = { from: 'cannon', t: 0, high: false };
    puff(c.muzzle, 16, c.dir, null, 1.3);
    p.shake = 0.7;
    sfx.boom();
    emit('cannonFire', c);
  }
  p.fire = () => { if (p.mode === 'cannon' && p.cannon) fireCannon(p.cannon); };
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
      p.startRag(new THREE.Vector3(lv.x * 1.05, Math.max(lv.y, 0) + 9, lv.z * 1.05), randSpin(7));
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

  // E: 장치 → 카트
  function nearInteractable(t) {
    for (const it of game.interactables ?? []) if (it.near(t, p)) return it;
    return null;
  }
  function interact() {
    if (p.mode === 'kart') { p.exitKart(false); return; }
    const t = body.translation();
    const it = nearInteractable(t);
    if (it) { it.act(p); return; }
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
    toast(`<b>황금 게임패드</b> ${n} / ${town.gamepads.length}`);
    emit('gamepad', n);
  }

  // ── 슈퍼 점프: Q를 꾹 눌러 웅크렸다가 떼면 높이 뛰어올라요 ──
  const canJumpBig = () => (p.mode === 'walk' && ctrl.grounded) || p.mode === 'swim';
  p.chargeDown = () => { if (CH.on || !(p.mode === 'walk' || p.mode === 'swim')) return; CH.on = true; CH.hold = 0; CH.k = 0; };
  p.chargeCancel = () => { CH.on = false; CH.hold = 0; CH.k = 0; };
  p.chargeUp = () => {
    if (!CH.on) return;
    const k = CH.k;
    p.chargeCancel();
    if (canJumpBig() && k > 0.04) superJump(k);
  };
  function superJump(k) {
    const dir = inputDir(_v1) ? _v1 : _v1.set(Math.sin(p.facing), 0, Math.cos(p.facing));
    const v = body.linvel(), t = body.translation();
    const up = 11 + 13 * k, fwd = 2 + 7 * k;
    if (p.mode === 'swim') { p.mode = 'walk'; body.setGravityScale(1, true); }
    body.setLinvel({ x: v.x * 0.5 + dir.x * fwd, y: up, z: v.z * 0.5 + dir.z * fwd }, true);
    ctrl.wasGrounded = false; ctrl.grounded = false; ctrl.airT = 0.01; ctrl.minVy = 0; ctrl.jumpBuf = 0;
    char.squash(0.3 + 0.25 * k);
    puff(_v2.set(t.x, t.y - 0.85, t.z), 3 + Math.round(6 * k), undefined, undefined, 0.6);
    sfx.jump();
    if (k > 0.6) sfx.boing();
    emit('superJump', k);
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
    body.setLinvel({ x: Math.abs(v.x) > max + 0.5 ? approach(v.x, dir.x * max, 4 * dt) : vx, y: vy, z: Math.abs(v.z) > max + 0.5 ? approach(v.z, dir.z * max, 4 * dt) : vz }, true);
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
    ctrl.kickCd -= dt;

    // 제트팩
    let jetting = false;
    if (J.has && !grounded && key('Space') && J.fuel > 0 && ctrl.airT > 0.15) jetting = true;
    if (grounded) J.fuel = Math.min(J.max, J.fuel + dt * 1.8);

    const dir = _v1, has = inputDir(dir);
    const run = key('ShiftLeft', 'ShiftRight');
    const crouch = CH.on && CH.hold > 0.1 && grounded;
    const maxSpeed = (run ? 10 : 6) * (ctrl.wade ? 0.6 : 1) * (jetting ? 1.3 : 1) * (crouch ? 0.3 : 1);
    // 땅에선 살짝 미끄러지듯 (관성), 공중에선 조금만 방향 바꾸기
    const accel = grounded ? 40 : jetting ? 26 : 12;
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

    // 벽에 쾅!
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
      p.startRag(new THREE.Vector3(vx + _v2.x * 7, -1, vz + _v2.z * 7), new THREE.Vector3(0, rand(-1, 1), 0));
      sfx.whoosh();
      emit('slide');
      return;
    }

    // 공 풀장 다이빙
    const bp = town.zones.ballPit;
    if (!ctrl.wasGrounded && ctrl.minVy < -14 && feet < 2.2 && t.x > bp.minX && t.x < bp.maxX && t.z > bp.minZ && t.z < bp.maxZ) {
      emit('ballDive');
      p.startRag(new THREE.Vector3(v.x * 0.5, -4, v.z * 0.5), randSpin(6));
      sfx.splash();
      puff(_v2.set(t.x, 1.2, t.z), 12, undefined, 0xfff3bf);
      p.shake = 0.35;
      return;
    }
    // 착지
    if (grounded && !ctrl.wasGrounded && !tramp) {
      const balls = town.ballHandles.has(gh);
      if (balls && ctrl.minVy < -15) emit('ballDive');
      // 조금만 높은 데서 떨어져도 철퍼덕 (약 5m)
      if (ctrl.minVy < -15.5 || (balls && ctrl.minVy < -15)) {
        p.startRag(new THREE.Vector3(v.x * 0.85, balls ? 2 : 3 + Math.min(4, -ctrl.minVy * 0.12), v.z * 0.85), randSpin(7));
        if (balls) sfx.splash(); else sfx.thud();
        p.shake = Math.min(0.6, -ctrl.minVy / 50);
        puff(_v2.set(t.x, feet + 0.2, t.z), 10, undefined, balls ? 0xfff3bf : undefined);
        return;
      }
      if (ctrl.minVy < -7) { char.squash(-0.25); puff(_v2.set(t.x, feet + 0.1, t.z), 4, undefined, undefined, 0.6); }
    }

    if (tramp && ctrl.trampCd <= 0) {
      const bounce = clamp(Math.abs(ctrl.minVy) * 1.08 + 4, tramp.min ?? 20, 42);
      vy = Math.max(vy, bounce);
      ctrl.trampCd = 0.35; ctrl.minVy = 0;
      tramp.squash = 1;
      char.squash(0.35);
      grounded = false;
      sfx.boing();
      emit('bounce', bounce);
    } else if (grounded && ctrl.jumpBuf > 0 && vy < 5) {
      vy = 10.5; ctrl.jumpBuf = 0; grounded = false;
      char.squash(0.2);
      sfx.jump();
    }

    const idle = grounded && !has && Math.abs(vy) < 1 && hit.timeOfImpact < restToi + 0.08;
    body.setGravityScale(idle ? 0 : 1, true);
    if (idle) vy = (restToi - hit.timeOfImpact) * 12;
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    ctrl.lastVx = vx; ctrl.lastVz = vz; ctrl.lastN = stepN;

    if (!grounded) { ctrl.minVy = Math.min(ctrl.minVy, vy); ctrl.airT += dt; } else { ctrl.minVy = 0; ctrl.airT = 0; }
    ctrl.wasGrounded = grounded;
    ctrl.grounded = grounded;

    // 공·악어 차기
    const sp = Math.hypot(v.x, v.z);
    if (ctrl.kickCd <= 0 && sp > 3.5) {
      for (const d of town.dynamics) {
        if (!d.kick) continue;
        const bt = d.body.translation(), dx = bt.x - t.x, dz = bt.z - t.z, dist = Math.hypot(dx, dz);
        if (dist > d.r + 0.75 || dist < 1e-3 || Math.abs(bt.y - (t.y - 0.3)) > d.r + 1.0) continue;
        if ((dx * v.x + dz * v.z) / (dist * sp) < 0.3) continue;
        const m = d.body.mass(), k = clamp(sp, 4, 11);
        d.body.applyImpulse({ x: (dx / dist) * k * 1.15 * m, y: (4 + k * 0.5) * m, z: (dz / dist) * k * 1.15 * m }, true);
        ctrl.kickCd = 0.45;
        sfx.kick();
        char.squash(0.12);
        emit('kick', d);
        break;
      }
    }

    // 대포
    ctrl.cannonCd -= dt;
    for (const c of town.cannons) {
      if (ctrl.cannonCd <= 0 && d2(t, c.zone) < 1.4 * 1.4 && Math.abs(feet - c.zone.y) < 1.3) { loadCannon(c); return; }
    }
    const fc = town.finalCannon;
    ctrl.lockMsg -= dt;
    if (d2(t, fc.zone) < 2.6 * 2.6 && Math.abs(feet - fc.zone.y) < 2.5) {
      if (fc.unlocked) { emit('finalCannon'); return; }
      if (ctrl.lockMsg <= 0) {
        ctrl.lockMsg = 4;
        toast(`잠겨 있어요 · 미션을 ${game.missions?.unlockAt ?? 8}개 깨면 열려요 <small>(지금 ${game.missions?.doneCount ?? 0}개)</small>`);
        sfx.beep();
      }
    }
    // 바나나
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
      toast('<b>제트팩</b> · 점프한 뒤 Space를 꾹 누르면 날아올라요', 4200);
      sfx.unlock();
      emit('jetpack');
    }
    if (t.y < -25) { p.respawn(); return; }
    if (ctrl.flopReq) { ctrl.flopReq = false; flop(); return; }
    if (ctrl.useReq) { ctrl.useReq = false; interact(); }
  }

  // ── 흐물 중: 공중 조종 ──
  function airControl(dt) {
    const tt = char.torsoBody().translation();
    const w = waterAt(tt.x, tt.z);
    if (w && tt.y < w.surface + 0.3) return;
    if (ray(tt, DOWN, 1.25, GROUPS.qGround)) return;
    if (!inputDir(_v1)) return;
    const acc = (p.flight ? 13 : 7) * dt;
    for (const k in char.rag.bodies) {
      const b = char.rag.bodies[k], v = b.linvel();
      let nx = v.x + _v1.x * acc, nz = v.z + _v1.z * acc;
      const was = Math.hypot(v.x, v.z), now = Math.hypot(nx, nz), cap = Math.max(14, was);
      if (now > cap) { nx *= cap / now; nz *= cap / now; }
      b.setLinvel({ x: nx, y: v.y, z: nz }, true);
    }
  }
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
    if (p.flight) {
      const f = p.flight;
      f.t += dt;

      f.stillT = Math.hypot(lv.x, lv.y, lv.z) < 1.6 ? (f.stillT ?? 0) + dt : 0;
      if (f.t > 0.3 && (wet || f.stillT > 0.6 || tt.y < Math.max(heightAt(tt.x, tt.z), 0) + 0.95)) p.flight = null;
    }
    const bp = town.zones.ballPit;
    if (!p.dived && tt.x > bp.minX && tt.x < bp.maxX && tt.z > bp.minZ && tt.z < bp.maxZ && tt.y < 2.6 && p.ragMinVy < -15) {
      p.dived = true;
      emit('ballDive');
      sfx.splash();
    }
    if (tt.y < -30) { p.respawn(); return; }
    if (!p.flight && char.ragStep(dt)) getUp();
    else if (p.flight) char.rag.t += dt;
  }

  // ── 매 물리 칸 ──
  p.preStep = (dt) => {
    stepN++;
    for (const b of town.bananas) b.cd -= dt;
    if (CH.on) {
      if (p.mode !== 'walk' && p.mode !== 'swim') p.chargeCancel();
      else { CH.hold += dt; CH.k = clamp((CH.hold - 0.1) / 0.9, 0, 1); }
    }
    switch (p.mode) {
      case 'walk': walkStep(dt); break;
      case 'swim': swimStep(dt); break;
      case 'cannon': {
        p.cannonT += dt;
        const c = p.cannon;
        if (c.aimable) {
          const ay = (key('KeyA', 'ArrowLeft') ? 1 : 0) - (key('KeyD', 'ArrowRight') ? 1 : 0);
          const ae = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0);
          if (ay || ae) p.aimCannon(ay * 0.9 * dt, ae * 0.55 * dt);
          c.pivot.position.copy(c.pivotPos).add(_v2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.012));
        } else {
          c.pivot.position.copy(c.pivotPos).add(_v2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.03 + p.cannonT * 0.06));
          if (p.cannonT > 1.1) fireCannon(c);
        }
        break;
      }
      case 'kart': if (ctrl.useReq) p.exitKart(false); break;
      case 'ragdoll': {
        ctrl.jumpBuf -= dt;
        if (ctrl.jumpBuf > 0 && char.rag && char.rag.t > 1.0) {
          const lv = char.torsoBody().linvel();
          if (Math.hypot(lv.x, lv.y, lv.z) < 5) getUp();
        }
        if (char.rag) airControl(dt);
        break;
      }
      default: break;
    }
    ctrl.flopReq = false; ctrl.useReq = false;
  };
  p.postStep = (dt) => {
    if (p.mode === 'ragdoll' && char.rag) ragPost(dt);
    if (p.mode !== 'ending' && p.mode !== 'cannon' && p.mode !== 'away') {
      p.center(_v3);
      for (const g of town.gamepads) if (!g.taken && g.mesh.position.distanceToSquared(_v3) < 1.9 * 1.9) collectPad(g);
    }
  };

  // ── 매 화면 ──
  // 개굴! (C 키, 가끔 혼자서도)
  p.croak = (quiet) => {
    if (!char.face.sac || char.croakT > 0 || p.mode === 'away' || p.mode === 'ending' || !char.root.visible) return;
    char.croak();
    sfx.croak(quiet ? 0.55 : 1);
  };
  p.frame = (dt) => {
    char.update(dt);
    croakIdle -= dt;
    if (croakIdle <= 0) { croakIdle = rand(10, 18); if (p.mode === 'walk' && ctrl.grounded) p.croak(true); }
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
      if (CH.on && CH.hold > 0.1 && ctrl.grounded && (mode === 'idle' || mode === 'walk')) mode = 'crouch';
      char.animate(dt, { vel: v, grounded: ctrl.grounded, mode, steer: 0, charge: CH.k });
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
    } else if (p.mode === 'cannon' && p.cannon && p.cannon.aimable) {
      // 포구 밖으로 머리만 쏙 + 두 팔 번쩍
      const c = p.cannon, s = c.scale ?? 1;
      char.root.quaternion.setFromUnitVectors(UP, c.dir);
      char.root.position.copy(c.pivot.position).addScaledVector(c.dir, 3.0 * s - 0.55);
      const wob = Math.sin(performance.now() / 160) * 0.12;
      char.armL.rotation.set(0, 0, Math.PI - 0.45 + wob); char.armR.rotation.set(0, 0, -Math.PI + 0.45 - wob);
    }
    char.headWorld(_v1);
    if (p.mode !== 'ending' && p.mode !== 'away' && game.started) {
      const h = Math.max(0, _v1.y - 0.6);
      if (h > game.maxHeight) { game.maxHeight = h; emit('height', h); }
    }
    // 가까운 상호작용 (화면 안내용)
    p.near = null;
    if (p.mode === 'walk' || p.mode === 'swim') {
      const t = body.translation();
      const it = nearInteractable(t);
      if (it) p.near = { type: 'custom', text: it.prompt };
      else if (p.mode === 'walk' && nearestKart(t, 3.0)) p.near = { type: 'kart' };
    } else if (p.mode === 'kart') p.near = { type: 'driving' };
    else if (p.mode === 'cannon') p.near = { type: 'cannon' };
    else if (p.mode === 'ragdoll' && char.rag) p.near = p.flight ? { type: 'flight' } : char.rag.t > 1.0 ? { type: 'ragdoll' } : null;
  };

  p.press = (code) => {
    if (p.mode === 'away' || p.mode === 'ending') return;
    if (code === 'Space') { if (p.mode === 'cannon') p.fire(); else ctrl.jumpBuf = 0.15; }
    else if (code === 'KeyF') { if (p.mode === 'kart') p.exitKart(true); else if (p.mode !== 'cannon') ctrl.flopReq = true; }
    else if (code === 'KeyE') { if (p.mode === 'cannon') exitCannon(); else ctrl.useReq = true; }
    else if (code === 'KeyR') { if (p.mode === 'kart') p.kart.reset(); else if (p.mode !== 'cannon') p.respawn(); }
    else if (code === 'KeyC') p.croak();
  };

  // ── 잠깐 사라지기 (상어 배 속) ──
  p.goAway = (pos, why) => {
    if (p.mode === 'kart') p.exitKart(false);
    if (p.cannon) { p.cannon.pivot.position.copy(p.cannon.pivotPos); p.cannon = null; }
    if (char.rag) char.stopRagdoll();
    char.restorePose();
    if (char.root.parent !== scene) scene.attach(char.root);
    body.setEnabled(false);
    char.root.visible = false;
    if (J.on) { J.on = false; setJet(false); }
    p.chargeCancel();
    p.mode = 'away'; p.awayPos.copy(pos); p.awayWhy = why; p.flight = null;
  };
  p.comeBack = (pos, o = {}) => {
    char.root.visible = true;
    if (o.facing != null) p.facing = o.facing;
    if (o.rag) {
      char.root.position.copy(pos);
      char.root.rotation.set(0, p.facing, 0);
      p.mode = 'returning';
      p.startRag(o.vel ?? new THREE.Vector3(), randSpin(5), o.line);
      p.flight = { from: o.flight ?? 'pipe', t: 0, high: false };
    } else {
      body.setEnabled(true);
      body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setGravityScale(1, true);
      p.mode = 'walk';
      ctrl.wasGrounded = true; ctrl.minVy = 0; ctrl.airT = 0;
      char.root.position.copy(pos);
      char.root.rotation.set(0, p.facing, 0);
      if (o.line) popup(o.line);
    }
  };

  p.respawn = (at = SPAWN, facing = SPAWN_FACING) => {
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
    p.mode = 'walk'; p.facing = facing; p.flight = null; ctrl.lastN = -9; ctrl.cannonCd = 0;
    ctrl.minVy = 0; ctrl.wasGrounded = true; ctrl.airT = 0; ctrl.jumpBuf = 0;
    p.chargeCancel();
    if (J.on) { J.on = false; setJet(false); }
    char.root.position.set(at.x, at.y, at.z);
    char.root.rotation.set(0, facing, 0);
    game.cam.yaw = facing + Math.PI;
    if (at === SPAWN) game.cam.pitch = 0.42;
  };
  p.teleport = (x, y, z) => p.respawn(new THREE.Vector3(x, y, z), p.facing);

  char.animate(0.016, { vel: { x: 0, y: 0, z: 0 }, grounded: true, mode: 'idle' });
  char.root.position.copy(SPAWN);
  char.root.rotation.set(0, p.facing, 0);
  return p;
}

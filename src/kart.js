// 카트: Rapier 차량 컨트롤러 (바퀴 4개 레이캐스트 서스펜션)
import { THREE, RAPIER, world, scene, game, GROUPS, mat, canvasTex, clamp, approach, rq, FONT } from './core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { waterAt } from './town.js';
import { sfx, setEngine } from './audio.js';
import { puff, popup, splash } from './fx.js';
import { emit } from './events.js';

const UP = new THREE.Vector3(0, 1, 0);
const WHEELS = [[0.72, 0.85], [-0.72, 0.85], [0.72, -0.78], [-0.72, -0.78]];
const REST = 0.35, RADIUS = 0.32;
const key = (...c) => c.some((k) => game.keys.has(k));
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
export const KART_TUNE = { engine: 1400, reverse: 700, maxF: 21, maxR: 7, brake: 4.5, roll: 0.5 };

export class Kart {
  constructor({ x, z, yaw, color, num }) {
    this.spawn = { x, z, yaw };
    const g = this.group = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.15 });
    const dark = mat(0x23262b, { roughness: 0.6 }), chrome = mat(0xdee2e6, { metalness: 0.9, roughness: 0.2 });
    const add = (m, x, y, z, rx = 0) => { m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
    add(new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.2, 2.25, 3, 0.08), dark), 0, -0.2, 0);
    add(new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.3, 1.5, 4, 0.13), paint), 0, -0.02, 0.1);
    add(new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.26, 0.7, 4, 0.12), paint), 0, 0.0, 1.05, 0.12);
    for (const s of [-1, 1]) add(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.28, 1.05, 3, 0.1), paint), 0.62 * s, -0.05, -0.05);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 1.45), mat(0xffffff, { roughness: 0.5 }));
    add(stripe, 0, 0.135, 0.15);
    const bumper = new THREE.CylinderGeometry(0.075, 0.075, 1.35, 12).rotateZ(Math.PI / 2);
    add(new THREE.Mesh(bumper, dark), 0, -0.12, 1.46);
    add(new THREE.Mesh(bumper, dark), 0, -0.12, -1.22);
    // 좌석
    add(new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.12, 0.62, 3, 0.05), dark), 0, 0.16, -0.36);
    add(new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.72, 0.14, 3, 0.06), dark), 0, 0.5, -0.7, -0.22);
    // 핸들
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), chrome);
    add(col, 0, 0.32, 0.42, 0.9);
    this.wheelIcon = add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 20), dark), 0, 0.5, 0.25, -0.75);
    // 번호판
    const numTex = canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill();
      c.lineWidth = 8; c.strokeStyle = '#212529'; c.stroke();
      c.fillStyle = '#212529'; c.font = `900 84px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(num, 64, 70);
    });
    add(new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.5 })), 0, 0.14, 1.12, -Math.PI / 2 + 0.12);
    // 엔진·배기구·스포일러
    add(new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.36, 0.36, 2, 0.06), mat(0x868e96, { metalness: 0.6, roughness: 0.35 })), 0, 0.12, -1.0);
    for (const s of [-1, 1]) {
      const pipe = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.4, 10), chrome), 0.18 * s, 0.05, -1.3, Math.PI / 2 - 0.25);
      pipe.castShadow = true;
      add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), dark), 0.45 * s, 0.5, -1.05);
    }
    add(new THREE.Mesh(new RoundedBoxGeometry(1.35, 0.07, 0.36, 2, 0.03), paint), 0, 0.73, -1.05, 0.1);
    for (const s of [-1, 1]) {
      const l = add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfffbe6, emissive: 0xfff3bf, emissiveIntensity: 0.8 })), 0.3 * s, 0.03, 1.4);
      l.castShadow = false;
    }
    // 바퀴
    this.wheels = WHEELS.map(([wx, wz], i) => {
      const pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(wx, -0.1 - REST, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, i < 2 ? 0.24 : 0.3, 20).rotateZ(Math.PI / 2), mat(0x1d1f22, { roughness: 0.9 }));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, i < 2 ? 0.26 : 0.32, 12).rotateZ(Math.PI / 2), mat(0xffd43b, { metalness: 0.5, roughness: 0.3 }));
      const tread = new THREE.Mesh(new THREE.TorusGeometry(RADIUS - 0.01, 0.025, 6, 20).rotateY(Math.PI / 2), mat(0x343a40));
      spin.add(tire, hub, tread);
      pivot.add(spin);
      g.add(pivot);
      return { pivot, spin, x: wx, z: wz };
    });
    // 겜브링이 앉는 자리
    this.seat = new THREE.Group();
    this.seat.position.set(0, 0.5, -0.32);
    this.seat.scale.setScalar(0.86);
    g.add(this.seat);
    g.traverse((m) => { if (m.isMesh && m.castShadow !== false) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(g);

    _q.setFromAxisAngle(UP, yaw);
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.9, z).setRotation(rq(_q))
      .setLinearDamping(0.12).setAngularDamping(0.9).setCanSleep(false).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.7, 0.25, 1.2)
      .setMassProperties(150, { x: 0, y: -0.35, z: 0 }, { x: 70, y: 95, z: 35 }, { x: 0, y: 0, z: 0, w: 1 })
      .setFriction(0.4).setRestitution(0.1).setCollisionGroups(GROUPS.kart), this.body);
    const v = this.vehicle = world.createVehicleController(this.body);
    v.indexUpAxis = 1;
    v.setIndexForwardAxis = 2;
    WHEELS.forEach(([wx, wz], i) => {
      v.addWheel({ x: wx, y: -0.1, z: wz }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, RADIUS);
      v.setWheelSuspensionStiffness(i, 32);
      v.setWheelSuspensionCompression(i, 2.4);
      v.setWheelSuspensionRelaxation(i, 3.2);
      v.setWheelMaxSuspensionTravel(i, 0.3);
      v.setWheelFrictionSlip(i, i < 2 ? 3.4 : 2.8);
      v.setWheelSideFrictionStiffness(i, 1.0);
    });
    this.steer = 0; this.driver = null; this.airT = 0; this.flipT = 0; this.prevSpeed = 0; this.sinkT = 0; this.speed = 0;
    this.sync(0);
  }

  heading() {
    _v.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    return Math.atan2(_v.x, _v.z);
  }

  preStep(dt) {
    const v = this.vehicle, b = this.body, T = KART_TUNE;
    const driving = !!this.driver;
    let throttle = 0, steerIn = 0, hand = false;
    if (driving) {
      throttle = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0);
      steerIn = (key('KeyA', 'ArrowLeft') ? 1 : 0) - (key('KeyD', 'ArrowRight') ? 1 : 0);
      hand = key('Space');
    }
    const speed = this.speed = v.currentVehicleSpeed();
    const maxSteer = 0.55 - Math.min(Math.abs(speed) / 28, 1) * 0.3;
    this.steer = approach(this.steer, steerIn * maxSteer, dt * 3.2);
    v.setWheelSteering(0, this.steer);
    v.setWheelSteering(1, this.steer);
    const boost = driving && key('ShiftLeft', 'ShiftRight') ? 1.25 : 1;
    let engine = 0, brake = 0;
    if (throttle > 0) { if (speed < T.maxF * boost) engine = T.engine * boost; if (speed < -1) brake = T.brake; }
    else if (throttle < 0) { if (speed > 1) brake = T.brake; else if (speed > -T.maxR) engine = -T.reverse; }
    else brake = T.roll;
    for (let i = 0; i < 4; i++) {
      v.setWheelEngineForce(i, i >= 2 ? engine : 0);
      v.setWheelBrake(i, hand ? (i >= 2 ? T.brake * 1.4 : 0) : brake);
    }
    v.updateVehicle(dt, undefined, GROUPS.qWheel);

    // 공중 시간
    let contacts = 0;
    for (let i = 0; i < 4; i++) if (v.wheelIsInContact(i)) contacts++;
    if (contacts === 0) this.airT += dt;
    else {
      if (this.airT > 0.3 && driving) {
        emit('kartAir', this.airT);
        if (this.airT > 0.5) popup(`${this.airT.toFixed(1)}초 비행!`);
        sfx.thud();
        puff(_v.copy(b.translation()).setY(b.translation().y - 0.5), 6);
      }
      this.airT = 0;
    }
    // 뒤집힘·충돌
    const r = b.rotation(), upY = 1 - 2 * (r.x * r.x + r.z * r.z);
    const lv = b.linvel(), sp = Math.hypot(lv.x, lv.y, lv.z);
    this.flipT = upY < 0.3 ? this.flipT + dt : 0;
    if (driving && this.prevSpeed - sp > 9) { this.driver.exitKart(true); popup('콰광!'); sfx.thud(); }
    else if (driving && upY < 0.05 && sp > 2) { this.driver.exitKart(true); }
    else if (this.flipT > 1.5 && sp < 3) this.upright();
    this.prevSpeed = sp;
    // 물에 빠짐
    const t = b.translation(), w = waterAt(t.x, t.z);
    if (w && w.deep && t.y < w.surface + 0.2) {
      if (this.sinkT === 0) { splash(_v.set(t.x, w.surface, t.z), 30, 1.2); sfx.bigSplash(); if (this.driver) this.driver.exitKart(true); }
      this.sinkT += dt;
      if (this.sinkT > 2) { this.toSpawn(); popup('카트가 돌아왔어요!'); }
    } else this.sinkT = 0;
    if (t.y < -20) this.toSpawn();
  }

  upright() {
    const t = this.body.translation(), h = this.heading();
    _q.setFromAxisAngle(UP, h);
    this.body.setTranslation({ x: t.x, y: t.y + 1.2, z: t.z }, true);
    this.body.setRotation(rq(_q), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.flipT = 0;
    puff(_v.set(t.x, t.y, t.z), 8);
    sfx.pop();
  }
  toSpawn() {
    const s = this.spawn;
    _q.setFromAxisAngle(UP, s.yaw);
    this.body.setTranslation({ x: s.x, y: 0.9, z: s.z }, true);
    this.body.setRotation(rq(_q), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.sinkT = 0; this.flipT = 0;
    puff(_v.set(s.x, 0.8, s.z), 10);
  }
  reset() { this.upright(); }

  sync() {
    const t = this.body.translation(), r = this.body.rotation(), v = this.vehicle;
    this.group.position.set(t.x, t.y, t.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);
    this.wheels.forEach((w, i) => {
      const len = v.wheelSuspensionLength(i);
      w.pivot.position.y = -0.1 - (Number.isFinite(len) ? clamp(len, 0, REST + 0.05) : REST);
      w.pivot.rotation.y = i < 2 ? this.steer : 0;
      const rot = v.wheelRotation(i);
      if (Number.isFinite(rot)) w.spin.rotation.x = rot;
    });
    this.wheelIcon.rotation.z = -this.steer * 2;
    if (this.driver) setEngine(true, this.speed);
  }
}

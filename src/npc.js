// 팬 주민들: 돌아다니다가 겜브링을 보면 손 흔들고, E를 누르면 사인해 줄 수 있어요
import { THREE, RAPIER, world, scene, game, G, groups, rand, pick, lerpAngle, ray, textTexture } from './core.js';
import { Character } from './character.js';
import { waterAt } from './town.js';
import { sfx } from './audio.js';
import { hearts, sparkles, puff, toast, wordPop } from './fx.js';
import { emit, on } from './events.js';

const NPC_GROUP = groups(G.NPC, G.WORLD | G.PLAYER);
const Q_WORLD = groups(G.NPC, G.WORLD);
const DOWN = { x: 0, y: -1, z: 0 };
const SKINS = [0xffd6ae, 0xf1c27d, 0xe0ac69, 0xffdbc4, 0xc68642, 0xf7d0b0];
const TOPS = [0x4dabf7, 0xff6b6b, 0x51cf66, 0xfcc419, 0xcc5de8, 0x20c997, 0xff922b, 0xf06595, 0x748ffc, 0xffffff, 0x15aabf];
const PANTS = [0x343a40, 0x364fc7, 0x495057, 0x5c3d2e, 0x1864ab, 0x2b8a3e, 0x862e9c];
const HATS = ['hair', 'pigtails', 'beanie', 'cap', 'hair', 'pigtails', 'beanie', 'hair'];
const HAIR = [0x3b2a20, 0x1a1a1a, 0x6b4423, 0xa0522d, 0xd4a017, 0x2b1d14];
const GREET = ['겜브링님이다!!', '헉 진짜 겜브링님?!', '사인해 주세요!!', '영상 잘 보고 있어요!', '구독 눌렀어요!', '어제 영상도 봤어요!', '와 실물 대박!', '겜브링님 팬이에요!'];
const THANKS = ['평생 간직할게요!!', '꺄아 감사합니다!', '가보로 삼을게요!', '오늘 최고의 날!', '사인 받았다~!!', '친구들한테 자랑해야지!'];
const AGAIN = ['또 만났네요!', '사인 고마워요!', '영상 기다릴게요!', '항상 응원해요!', '오늘도 화이팅이에요!'];
const OUCH = ['으악!', '아야야!', '살살요~!', '꺄악!', '어어어?!', '날아간다~!'];
const SMELL = ['윽 무슨 냄새야?!', '킁킁… 으웩!', '방금 누가 뀌었어요?', '코가 아파요~', '겜브링님…?!', '냄새 대박…'];
const FAINT = ['으윽… 냄새…', '꼬르륵… 기절…', '숨을 못 쉬겠어…', '독가스다!!'];
const HELP = ['살려줘요~!', '어푸어푸!', '헤엄 못 쳐요~!', '상어 무서워!!'];

const texCache = new Map();
function bubbleTex(text) {
  if (!texCache.has(text)) texCache.set(text, textTexture(text, { size: 40, pad: 18, bg: 'rgba(255,255,255,0.96)', color: '#2b2b2b', border: '#2b2b2b' }));
  return texCache.get(text);
}
const ICON_EXCL = textTexture('!', { size: 60, pad: 14, bg: '#ffd43b', color: '#7a3b00', border: '#7a3b00', radius: 40 });
const ICON_HEART = textTexture('♥', { size: 52, pad: 14, bg: '#ffffff', color: '#f03e7a', border: '#f03e7a', radius: 40 });
const _v = new THREE.Vector3(), _pp = new THREE.Vector3();

let nextId = 0;
class Npc {
  constructor(zone) {
    this.zone = zone;
    this.id = nextId++;
    const hat = pick(HATS);
    this.char = new Character({ skin: pick(SKINS), top: pick(TOPS), pants: pick(PANTS), hat, hair: pick(HAIR), hatColor: pick(TOPS), hood: Math.random() < 0.3 });
    if (zone.costume) this.char.setCostume(zone.costume);
    this.pos = new THREE.Vector3();
    this.randomPoint(this.pos);
    this.groundSnap();
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.pos.x, this.pos.y, this.pos.z));
    world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.38).setCollisionGroups(NPC_GROUP), this.body);
    this.facing = rand(0, Math.PI * 2);
    this.state = 'idle'; this.t = rand(0.5, 3); this.target = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.signed = false; this.greetCd = rand(0, 3); this.bubbleT = 0; this.mode = 'idle'; this.react = 0; this.reactMode = 'wave'; this.outT = 0;
    this.reactAway = false; this.smellCd = 0; this.floating = false; this.gone = false; this.wetT = 0;
    this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: ICON_EXCL.tex, transparent: true, depthTest: false, fog: false }));
    this.icon.scale.set(0.42 * ICON_EXCL.w / ICON_EXCL.h, 0.42, 1); this.icon.renderOrder = 14;
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, fog: false }));
    this.bubble.renderOrder = 15; this.bubble.visible = false;
    scene.add(this.icon, this.bubble);
    this.char.root.position.copy(this.pos);
  }
  randomPoint(out) {
    const z = this.zone;
    for (let i = 0; i < 20; i++) {
      const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * z.r;
      out.set(z.cx + Math.cos(a) * r, 0, z.cz + Math.sin(a) * r);
      if (z.avoidR && Math.hypot(out.x - z.cx, out.z - z.cz) < z.avoidR) continue;
      return out;
    }
    return out.set(z.cx + z.r * 0.9, 0, z.cz);
  }
  groundSnap() {
    const hit = ray({ x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z }, DOWN, 5, Q_WORLD);
    if (hit) this.pos.y = this.pos.y + 0.8 - hit.timeOfImpact + 0.92;
    else this.pos.y = 0.92;
  }
  pickTarget() {
    const z = this.zone, outside = Math.hypot(this.pos.x - z.cx, this.pos.z - z.cz) > z.r + 2;
    for (let i = 0; i < 6; i++) {
      this.randomPoint(this.target);
      const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < 1) continue;
      const hit = ray({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, { x: dx / d, y: 0, z: dz / d }, d + 0.5, Q_WORLD);
      if (!hit || outside) { this.state = 'walk'; return; }
    }
    this.t = rand(1, 2.5);
  }
  say(text, dur = 2.4) {
    const b = bubbleTex(text);
    this.bubble.material.map = b.tex; this.bubble.material.needsUpdate = true;
    this.bubble.scale.set(0.4 * b.w / b.h, 0.4, 1);
    this.bubble.visible = true; this.bubbleT = dur;
  }
  step(dt, ctx) {
    if (this.gone) return;
    this.smellCd -= dt;
    if (this.char.rag) {
      const wet = this.char.buoyancy(dt, waterAt);
      const tt = this.char.torsoBody().translation(), w = wet ? waterAt(tt.x, tt.z) : null;
      this.wetT = w && w.deep ? this.wetT + dt : 0;
      const done = this.char.ragStep(dt);
      if (tt.y < -30) { this.getUp(); return; }
      if (this.floating) return;
      if (this.wetT > 0) { // 바다에 둥둥: 한참 있다가 집으로
        if (this.wetT > 14) this.getUp();
        else if (Math.random() < dt * 0.3) this.say(pick(HELP), 2);
        return;
      }
      if (done) this.getUp();
      return;
    }
    const pp = ctx.playerPos, dx = pp.x - this.pos.x, dz = pp.z - this.pos.z, dd = dx * dx + dz * dz;
    const near = ctx.playerActive && dd < 36 && Math.abs(pp.y - this.pos.y) < 3;
    this.greetCd -= dt; this.react -= dt;
    let speed = 0;
    if (this.react > 0) {
      this.mode = this.reactMode;
      this.facing = lerpAngle(this.facing, this.reactAway ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
    } else if (near) {
      this.facing = lerpAngle(this.facing, Math.atan2(dx, dz), 1 - Math.exp(-6 * dt));
      this.mode = this.signed ? 'idle' : 'wave';
      if (this.greetCd <= 0 && dd < 30) { this.say(pick(this.signed ? AGAIN : GREET)); this.greetCd = rand(8, 14); }
    } else if (this.state === 'walk') {
      const tx = this.target.x - this.pos.x, tz = this.target.z - this.pos.z, dist = Math.hypot(tx, tz);
      if (dist < 0.35) { this.state = 'idle'; this.t = rand(1.5, 4.5); this.mode = 'idle'; }
      else {
        speed = 1.5;
        this.facing = lerpAngle(this.facing, Math.atan2(tx, tz), 1 - Math.exp(-6 * dt));
        const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
        const wall = ray({ x: this.pos.x, y: this.pos.y - 0.2, z: this.pos.z }, { x: fx, y: 0, z: fz }, 0.9, Q_WORLD);
        if (wall) { this.state = 'idle'; this.t = rand(0.5, 1.5); speed = 0; }
        else { this.pos.x += fx * speed * dt; this.pos.z += fz * speed * dt; this.groundSnap(); }
        this.mode = 'walk';
      }
    } else {
      this.mode = 'idle';
      this.t -= dt;
      if (this.t <= 0) this.pickTarget();
    }
    // 너무 멀리 날아가 버렸으면 집으로
    const z = this.zone;
    this.outT = Math.hypot(this.pos.x - z.cx, this.pos.z - z.cz) > z.r + 3 ? this.outT + dt : 0;
    if (this.outT > 12) this.goHome();
    this.vel.set(Math.sin(this.facing) * speed, 0, Math.cos(this.facing) * speed);
    this.body.setNextKinematicTranslation(this.pos);
  }
  goHome() {
    this.randomPoint(this.pos); this.groundSnap();
    this.body.setTranslation(this.pos, true);
    this.outT = 0; this.state = 'idle'; this.t = 1;
    puff(this.pos, 8);
  }
  frame(dt) {
    const c = this.char;
    if (this.gone) { this.icon.visible = false; this.bubble.visible = false; return; }
    c.update(dt);
    if (c.rag) c.syncRagdoll();
    else {
      c.root.position.copy(this.pos);
      c.root.rotation.set(0, this.facing, 0);
      c.animate(dt, { vel: this.vel, grounded: true, mode: this.mode });
    }
    c.headWorld(_v);
    this.icon.position.set(_v.x, _v.y + 1.0, _v.z);
    this.icon.visible = !c.rag && (!this.signed || this.react > 0);
    this.icon.position.y += Math.sin(performance.now() / 260 + this.pos.x) * 0.06;
    if (this.bubbleT > 0) {
      this.bubbleT -= dt;
      this.bubble.position.set(_v.x, _v.y + (this.icon.visible ? 1.55 : 1.15), _v.z);
      if (this.bubbleT <= 0) this.bubble.visible = false;
    }
  }
  knock(vel, line = pick(OUCH)) {
    if (this.char.rag || this.gone) return;
    this.char.root.position.copy(this.pos);
    this.char.root.rotation.set(0, this.facing, 0);
    this.body.setEnabled(false);
    this.char.startRagdoll(vel, new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 6)));
    this.say(line, 1.8);
    sfx.ouch();
    this.reactAway = false;
    emit('npcKnock', this);
  }
  // 폭발·바람 등으로 밀기 (이미 쓰러져 있으면 더 날아가요)
  push(vel) {
    if (this.gone) return;
    if (!this.char.rag) { this.knock(vel); return; }
    for (const k in this.char.rag.bodies) {
      const b = this.char.rag.bodies[k], v = b.linvel();
      b.setLinvel({ x: v.x + vel.x, y: v.y + vel.y, z: v.z + vel.z }, true);
    }
    this.char.rag.t = Math.min(this.char.rag.t, 0.4); this.char.rag.still = 0;
  }
  // 풍선 매달리면 둥실둥실 (떠 있는 동안은 안 일어나요)
  setFloating(on) {
    if (this.gone || on === this.floating) return;
    this.floating = on;
    if (on && !this.char.rag) this.knock(new THREE.Vector3(0, 3, 0), '어어? 몸이 떠요!');
    if (!on && this.char.rag) { this.char.rag.t = 0; this.char.rag.still = 0; }
  }
  // 방귀 냄새에 기절
  faint(from) {
    if (this.char.rag || this.gone) return;
    _v.set(this.pos.x - from.x, 0, this.pos.z - from.z);
    const l = _v.length() || 1;
    this.knock(new THREE.Vector3((_v.x / l) * 3.5, 3.5, (_v.z / l) * 3.5), pick(FAINT));
    this.char.setExpr('dizzy', 5);
    this.char.headWorld(_v);
    wordPop('기절!', _v.setY(_v.y + 0.9), '#c0eb75', 0.6);
    emit('stinkFaint', this);
  }
  smell() {
    if (this.char.rag || this.gone || this.smellCd > 0) return;
    this.smellCd = 4;
    this.say(pick(SMELL), 2.2);
    this.react = 1.8; this.reactMode = 'wave'; this.reactAway = true;
    this.char.setExpr('dizzy', 1.8);
  }
  // 변기에 빨려 들어가거나 상어한테 먹히면 잠깐 사라져요
  vanish() {
    if (this.gone) return;
    if (this.char.rag) this.char.stopRagdoll();
    this.body.setEnabled(false);
    this.char.root.visible = false;
    this.gone = true; this.floating = false; this.wetT = 0;
  }
  appear(pos, vel) {
    if (!this.gone) return;
    this.gone = false;
    this.char.root.visible = true;
    this.char.root.position.copy(pos);
    this.char.root.rotation.set(0, rand(0, 6.28), 0);
    this.pos.copy(pos);
    this.char.startRagdoll(vel, new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 6)));
    this.say(pick(OUCH), 1.8);
  }
  getUp() {
    const { pos } = this.char.stopRagdoll();
    const w = waterAt(pos.x, pos.z);
    if ((w && w.deep) || pos.y < -3) { this.randomPoint(this.pos); puff(pos, 8); }
    else this.pos.set(pos.x, pos.y + 0.5, pos.z);
    this.groundSnap();
    this.body.setEnabled(true);
    this.body.setTranslation(this.pos, true);
    this.body.setNextKinematicTranslation(this.pos);
    this.char.setExpr('dizzy', 1.6);
    this.state = 'idle'; this.t = 1.6; this.wetT = 0; this.outT = 0;
  }
  talk(player) {
    if (this.char.rag || this.gone) return;
    if (!this.signed) {
      this.signed = true;
      game.signed++;
      this.icon.material.map = ICON_HEART.tex; this.icon.material.needsUpdate = true;
      this.say(pick(THANKS), 3);
      this.react = 2.4; this.reactMode = 'cheer'; this.reactAway = false;
      this.char.setExpr('happy');
      this.char.headWorld(_v);
      hearts(_v, 8); sparkles(_v, 16, 0xffd43b);
      sfx.sparkle(); sfx.cheer();
      player.emote = { mode: 'wave', t: 1.4 };
      toast(`✍️ 사인해 줬어요! <b>${game.signed}</b>명`, 1800);
      emit('sign', game.signed);
    } else {
      this.say(pick(AGAIN));
      this.react = 1.2; this.reactMode = 'wave'; this.reactAway = false;
      player.emote = { mode: 'wave', t: 1 };
    }
  }
}

export function createNpcs(town) {
  const list = [];
  for (const z of town.npcZones) for (let i = 0; i < z.n; i++) list.push(new Npc(z));
  // 방귀 냄새: 크게 뀌면 가까운 주민은 기절, 조금 멀면 코 막고 투덜
  on('fart', (e) => {
    if (e.under) return; // 물속 방귀는 뽀글뽀글만
    for (const n of list) {
      if (n.gone || n.char.rag) continue;
      const d = Math.hypot(n.pos.x - e.pos.x, (n.pos.y - e.pos.y) * 0.7, n.pos.z - e.pos.z);
      if (e.big && d < 2.6 + e.power * 2.6) n.faint(e.pos);
      else if (d < 3 + e.power * 4) n.smell();
    }
  });
  const knockBy = (n, at, vel, minSp, dist, mult, up) => {
    const sp = Math.hypot(vel.x, vel.z, vel.y * 0.5);
    if (sp < minSp) return;
    if ((at.x - n.pos.x) ** 2 + (at.y - n.pos.y) ** 2 * 0.5 + (at.z - n.pos.z) ** 2 > dist * dist) return;
    n.knock(new THREE.Vector3(vel.x * mult, Math.abs(vel.y) * 0.3 + up, vel.z * mult));
  };
  return {
    list,
    step(dt) {
      const pl = game.player;
      const ctx = { playerPos: pl.center(_pp), playerActive: pl.mode === 'walk' || pl.mode === 'swim' };
      const rb = pl.char.rag ? pl.char.torsoBody() : null;
      const pv = pl.mode === 'walk' ? pl.body.linvel() : null;
      const sprint = pv && Math.hypot(pv.x, pv.z) > 7.5;
      for (const n of list) {
        n.step(dt, ctx);
        if (n.char.rag || n.gone) continue;
        // 전력 질주로 팬과 부딪히면 둘 다 꽈당
        if (sprint && pl.mode === 'walk') {
          knockBy(n, ctx.playerPos, pv, 7.5, 1.15, 0.8, 4);
          if (n.char.rag) { pl.bump(); continue; }
        }
        if (rb) knockBy(n, rb.translation(), rb.linvel(), 5, 1.4, 0.7, 4);
        for (const k of game.karts) knockBy(n, k.body.translation(), k.body.linvel(), 6, 2.0, 1.1, 6);
        if (n.char.rag) continue;
        // 굴러오는 공·악어·날아오는 자동차
        for (const d of town.dynamics) if (d.r) knockBy(n, d.body.translation(), d.body.linvel(), d.r > 1 ? 4 : 6, d.r + 0.6, 0.9, 5);
        if (n.char.rag) continue;
        for (const c of game.cars?.list ?? []) if (c.body.isEnabled()) { const t = c.body.translation(); knockBy(n, { x: t.x, y: t.y + 0.8, z: t.z }, c.body.linvel(), 7, 2.4, 0.9, 5); }
      }
    },
    frame(dt) { for (const n of list) n.frame(dt); },
    nearest(pos, max) {
      let best = null, bd = max * max;
      for (const n of list) {
        if (n.char.rag || n.gone) continue;
        const dd = (n.pos.x - pos.x) ** 2 + (n.pos.z - pos.z) ** 2;
        if (dd < bd && Math.abs(n.pos.y - pos.y) < 2) { bd = dd; best = n; }
      }
      return best;
    },
  };
}

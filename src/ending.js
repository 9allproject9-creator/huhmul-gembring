// 엔딩: 초대형 대포 → 하늘로 슝 → 노을·밤하늘·불꽃놀이·팬 메시지 → 기록판
import { THREE, scene, camera, game, rand, pick, clamp, smoothstep, textSprite } from './core.js';
import { setSkyMood } from './sky.js';
import { sfx, setJet } from './audio.js';
import { puff, firework, sparkles, confetti } from './fx.js';
import { CONFIG } from './config.js';
import { emit } from './events.js';

const $ = (id) => document.getElementById(id) ?? document.createElement('div');
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export function createEnding(town, player, missions) {
  const fc = town.finalCannon;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const pos = new THREE.Vector3(), prev = new THREE.Vector3(), start = new THREE.Vector3(), hdir = new THREE.Vector3();
  const cards = [];
  let t = 0, fired = false, fwT = 0, cardT = 0, cardIdx = 0, shown = { c3: false, c2: false, c1: false, go: false, title: false, credits: false }, fwSound = 0;
  const cd = $('countdown'), title = $('endTitle'), credits = $('credits');

  function showCount(text) {
    cd.textContent = text;
    cd.classList.remove('show'); void cd.offsetWidth; cd.classList.add('show');
  }
  function spawnCard() {
    const msg = CONFIG.messages[cardIdx % CONFIG.messages.length];
    cardIdx++;
    const s = textSprite(msg, { size: 46, pad: 26, bg: 'rgba(255,255,255,0.94)', color: '#3a1d00', border: '#ff7a2f', radius: 34 }, 0.48);
    // 카메라에서 보이는 쪽, 겜브링 옆 (제목과 안 겹치게 조금 아래)
    const right = _v.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const toCam = _v2.copy(camera.position).sub(pos).setY(0).normalize();
    const half = s.scale.x / 2;
    const side = (cardIdx % 2 ? 1 : -1) * (half + rand(0.7, 1.4));
    s.position.copy(pos).addScaledVector(right, side).addScaledVector(toCam, rand(-0.5, 0.8));
    s.position.y += rand(-2.0, 0.3);
    s.material.opacity = 0;
    scene.add(s);
    cards.push({ s, life: 0, max: 6.5 });
  }
  function clearCards() { for (const c of cards) { scene.remove(c.s); c.s.material.map.dispose(); c.s.material.dispose(); } cards.length = 0; }

  const api = {
    active: false,
    start() {
      if (api.active) return;
      api.active = true;
      t = 0; fired = false; fwT = 0; cardT = 0; cardIdx = 0;
      shown = { c3: false, c2: false, c1: false, go: false, title: false, credits: false };
      player.mode = 'ending';
      player.body.setEnabled(false);
      player.char.root.visible = false;
      setJet(false);
      document.body.classList.add('cinematic');
      if (document.pointerLockElement) document.exitPointerLock();
      camPos.copy(camera.position);
      camLook.copy(fc.pivotPos);
      sfx.pop();
      emit('endingStart');
    },
    update(dt) {
      if (!api.active) return;
      t += dt;
      const c = player.char;
      // ── 카운트다운 ──
      if (!fired) {
        if (t > 0.5 && !shown.c3) { shown.c3 = true; showCount('3'); sfx.beep(); }
        if (t > 1.3 && !shown.c2) { shown.c2 = true; showCount('2'); sfx.beep(); }
        if (t > 2.1 && !shown.c1) { shown.c1 = true; showCount('1'); sfx.beep(); }
        fc.pivot.position.copy(fc.pivotPos).add(_v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.02 + t * 0.05));
        const a = 0.9 + t * 0.18;
        _v.set(Math.sin(a) * 16, 6 + t, Math.cos(a) * 16).add(fc.pivotPos);
        camPos.lerp(_v, 1 - Math.exp(-3 * dt));
        camLook.lerp(_v2.copy(fc.pivotPos).add(_v.set(0, 3, 0)), 1 - Math.exp(-4 * dt));
        if (t >= 3) {
          fired = true;
          showCount('발사!!!'); sfx.bigBeep(); sfx.boom();
          fc.pivot.position.copy(fc.pivotPos);
          start.copy(fc.muzzle); pos.copy(start); prev.copy(start);
          hdir.set(fc.dir.x, 0, fc.dir.z).normalize();
          c.restorePose();
          c.root.visible = true;
          c.root.position.copy(start);
          c.setExpr('happy');
          puff(fc.muzzle, 30, fc.dir, null, 2.2);
          sparkles(fc.muzzle, 40, 0xffe066, 10);
          player.shake = 1.0;
        }
      }
      // ── 비행 ──
      if (fired) {
        const ft = t - 3;
        prev.copy(pos);
        if (ft < 4) {
          const e = 1 - Math.pow(1 - ft / 4, 3);
          pos.copy(start).addScaledVector(hdir, 28 * e);
          pos.y = start.y + 105 * e;
        } else {
          pos.y += 2.2 * dt;
          pos.x += Math.sin(t * 0.7) * 0.4 * dt;
        }
        const vel = _v.copy(pos).sub(prev).divideScalar(Math.max(dt, 1e-3));
        if (ft < 4.3) {
          const dir = _v2.copy(vel).normalize();
          if (dir.lengthSq() > 0.5) c.root.quaternion.slerp(_q.setFromUnitVectors(UP, dir), 1 - Math.exp(-10 * dt));
          c.animate(dt, { vel, grounded: false, mode: 'superman' });
          if (Math.random() < 0.7) sparkles(pos, 2, pick([0xffe066, 0xff922b, 0xffffff]), 2);
        } else {
          // 하늘에서 화면 보고 손 흔들기
          const yawToCam = Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z);
          _q.setFromAxisAngle(UP, yawToCam);
          c.root.quaternion.slerp(_q, 1 - Math.exp(-3 * dt));
          c.animate(dt, { vel: { x: 0, y: 0, z: 0 }, grounded: true, mode: 'cheer' });
        }
        c.root.position.copy(pos);
        // 카메라
        if (ft < 4.2) {
          _v.copy(pos).add(_v2.set(5, 2.5, 8));
          camPos.lerp(_v, 1 - Math.exp(-(ft < 0.3 ? 3 : 7) * dt));
          camLook.lerp(pos, 1 - Math.exp(-10 * dt));
        } else {
          const a = 0.55 + (ft - 4.2) * 0.1;
          _v.set(Math.sin(a) * 8.5, 0.9 + Math.sin(ft * 0.4) * 0.6, Math.cos(a) * 8.5).add(pos);
          camPos.lerp(_v, 1 - Math.exp(-1.6 * dt));
          camLook.lerp(_v2.copy(pos).setY(pos.y + 0.5), 1 - Math.exp(-4 * dt));
        }
        setSkyMood(clamp(ft / 6, 0, 1) * 0.55 + smoothstep(6, 11, ft) * 0.45);
        // 불꽃놀이
        fwT -= dt;
        if (ft > 3 && fwT <= 0) {
          fwT = rand(0.3, 0.65);
          const fwd = _v.copy(pos).sub(camera.position).setY(0).normalize();
          const right = _v2.set(fwd.z, 0, -fwd.x);
          const p = pos.clone().addScaledVector(fwd, rand(25, 50)).addScaledVector(right, rand(-30, 30));
          p.y += rand(-8, 22);
          firework(p, undefined, 120, rand(1.3, 2.1));
          if (++fwSound % 2) sfx.firework();
        }
        // 팬 메시지
        cardT -= dt;
        if (ft > 5 && cardT <= 0) { cardT = 1.25; spawnCard(); }
        if (ft > 10 && !shown.title) { shown.title = true; $('endTitleMain').textContent = CONFIG.endingTitle; $('endTitleSub').textContent = `- ${CONFIG.maker} -`; title.classList.add('show'); sfx.fanfare(); confetti(pos.clone().add(new THREE.Vector3(0, 2, 0)), 120, 8); }
        if (ft > 16 && !shown.credits) { shown.credits = true; api.showCredits(); }
      }
      for (let i = cards.length - 1; i >= 0; i--) {
        const cc = cards[i];
        cc.life += dt;
        cc.s.position.y += (fired && t > 7.2 ? 2.2 : 0) * dt + 0.35 * dt;
        cc.s.material.opacity = Math.min(1, cc.life / 0.5, (cc.max - cc.life) / 1.0);
        if (cc.life >= cc.max) { scene.remove(cc.s); cc.s.material.map.dispose(); cc.s.material.dispose(); cards.splice(i, 1); }
      }
      game.camOverride = { pos: camPos, look: camLook };
    },
    showCredits() {
      const pads = town.gamepads.filter((g) => g.taken).length;
      const fmt = (s) => `${Math.floor(s / 60)}분 ${String(Math.floor(s % 60)).padStart(2, '0')}초`;
      $('creditStats').innerHTML = [
        ['⏱️', '플레이 시간', fmt(game.elapsed)],
        ['💥', '터뜨린 차', `${game.explosions ?? 0}대`],
        ['🔥', '최고 연쇄 폭발', `${game.cars?.chain.best ?? 0}연쇄`],
        ['💨', '뀐 방귀', `${game.farts ?? 0}번`],
        ['🪰', '호로록 먹은 파리', `${game.flies ?? 0}마리`],
        ['🚀', '최고 높이', `${Math.floor(game.maxHeight)}m`],
        ['✅', '미션', `${missions.doneCount} / ${missions.list.length}`],
        ['✍️', '사인해 준 팬', `${game.signed}명`],
        ['🎮', '황금 게임패드', `${pads} / ${town.gamepads.length}`],
      ].map(([i, k, v]) => `<div class="row"><span>${i} ${k}</span><b>${v}</b></div>`).join('');
      $('creditMaker').textContent = `만든 사람: ${CONFIG.maker}`;
      credits.classList.add('show');
    },
    finish() {
      api.active = false;
      clearCards();
      title.classList.remove('show');
      credits.classList.remove('show');
      document.body.classList.remove('cinematic');
      game.camOverride = null;
      setSkyMood(0);
      player.respawn(new THREE.Vector3(6, town.heightAt(6, 83) + 1.2, 83), Math.PI);
    },
  };
  $('btnContinue').addEventListener('click', (e) => { e.stopPropagation(); api.finish(); sfx.pop(); });
  $('btnRestart').addEventListener('click', (e) => { e.stopPropagation(); location.reload(); });
  return api;
}

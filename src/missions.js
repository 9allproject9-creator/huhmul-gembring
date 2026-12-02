// 미션 10개: 진행판, 빛기둥, 완료 축하, 초대형 대포 열기
import { THREE, scene, game, textSprite } from './core.js';
import { resetBowling } from './town.js';
import { sfx } from './audio.js';
import { toast, popup, confetti, sparkles, puff, firework } from './fx.js';
import { on, emit } from './events.js';

export const UNLOCK_AT = 7;

export function createMissions(town, player) {
  const Z = town.zones, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const list = [
    { id: 'roof', icon: '🏢', title: '분홍 타워 지붕 위에 서기', hint: '트램펄린 공원에서 통통 튀어 올라가요', color: 0xff6b9a, at: Z.roof.pos },
    { id: 'target', icon: '🎯', title: '대포 타고 과녁 안에 떨어지기', hint: '대포 공원의 노란 동그라미로 걸어 들어가요', color: 0xff4d4d, at: town.cannons[0].zone },
    { id: 'dive', icon: '🤿', title: '12m 다이빙대에서 공 풀장으로 풍덩', hint: '노란 경사로로 다이빙대에 올라가서 점프!', color: 0x4dabf7, at: V(-46, 12.4, -50) },
    { id: 'banana', icon: '🍌', title: '바나나 밟고 3번 미끄러지기', goal: 3, hint: '상점가 바닥을 마구 뛰어다녀요', color: 0xffd43b, at: V(5, 0, -30) },
    { id: 'bowling', icon: '🎳', title: '볼링핀 10개 한꺼번에 쓰러뜨리기', goal: 10, hint: '보라색 공을 밀거나 몸으로 날아가요 (초록 발판 = 다시 세우기)', color: 0x9775fa, at: V(-48, 0, 0) },
    { id: 'kart', icon: '🏎️', title: '카트로 0.8초 넘게 날기', hint: '카트에 E로 타고 노란 점프대로 쌩!', color: 0xff922b, at: V(40, 0, -38) },
    { id: 'sign', icon: '✍️', title: '팬 10명에게 사인해 주기', goal: 10, hint: '머리 위에 ! 있는 주민 옆에서 E', color: 0xf783ac },
    { id: 'pad', icon: '🎮', title: '황금 게임패드 5개 모으기', goal: town.gamepads.length, hint: '아주 높은 곳, 호수 위, 숲속 나무집…', color: 0xfcc419 },
    { id: 'tower', icon: '🕰️', title: '시계탑 꼭대기에 서기', hint: '보라색 트램펄린을 차례로 밟아요', color: 0x7950f2, at: Z.tower.pos },
    { id: 'sky', icon: '🚀', title: '50m 높이까지 날아오르기', goal: 50, hint: '트램펄린을 계속 튀거나 제트팩을 써요', color: 0x63e6be },
  ];
  const byId = Object.fromEntries(list.map((m) => [m.id, m]));
  for (const m of list) { m.done = false; m.progress = 0; m.hinted = false; }

  // ── 빛기둥 ──
  const pillarGeo = new THREE.CylinderGeometry(0.55, 0.55, 90, 16, 1, true);
  for (const m of list) {
    if (!m.at) continue;
    const pillar = new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ color: m.color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pillar.position.set(m.at.x, m.at.y + 45, m.at.z);
    const icon = textSprite(m.icon, { size: 64, pad: 16, bg: 'rgba(255,255,255,0.9)', radius: 50, depthTest: false, renderOrder: 12 }, 1.1);
    icon.position.set(m.at.x, m.at.y + 4.2, m.at.z);
    scene.add(pillar, icon);
    m.beacon = { pillar, icon };
  }
  let finalBeacon = null;

  // ── 진행판 (HTML) ──
  const panel = document.getElementById('missionList'), countEl = document.getElementById('missionCount');
  panel.innerHTML = list.map((m) => `<li data-id="${m.id}"><span class="ic">${m.icon}</span><span class="tt">${m.title}</span><span class="pr"></span></li>`).join('');
  const rows = Object.fromEntries(list.map((m) => [m.id, panel.querySelector(`[data-id="${m.id}"]`)]));
  function render() {
    for (const m of list) {
      const row = rows[m.id];
      row.classList.toggle('done', m.done);
      row.querySelector('.pr').textContent = m.done ? '✔' : m.goal ? `${Math.min(m.progress, m.goal)}/${m.goal}` : '';
    }
    countEl.textContent = `${api.doneCount}/${list.length}`;
  }

  const api = {
    list, doneCount: 0,
    complete(id) {
      const m = byId[id];
      if (!m || m.done) return;
      m.done = true; m.progress = m.goal ?? 1;
      api.doneCount++;
      if (m.beacon) { scene.remove(m.beacon.pillar, m.beacon.icon); }
      const c = player.center(new THREE.Vector3());
      confetti(c, 90, 7);
      sparkles(c, 24, 0xffe066, 6);
      sfx.fanfare();
      popup('미션 완료!', '#ffd43b');
      toast(`<b>미션 완료!</b> ${m.icon} ${m.title}<br><small>${api.doneCount} / ${list.length}</small>`, 3400);
      player.char.setExpr('happy');
      rows[m.id].classList.add('flash');
      setTimeout(() => rows[m.id].classList.remove('flash'), 1200);
      render();
      emit('missionDone', m, api.doneCount);
      if (api.doneCount === UNLOCK_AT) setTimeout(unlockFinal, 2200);
      else if (api.doneCount === list.length) setTimeout(() => toast('🏆 <b>미션 10개 전부 완료!</b> 진짜 겜브링 장인!', 4200), 3600);
    },
    progress(id, value) {
      const m = byId[id];
      if (!m || m.done) return;
      if (value > m.progress) { m.progress = value; render(); }
      if (m.goal && m.progress >= m.goal) api.complete(id);
    },
  };

  function unlockFinal() {
    const fc = town.finalCannon;
    if (fc.unlocked) return;
    fc.unlocked = true;
    scene.remove(fc.lock);
    puff(fc.pivotPos, 20, undefined, undefined, 1.6);
    sparkles(fc.pivotPos, 40, 0xb197fc, 8);
    scene.remove(fc.lockSign);
    const s = textSprite(['🚀 초대형 대포 열림!', '보라색 동그라미에 들어가요'], { size: 46, bg: 'rgba(95,61,196,0.92)' }, 1.1);
    s.position.copy(fc.lockSign.position); scene.add(s);
    fc.lockSign = s;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 140, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xb197fc, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pillar.position.set(fc.zone.x, fc.zone.y + 70, fc.zone.z);
    scene.add(pillar);
    finalBeacon = pillar;
    for (let i = 0; i < 4; i++) setTimeout(() => firework(new THREE.Vector3(fc.zone.x + (Math.random() - 0.5) * 20, fc.zone.y + 25 + Math.random() * 10, fc.zone.z - 10), undefined, 90, 1.2), i * 300);
    sfx.unlock();
    toast('🔓 <b>언덕 위 초대형 대포가 열렸어요!</b><br>남쪽 언덕 꼭대기 보라색 빛기둥으로 가요!', 5200);
    emit('unlock');
  }

  // ── 이벤트로 깨는 미션 ──
  let slips = 0;
  on('slip', () => { slips++; api.progress('banana', slips); });
  on('ballDive', () => api.complete('dive'));
  on('flightLanded', (d) => {
    if (d.from !== 'park') return;
    const t = Z.target, dist = Math.hypot(d.x - t.x, d.z - t.z);
    if (dist < t.r) { if (dist < 1.4) popup('정중앙!!', '#ffd43b'); api.complete('target'); }
    else if (dist < t.r + 7) popup('아깝다!');
  });
  on('kartAir', (t) => { if (t >= 0.8) api.complete('kart'); });
  on('sign', (n) => api.progress('sign', n));
  on('gamepad', (n) => api.progress('pad', n));

  // ── 매 물리 칸: 위치로 깨는 미션 ──
  const c = new THREE.Vector3();
  let padCd = 0, lastDown = 0;
  const inZone = (z, p, feet) => p.x > z.minX && p.x < z.maxX && p.z > z.minZ && p.z < z.maxZ && feet > z.minY && feet < z.minY + 3;
  api.step = (dt) => {
    if (!game.started || player.mode === 'ending') return;
    player.center(c);
    const standing = player.mode === 'walk' || player.mode === 'ragdoll';
    if (standing) {
      const feet = player.feetY();
      if (!byId.roof.done && inZone(Z.roof, c, feet)) api.complete('roof');
      if (!byId.tower.done && inZone(Z.tower, c, feet)) api.complete('tower');
    }
    api.progress('sky', Math.floor(game.maxHeight));
    // 볼링
    const b = town.bowling;
    if (b.downCount > lastDown && b.downCount === 10 && !byId.bowling.done) popup('스트라이크!!', '#b197fc');
    lastDown = b.downCount;
    api.progress('bowling', b.downCount);
    padCd -= dt;
    if (padCd <= 0 && player.mode === 'walk' && (c.x - b.pad.x) ** 2 + (c.z - b.pad.z) ** 2 < 1.3 * 1.3 && c.y < 2) {
      padCd = 3;
      resetBowling(b);
      puff(new THREE.Vector3(-47, 0.5, 0), 14);
      popup('핀 다시 세우기!');
      sfx.pop();
    }
    // 처음 근처에 오면 힌트
    for (const m of list) {
      if (m.done || m.hinted || !m.at) continue;
      if ((c.x - m.at.x) ** 2 + (c.z - m.at.z) ** 2 < 14 * 14) { m.hinted = true; toast(`${m.icon} <b>${m.title}</b><br><small>${m.hint}</small>`, 3800); break; }
    }
  };
  api.frame = (dt) => {
    const t = performance.now() / 1000;
    for (const m of list) if (m.beacon && !m.done) { m.beacon.icon.position.y = m.at.y + 4.2 + Math.sin(t * 2 + m.at.x) * 0.25; m.beacon.pillar.material.opacity = 0.16 + Math.sin(t * 3 + m.at.z) * 0.05; }
    if (finalBeacon) finalBeacon.material.opacity = 0.25 + Math.sin(t * 4) * 0.08;
  };
  api.byId = byId;
  render();
  return api;
}

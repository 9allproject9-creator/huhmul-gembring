// 미션 12개: 진행판, 빛기둥, 완료 축하, 언덕 위 초대형 대포 열기
import { THREE, scene, game, textSprite } from './core.js';
import { sfx } from './audio.js';
import { toast, popup, confetti, sparkles, puff, firework } from './fx.js';
import { on, emit } from './events.js';

export const UNLOCK_AT = 8;

export function createMissions(town, player) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const loo = town.loos[0];
  const list = [
    { id: 'cannonCar', icon: '🎯', title: '대포 타고 차 터뜨리기', hint: '바로 앞 대포에 걸어 들어가서 마우스로 조준 → 클릭! 주차장 차 위로 떨어지면 쾅!', color: 0xff4d4d },
    { id: 'chain', icon: '💥', title: '차 5대 연쇄 폭발 (공중에서)', goal: 5, hint: '차가 터지면 위로 뻥! 공중에서 WASD로 다음 차 위에 떨어져요', color: 0xff922b, at: V(-9.6, 0, 31.8), beacon: false },
    { id: 'lot', icon: '🚗', title: '주차장 차 24대 전부 부수기', goal: 24, hint: '대포·방귀·카트로 몽땅! (초록 발판 = 차 다시 세우기)', color: 0xfcc419, at: V(9.6, 0, 43.2), beacon: false },
    { id: 'fartFly', icon: '💨', title: '방귀로 10m 날아오르기', hint: 'Q를 꾹 눌러 모았다가 떼면 뿌우웅! 공중에서 또 뀌면 더 높이', color: 0x94d82d },
    { id: 'stink', icon: '🤢', title: '방귀로 주민 3명 기절시키기', goal: 3, hint: '주민 바로 옆에서 Q를 꾹 모았다가 큰 방귀!', color: 0x82c91e },
    { id: 'balloon', icon: '🎈', title: '풍선으로 자동차 띄우기', hint: '상점가의 벌룬건을 줍고, 자동차에 풍선 3방!', color: 0xf783ac, at: town.balloonGun.pos },
    { id: 'flush', icon: '🚽', title: '대왕 변기 하수구 여행', hint: '경사로로 올라가 변기 속에 풍덩 → E! 하수구 타고 바다로 슝~', color: 0x4dabf7, at: V(town.toilet.x, town.toilet.rimY, town.toilet.z) },
    { id: 'costume', icon: '👕', title: '간이 화장실 옷 3번 갈아입기', goal: 3, hint: '파란 간이 화장실 문 앞에서 E', color: 0x3bc9db, at: loo ? V(loo.front.x, 0, loo.front.z) : null },
    { id: 'fly', icon: '🪰', title: '파리 10마리 호로록', goal: 10, hint: '쓰레기통·화장실·변기 근처 윙윙 소리 나는 곳에 다가가면 혀로 쭉~ 호로록!', color: 0x868e96 },
    { id: 'goal', icon: '⚽', title: '대왕 축구공으로 골 넣기', hint: '축구장의 커다란 공을 몸으로 밀거나 차서 골대로!', color: 0x51cf66, at: town.soccer.home },
    { id: 'shark', icon: '🦈', title: '상어한테 잡아먹히기', hint: '바다 멀리 헤엄쳐 나가서 기다려 봐요… 둥… 둥…', color: 0x339af0, at: V(-4, 0, -72) },
    { id: 'pad', icon: '🎮', title: `황금 게임패드 ${town.gamepads.length}개 모으기`, goal: town.gamepads.length, hint: '아주 높은 곳, 섬, 지붕 위, 변기 옆…', color: 0xffd43b },
  ];
  const byId = Object.fromEntries(list.map((m) => [m.id, m]));
  for (const m of list) { m.done = false; m.progress = 0; m.hinted = false; }

  // ── 빛기둥 ──
  const pillarGeo = new THREE.CylinderGeometry(0.55, 0.55, 90, 16, 1, true);
  for (const m of list) {
    if (!m.at || m.beacon === false) continue;
    const pillar = new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ color: m.color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pillar.position.set(m.at.x, m.at.y + 45, m.at.z);
    const icon = textSprite(m.icon, { size: 64, pad: 16, bg: 'rgba(255,255,255,0.9)', radius: 50, depthTest: false, renderOrder: 12 }, 1.1);
    icon.position.set(m.at.x, m.at.y + 4.2, m.at.z);
    scene.add(pillar, icon);
    m.beacon = { pillar, icon };
  }
  let finalBeacon = null;

  // ── 진행판 (HTML) ──
  const panel = document.getElementById('missionList') ?? document.createElement('ul'), countEl = document.getElementById('missionCount') ?? document.createElement('span');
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
    list, doneCount: 0, unlockAt: UNLOCK_AT,
    complete(id) {
      const m = byId[id];
      if (!m || m.done) return;
      m.done = true; m.progress = m.goal ?? 1;
      api.doneCount++;
      if (m.beacon) scene.remove(m.beacon.pillar, m.beacon.icon);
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
      else if (api.doneCount === list.length) setTimeout(() => toast(`🏆 <b>미션 ${list.length}개 전부 완료!</b> 진짜 겜브링 장인!`, 4200), 3600);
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
    toast('🔓 <b>언덕 위 초대형 대포가 열렸어요!</b><br>주차장 너머 언덕 꼭대기, 보라색 빛기둥으로 가요!', 5200);
    emit('unlock');
  }

  // ── 이벤트로 깨는 미션 ──
  let stinks = 0, costumes = 0;
  on('carHit', (d) => { if (d.from === 'cannon') api.complete('cannonCar'); });
  on('chain', (n) => { if (n >= 2) api.progress('chain', n); });
  on('lotCount', (destroyed) => api.progress('lot', destroyed));
  on('fartHigh', () => api.complete('fartFly'));
  on('stinkFaint', () => { stinks++; api.progress('stink', stinks); });
  on('carFloat', () => api.complete('balloon'));
  on('flushed', (d) => { if (d.player) api.complete('flush'); });
  on('costume', () => { costumes++; api.progress('costume', costumes); });
  on('fly', (n) => api.progress('fly', n));
  on('goal', () => api.complete('goal'));
  on('sharkEat', (d) => { if (d.who === 'player') api.complete('shark'); });
  on('gamepad', (n) => api.progress('pad', n));

  // ── 처음 근처에 오면 힌트 ──
  const c = new THREE.Vector3();
  let hintCd = 0;
  api.step = (dt) => {
    if (!game.started || player.mode === 'ending') return;
    hintCd -= dt;
    if (hintCd > 0) return;
    player.center(c);
    for (const m of list) {
      if (m.done || m.hinted || !m.at) continue;
      if ((c.x - m.at.x) ** 2 + (c.z - m.at.z) ** 2 < 12 * 12) { m.hinted = true; hintCd = 6; toast(`${m.icon} <b>${m.title}</b><br><small>${m.hint}</small>`, 3800); break; }
    }
  };
  api.frame = () => {
    const t = performance.now() / 1000;
    for (const m of list) if (m.beacon && !m.done) { m.beacon.icon.position.y = m.at.y + 4.2 + Math.sin(t * 2 + m.at.x) * 0.25; m.beacon.pillar.material.opacity = 0.16 + Math.sin(t * 3 + m.at.z) * 0.05; }
    if (finalBeacon) finalBeacon.material.opacity = 0.25 + Math.sin(t * 4) * 0.08;
  };
  api.byId = byId;
  render();
  return api;
}

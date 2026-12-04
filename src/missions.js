// 미션 12개: 진행판, 빛기둥, 완료 알림, 언덕 위 초대형 대포 열기
import { THREE, scene, game, textSprite } from './core.js';
import { sfx } from './audio.js';
import { toast, popup, puff, firework } from './fx.js';
import { on, emit } from './events.js';

export const UNLOCK_AT = 8;
const HEIGHT_GOAL = 30, KNOCK_GOAL = 5, BOUNCE_GOAL = 30;

export function createMissions(town, player) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const list = [
    { id: 'cannonCar', title: '대포 타고 차 터뜨리기', hint: '앞에 있는 대포에 걸어 들어가서 마우스로 조준하고 클릭. 주차장 차 위로 떨어지면 터져요', color: 0xd9480f },
    { id: 'chain', title: '공중에서 차 5대 연쇄 폭발', goal: 5, hint: '차가 터지면 위로 튕겨 올라요. 떨어지는 동안 WASD로 다음 차 위에 내려요', color: 0xe8590c, at: V(-9.6, 0, 31.8), beacon: false },
    { id: 'lot', title: '주차장 차 24대 전부 부수기', goal: 24, hint: '대포·카트·연쇄 폭발로 전부. 초록 발판을 밟으면 새 차가 들어와요', color: 0xf08c00, at: V(9.6, 0, 43.2), beacon: false },
    { id: 'height', title: `${HEIGHT_GOAL}m 높이까지 올라가기`, hint: '폭발 반동, 슈퍼 트램펄린, 제트팩… 무엇이든', color: 0x7950f2 },
    { id: 'kartCar', title: '카트로 차 들이받기', hint: '광장의 카트를 타고(E) 주차장 차에 전속력으로', color: 0x1c7ed6, at: town.kartSpawns?.[0] ? V(town.kartSpawns[0].x, 0, town.kartSpawns[0].z) : null },
    { id: 'knock', title: `주민 ${KNOCK_GOAL}명 넘어뜨리기`, goal: KNOCK_GOAL, hint: '달려서 부딪히거나, 날아가다 부딪히거나, 근처에서 차를 터뜨려요', color: 0x868e96 },
    { id: 'balloon', title: '풍선총으로 자동차 띄우기', hint: '상점가의 풍선총을 줍고 자동차에 풍선 3방', color: 0xc2255c, at: town.balloonGun.pos },
    { id: 'bounce', title: '트램펄린으로 하늘 높이 튀어오르기', hint: '높은 데서 트램펄린에 떨어질수록 더 높이 튀어요', color: 0x2f9e44 },
    { id: 'fly', title: '파리 10마리 잡아먹기', goal: 10, hint: '쓰레기통 근처에서 윙윙 소리가 나면 다가가요. 혀가 알아서 잡아요', color: 0x495057 },
    { id: 'goal', title: '큰 축구공으로 골 넣기', hint: '경기장의 커다란 공을 몸으로 밀거나 차서 골대로', color: 0x37b24d, at: town.soccer.home },
    { id: 'shark', title: '상어한테 잡아먹히기', hint: '바다 멀리 헤엄쳐 나가서 기다려 봐요', color: 0x1971c2, at: V(-4, 0, -72) },
    { id: 'pad', title: `황금 게임패드 ${town.gamepads.length}개 모으기`, goal: town.gamepads.length, hint: '아주 높은 곳, 섬, 지붕 위…', color: 0xe6b84a },
  ];
  list.forEach((m, i) => { m.no = i + 1; m.done = false; m.progress = 0; m.hinted = false; });
  const byId = Object.fromEntries(list.map((m) => [m.id, m]));

  // ── 빛기둥 (번호 표시) ──
  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.45, 90, 12, 1, true);
  for (const m of list) {
    if (!m.at || m.beacon === false) continue;
    const pillar = new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ color: m.color, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pillar.position.set(m.at.x, m.at.y + 45, m.at.z);
    const icon = textSprite(String(m.no), { size: 54, pad: 18, bg: 'rgba(20,24,28,0.82)', radius: 50, depthTest: false, renderOrder: 12 }, 0.8);
    icon.position.set(m.at.x, m.at.y + 4.2, m.at.z);
    scene.add(pillar, icon);
    m.beacon = { pillar, icon };
  }
  let finalBeacon = null;

  // ── 진행판 (HTML) ──
  const panel = document.getElementById('missionList') ?? document.createElement('ul'), countEl = document.getElementById('missionCount') ?? document.createElement('span');
  panel.innerHTML = list.map((m) => `<li data-id="${m.id}"><span class="ic">${m.no}</span><span class="tt">${m.title}</span><span class="pr"></span></li>`).join('');
  const rows = Object.fromEntries(list.map((m) => [m.id, panel.querySelector(`[data-id="${m.id}"]`) ?? document.createElement('li')]));
  function render() {
    for (const m of list) {
      const row = rows[m.id], pr = row.querySelector('.pr');
      row.classList.toggle('done', m.done);
      if (pr) pr.textContent = m.done ? '완료' : m.goal ? `${Math.min(m.progress, m.goal)}/${m.goal}` : '';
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
      sfx.fanfare();
      toast(`<b>미션 완료</b> · ${m.title}<br><small>${api.doneCount} / ${list.length}</small>`, 3400);
      rows[m.id].classList.add('flash');
      setTimeout(() => rows[m.id].classList.remove('flash'), 1200);
      render();
      emit('missionDone', m, api.doneCount);
      if (api.doneCount === UNLOCK_AT) setTimeout(unlockFinal, 2200);
      else if (api.doneCount === list.length) setTimeout(() => toast(`<b>미션 ${list.length}개 전부 완료</b>`, 4200), 3600);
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
    scene.remove(fc.lockSign);
    const s = textSprite(['초대형 대포 열림', '보라색 원 안으로 들어가요'], { size: 44, bg: 'rgba(20,24,28,0.82)' }, 1.0);
    s.position.copy(fc.lockSign.position); scene.add(s);
    fc.lockSign = s;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 140, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xb197fc, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pillar.position.set(fc.zone.x, fc.zone.y + 70, fc.zone.z);
    scene.add(pillar);
    finalBeacon = pillar;
    for (let i = 0; i < 3; i++) setTimeout(() => firework(new THREE.Vector3(fc.zone.x + (Math.random() - 0.5) * 20, fc.zone.y + 25 + Math.random() * 10, fc.zone.z - 10), undefined, 90, 1.2), i * 300);
    sfx.unlock();
    toast('<b>언덕 위 초대형 대포가 열렸어요</b><br><small>주차장 너머 언덕 꼭대기, 보라색 빛기둥</small>', 5200);
    emit('unlock');
  }

  // ── 이벤트로 깨는 미션 ──
  let knocks = 0;
  on('carHit', (d) => {
    if (d.from === 'cannon') api.complete('cannonCar');
    if (d.kart) api.complete('kartCar');
  });
  on('chain', (n) => { if (n >= 2) api.progress('chain', n); });
  on('lotCount', (destroyed) => api.progress('lot', destroyed));
  on('height', (h) => { if (h >= HEIGHT_GOAL) api.complete('height'); });
  on('npcKnock', () => { if (game.started) { knocks++; api.progress('knock', knocks); } });
  on('carFloat', () => api.complete('balloon'));
  on('bounce', (v) => { if (v >= BOUNCE_GOAL) api.complete('bounce'); });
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
      if ((c.x - m.at.x) ** 2 + (c.z - m.at.z) ** 2 < 12 * 12) { m.hinted = true; hintCd = 6; toast(`<b>${m.no}. ${m.title}</b><br><small>${m.hint}</small>`, 3800); break; }
    }
  };
  api.frame = () => {
    const t = performance.now() / 1000;
    for (const m of list) if (m.beacon && !m.done) { m.beacon.icon.position.y = m.at.y + 4.2 + Math.sin(t * 2 + m.at.x) * 0.15; m.beacon.pillar.material.opacity = 0.12 + Math.sin(t * 3 + m.at.z) * 0.03; }
    if (finalBeacon) finalBeacon.material.opacity = 0.22 + Math.sin(t * 4) * 0.06;
  };
  api.byId = byId;
  render();
  return api;
}

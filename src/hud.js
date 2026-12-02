// 화면 정보: 기록, 안내 문구, 제트팩 연료, 미니맵, 도움말
import { game } from './core.js';
import { ROADS } from './town.js';

const $ = (id) => document.getElementById(id);
const WORLD = 224, HALF = WORLD / 2;

export function createHud(town, player, missions) {
  const el = { flops: $('statFlops'), height: $('statHeight'), sign: $('statSign'), pad: $('statPad'), time: $('statTime'), prompt: $('prompt'), fuel: $('fuel'), fuelBar: $('fuelBar'), help: $('help'), panel: $('missions') };

  // ── 미니맵: 바닥은 한 번만 그려 두기 ──
  const mm = $('minimap'), S = mm.width, k = S / WORLD;
  const P = (x, z) => [(x + HALF) * k, (z + HALF) * k];
  const base = document.createElement('canvas'); base.width = base.height = S;
  {
    const c = base.getContext('2d');
    c.fillStyle = '#86cf6a'; c.fillRect(0, 0, S, S);
    // 언덕
    let [hx, hz] = P(0, 98);
    const hg = c.createRadialGradient(hx, hz, 4, hx, hz, 46 * k);
    hg.addColorStop(0, '#c3eea0'); hg.addColorStop(1, 'rgba(195,238,160,0)');
    c.fillStyle = hg; c.fillRect(0, 0, S, S);
    // 숲
    c.fillStyle = '#4f9e48'; { const [x0, z0] = P(-110, -62), [x1, z1] = P(-68, 64); c.fillRect(x0, z0, x1 - x0, z1 - z0); }
    // 호수
    c.fillStyle = '#e3cf98'; c.beginPath(); { const [x, z] = P(0, -84); c.ellipse(x, z, 54 * 1.28 * k, 15 * 1.35 * k, 0, 0, 7); } c.fill();
    c.fillStyle = '#4dabf7'; c.beginPath(); { const [x, z] = P(0, -84); c.ellipse(x, z, 54 * 1.16 * k, 15 * 1.16 * k, 0, 0, 7); } c.fill();
    // 레이스 트랙
    c.strokeStyle = '#c49a6c'; c.lineWidth = 8 * k; c.beginPath(); { const [x, z] = P(88, 0); c.ellipse(x, z, 16 * k, 40 * k, 0, 0, 7); } c.stroke();
    // 도로
    c.fillStyle = '#9aa0a8';
    for (const r of ROADS) {
      { const [x0, z0] = P(r - 4, -64), [x1, z1] = P(r + 4, 64); c.fillRect(x0, z0, x1 - x0, z1 - z0); }
      { const [x0, z0] = P(-64, r - 4), [x1, z1] = P(64, r + 4); c.fillRect(x0, z0, x1 - x0, z1 - z0); }
    }
    // 건물·구역
    for (const r of town.rects) {
      c.fillStyle = r.c;
      const [x, z] = P(r.x, r.z);
      if (r.round) { c.beginPath(); c.arc(x, z, r.w / 2 * k, 0, 7); c.fill(); }
      else c.fillRect(x - r.w / 2 * k, z - r.d / 2 * k, r.w * k, r.d * k);
    }
    // 미끄럼틀
    c.strokeStyle = '#4dabf7'; c.lineWidth = 3 * k; c.beginPath(); { const [a, b] = P(-9, 92); c.moveTo(a, b); } { const [a, b] = P(-24, 82); c.lineTo(a, b); } { const [a, b] = P(-40, 66); c.lineTo(a, b); } c.stroke();
  }
  const ctx = mm.getContext('2d');
  let mmT = 0;
  function drawMap() {
    ctx.drawImage(base, 0, 0);
    const dot = (x, z, r, fill, stroke) => { const [a, b] = P(x, z); ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke(); } };
    // 게임패드
    for (const g of town.gamepads) if (!g.taken) dot(g.pos.x, g.pos.z, 4, '#ffd43b', '#7a5200');
    // 주민
    for (const n of game.npcs.list) if (!n.signed) dot(n.pos.x, n.pos.z, 3.2, '#fff3bf', '#e8590c');
    // 카트
    for (const kt of game.karts) { const t = kt.body.translation(); dot(t.x, t.z, 4, '#ff6b6b', '#fff'); }
    // 미션
    ctx.font = `${Math.round(S * 0.055)}px "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const m of missions.list) {
      if (m.done || !m.at) continue;
      const [a, b] = P(m.at.x, m.at.z);
      ctx.beginPath(); ctx.arc(a, b, S * 0.04, 0, 7); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
      ctx.fillText(m.icon, a, b + 1);
    }
    const fc = town.finalCannon;
    { const [a, b] = P(fc.zone.x, fc.zone.z); ctx.beginPath(); ctx.arc(a, b, S * 0.045, 0, 7); ctx.fillStyle = fc.unlocked ? '#b197fc' : 'rgba(255,255,255,0.7)'; ctx.fill(); ctx.fillText(fc.unlocked ? '🚀' : '🔒', a, b + 1); }
    // 겜브링 (화살표)
    const c = player.center({ x: 0, y: 0, z: 0, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } });
    const [px, pz] = P(c.x, c.z);
    const f = player.mode === 'kart' && player.kart ? player.kart.heading() : player.facing;
    // 카메라가 보는 쪽 부채꼴
    const yaw = game.cam.yaw, va = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
    ctx.beginPath(); ctx.moveTo(px, pz); ctx.arc(px, pz, S * 0.13, va - 0.55, va + 0.55); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
    ctx.save(); ctx.translate(px, pz); ctx.rotate(Math.atan2(Math.cos(f), Math.sin(f)));
    const s = S * 0.045;
    ctx.beginPath(); ctx.moveTo(s * 1.3, 0); ctx.lineTo(-s, s * 0.85); ctx.lineTo(-s * 0.45, 0); ctx.lineTo(-s, -s * 0.85); ctx.closePath();
    ctx.fillStyle = '#ff7a2f'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
  }

  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let lastPrompt = '';
  const api = {
    update(dt) {
      el.flops.textContent = game.flops;
      el.height.textContent = Math.floor(game.maxHeight);
      el.sign.textContent = game.signed;
      el.pad.textContent = town.gamepads.filter((g) => g.taken).length;
      el.time.textContent = fmt(game.elapsed);
      // 안내 문구
      const n = player.near;
      let txt = '';
      if (n?.type === 'npc') txt = n.signed ? '<kbd>E</kbd> 인사하기' : '<kbd>E</kbd> 사인해 주기 ✍️';
      else if (n?.type === 'kart') txt = '<kbd>E</kbd> 카트 타기 🏎️';
      else if (n?.type === 'driving') txt = '<kbd>E</kbd> 내리기 &nbsp; <kbd>F</kbd> 슝~ 탈출 &nbsp; <kbd>R</kbd> 똑바로 &nbsp; <kbd>Space</kbd> 드리프트';
      else if (n?.type === 'ragdoll') txt = '<kbd>Space</kbd> 일어나기';
      if (txt !== lastPrompt) { el.prompt.innerHTML = txt; el.prompt.classList.toggle('show', !!txt); lastPrompt = txt; }
      // 제트팩
      el.fuel.classList.toggle('show', player.jet.has && player.mode !== 'ending');
      el.fuelBar.style.width = `${(player.jet.fuel / player.jet.max) * 100}%`;
      mmT -= dt;
      if (mmT <= 0) { mmT = 0.08; drawMap(); }
    },
    toggleHelp() { el.help.classList.toggle('show'); },
    toggleMissions() { el.panel.classList.toggle('mini'); },
  };
  return api;
}

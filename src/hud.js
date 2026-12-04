// 화면 정보 (최소한만): 안내 문구, 슈퍼 점프 힘, 제트팩 연료, 주차장 기록, 미니맵, 도움말
import { game } from './core.js';
import { ROADS, LOT, SEA_EDGE } from './town.js';

const $ = (id, tag = 'div') => document.getElementById(id) ?? document.createElement(tag);
const WORLD = 224, HALF = WORLD / 2;
// 미니맵 색은 칙칙하게 (채도 낮추기)
function mute(c, s = 0.45, l = 0.92) {
  const n = typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const y = 0.3 * r + 0.59 * g + 0.11 * b;
  r = (y + (r - y) * s) * l; g = (y + (g - y) * s) * l; b = (y + (b - y) * s) * l;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function createHud(town, player, missions) {
  const el = {
    chain: $('statChain'),
    prompt: $('prompt'), fuel: $('fuel'), fuelBar: $('fuelBar'), charge: $('charge'), chargeBar: $('chargeBar'),
    lot: $('lotBadge'), lotN: $('lotN'), balloon: $('balloonInd'), help: $('help'), panel: $('missions'),
  };

  // ── 미니맵: 바닥은 한 번만 그려 두기 ──
  const mm = $('minimap', 'canvas'), S = mm.width, k = S / WORLD;
  const P = (x, z) => [(x + HALF) * k, (z + HALF) * k];
  const base = document.createElement('canvas'); base.width = base.height = S;
  {
    const c = base.getContext('2d');
    c.fillStyle = '#6f8a5a'; c.fillRect(0, 0, S, S);
    // 언덕 (남쪽 끝)
    const [hx, hz] = P(0, 98);
    const hg = c.createRadialGradient(hx, hz, 4, hx, hz, 50 * k);
    hg.addColorStop(0, '#93a878'); hg.addColorStop(1, 'rgba(147,168,120,0)');
    c.fillStyle = hg; c.fillRect(0, 0, S, S);
    // 바다 + 모래사장
    { const [, z0] = P(0, SEA_EDGE - 0.5), [, zs] = P(0, -52); c.fillStyle = '#c9b98f'; c.fillRect(0, zs, S, z0 - zs + 2); }
    { const [, z0] = P(0, SEA_EDGE); c.fillStyle = '#4b7896'; c.fillRect(0, 0, S, z0); }
    { const [x, z] = P(-46, -88); c.fillStyle = '#c9b98f'; c.beginPath(); c.arc(x, z, 10 * k, 0, 7); c.fill(); c.fillStyle = '#6f8a5a'; c.beginPath(); c.arc(x, z, 6 * k, 0, 7); c.fill(); }
    // 도로
    c.fillStyle = '#8b8f94';
    for (const [x0, z0, x1, z1] of ROADS) {
      const [a, b] = P(Math.min(x0, x1) - 4, Math.min(z0, z1) - 4), [e, f] = P(Math.max(x0, x1) + 4, Math.max(z0, z1) + 4);
      c.fillRect(a, b, e - a, f - b);
    }
    // 주차장
    { const [a, b] = P(LOT.x0, LOT.z0), [e, f] = P(LOT.x1, LOT.z1 + 2); c.fillStyle = '#50565b'; c.fillRect(a, b, e - a, f - b); }
    // 건물·구역
    for (const r of town.rects) {
      c.fillStyle = mute(r.c);
      const [x, z] = P(r.x, r.z);
      if (r.round) { c.beginPath(); c.arc(x, z, (r.w / 2) * k, 0, 7); c.fill(); }
      else c.fillRect(x - (r.w / 2) * k, z - (r.d / 2) * k, r.w * k, r.d * k);
    }
  }
  const ctx = mm.getContext('2d');
  let mmT = 0;
  const cv = { x: 0, y: 0, z: 0, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } };
  function drawMap() {
    ctx.drawImage(base, 0, 0);
    const dot = (x, z, r, fill, stroke) => { const [a, b] = P(x, z); ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke(); } };
    // 자동차 (주차장 = 빨강, 길가 = 주황)
    for (const car of game.cars?.list ?? []) {
      if (!car.alive || car.barrel) continue;
      const t = car.body.translation();
      const [a, b] = P(t.x, t.z);
      ctx.fillStyle = car.kind === 'lot' ? '#e8e2d0' : '#b9b3a3';
      ctx.fillRect(a - 2.2, b - 3, 4.4, 6);
    }
    // 게임패드
    for (const g of town.gamepads) if (!g.taken) dot(g.pos.x, g.pos.z, 3.2, '#e6b84a', '#00000080');
    // 카트
    for (const kt of game.karts) { const t = kt.body.translation(); dot(t.x, t.z, 3, '#9fb8c8'); }
    // 미션 (번호)
    ctx.font = `800 ${Math.round(S * 0.042)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const m of missions.list) {
      if (m.done || !m.at) continue;
      const [a, b] = P(m.at.x, m.at.z);
      ctx.beginPath(); ctx.arc(a, b, S * 0.034, 0, 7); ctx.fillStyle = 'rgba(20,24,28,0.8)'; ctx.fill();
      ctx.fillStyle = '#f1f3f5'; ctx.fillText(String(m.no), a, b + 1);
    }
    const fc = town.finalCannon;
    { const [a, b] = P(fc.zone.x, fc.zone.z); ctx.beginPath(); ctx.arc(a, b, S * 0.03, 0, 7); ctx.fillStyle = fc.unlocked ? '#b197fc' : 'rgba(20,24,28,0.6)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = fc.unlocked ? '#fff' : 'rgba(255,255,255,0.5)'; ctx.stroke(); }
    // 겜브링 (화살표)
    const c = player.center(cv);
    const [px, pz] = P(c.x, c.z);
    const f = player.mode === 'kart' && player.kart ? player.kart.heading() : player.facing;
    const yaw = game.cam.yaw, va = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
    ctx.beginPath(); ctx.moveTo(px, pz); ctx.arc(px, pz, S * 0.13, va - 0.55, va + 0.55); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
    ctx.save(); ctx.translate(px, pz); ctx.rotate(Math.atan2(Math.cos(f), Math.sin(f)));
    const s = S * 0.045;
    ctx.beginPath(); ctx.moveTo(s * 1.3, 0); ctx.lineTo(-s, s * 0.85); ctx.lineTo(-s * 0.45, 0); ctx.lineTo(-s, -s * 0.85); ctx.closePath();
    ctx.fillStyle = '#f2b33d'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#1b1e22'; ctx.stroke();
    ctx.restore();
  }

  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let lastPrompt = '', lastLot = -1;
  const api = {
    update(dt) {
      el.chain.textContent = game.cars?.chain.best ?? 0;
      // 안내 문구
      const n = player.near;
      let txt = '';
      if (n?.type === 'custom') txt = n.text;
      else if (n?.type === 'kart') txt = '<kbd>E</kbd> 카트 타기';
      else if (n?.type === 'driving') txt = '<kbd>E</kbd> 내리기 &nbsp; <kbd>F</kbd> 뛰어내리기 &nbsp; <kbd>Space</kbd> 드리프트';
      else if (n?.type === 'cannon') txt = '<kbd>마우스</kbd>/<kbd>WASD</kbd> 조준 &nbsp; <kbd>클릭</kbd>/<kbd>Space</kbd> 발사 &nbsp; <kbd>E</kbd> 내리기';
      else if (n?.type === 'flight') txt = '<kbd>WASD</kbd> 공중 조종';
      else if (n?.type === 'ragdoll') txt = '<kbd>Space</kbd> 일어나기';
      if (txt !== lastPrompt) { el.prompt.innerHTML = txt; el.prompt.classList.toggle('show', !!txt); lastPrompt = txt; }
      // 슈퍼 점프 힘 (모으는 동안만)
      const CH = player.charge;
      el.charge.classList.toggle('show', !!CH && CH.on && CH.hold > 0.1);
      if (CH) el.chargeBar.style.width = `${CH.k * 100}%`;
      // 제트팩
      el.fuel.classList.toggle('show', player.jet.has && player.jet.fuel < player.jet.max - 0.01 && player.mode !== 'ending');
      el.fuelBar.style.width = `${(player.jet.fuel / player.jet.max) * 100}%`;
      // 주차장 남은 차
      const lot = game.cars?.lot;
      if (lot && lot.alive !== lastLot) {
        lastLot = lot.alive;
        el.lotN.textContent = `${lot.total - lot.alive}/${lot.total}`;
        el.lot.classList.remove('bump'); void el.lot.offsetWidth; el.lot.classList.add('bump');
      }
      el.balloon.classList.toggle('show', !!player.hasGun && player.mode !== 'ending');
      mmT -= dt;
      if (mmT <= 0) { mmT = 0.08; drawMap(); }
    },
    toggleHelp() { el.help.classList.toggle('show'); },
    toggleMissions() { el.panel.classList.toggle('mini'); },
  };
  return api;
}

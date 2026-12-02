// 겜브링 마을: 시작점 (모든 걸 연결하고 게임을 돌려요)
import { THREE, renderer, scene, camera, canvas, world, game, FIXED, clamp, rand, lerpAngle, ray, GROUPS } from './core.js';
import { updateSky } from './sky.js';
import { buildTown } from './town.js';
import { createPlayer, SPAWN } from './player.js';
import { Kart, KART_TUNE } from './kart.js';
import { createNpcs } from './npc.js';
import { createMissions } from './missions.js';
import { createEnding } from './ending.js';
import { createHud } from './hud.js';
import { updateFx, toast } from './fx.js';
import { audio, sfx, setMusic, toggleMusic } from './audio.js';
import { on } from './events.js';

const $ = (id) => document.getElementById(id);
const town = game.town = buildTown();
const player = game.player = createPlayer(town);
game.karts = town.kartSpawns.map((s) => new Kart(s));
const npcs = game.npcs = createNpcs(town);
const missions = game.missions = createMissions(town, player);
const ending = game.ending = createEnding(town, player, missions);
const hud = createHud(town, player, missions);
on('finalCannon', () => ending.start());

// ── 입력 ──
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
addEventListener('keydown', (e) => {
  if (BLOCK.includes(e.code)) e.preventDefault();
  if (!game.started) return;
  game.keys.add(e.code);
  if (e.repeat) return;
  if (ending.active) return;
  if (e.code === 'KeyM') toast(toggleMusic() ? '🎵 음악 켜짐' : '🔇 음악 꺼짐', 1200);
  else if (e.code === 'KeyH') hud.toggleHelp();
  else if (e.code === 'Tab') hud.toggleMissions();
  else player.press(e.code);
});
addEventListener('keyup', (e) => game.keys.delete(e.code));
addEventListener('blur', () => game.keys.clear());

let dragging = false;
canvas.addEventListener('mousedown', () => {
  dragging = true;
  if (game.started && !ending.active && document.pointerLockElement !== canvas) {
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* 무시 */ }
  }
});
addEventListener('mouseup', () => { dragging = false; });
addEventListener('mousemove', (e) => {
  if (!game.started || ending.active) return;
  if (document.pointerLockElement !== canvas && !dragging) return;
  game.cam.yaw -= e.movementX * 0.0028;
  game.cam.pitch = clamp(game.cam.pitch + e.movementY * 0.0028, -0.35, 1.3);
  game.cam.lastMouse = game.elapsed;
});
addEventListener('wheel', (e) => { game.cam.dist = clamp(game.cam.dist + e.deltaY * 0.01, 3.5, 20); }, { passive: true });
document.addEventListener('pointerlockchange', () => { $('crosshair').style.display = document.pointerLockElement === canvas ? 'block' : 'none'; });

// ── 카메라 ──
const focus = new THREE.Vector3().copy(SPAWN), want = new THREE.Vector3(), dir = new THREE.Vector3(), shakeV = new THREE.Vector3();
let introT = 0;
function updateCamera(dt) {
  if (!game.started) {
    introT += dt;
    const a = introT * 0.08 + 0.4;
    camera.position.set(Math.sin(a) * 34, 15 + Math.sin(introT * 0.3) * 2, Math.cos(a) * 34);
    camera.lookAt(0, 3.5, 0);
    focus.set(0, 3, 0);
    return;
  }
  if (game.camOverride) {
    camera.position.copy(game.camOverride.pos);
    if (player.shake > 0) { camera.position.add(shakeV.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(player.shake * 0.6)); player.shake = Math.max(0, player.shake - dt * 1.2); }
    camera.lookAt(game.camOverride.look);
    focus.copy(game.camOverride.look);
    return;
  }
  const cam = game.cam;
  player.focus(want);
  const kart = player.mode === 'kart' ? player.kart : null;
  if (kart && game.elapsed - cam.lastMouse > 1.2) {
    const v = kart.body.linvel();
    if (Math.hypot(v.x, v.z) > 1.5) cam.yaw = lerpAngle(cam.yaw, kart.heading() + Math.PI, 1 - Math.exp(-2.5 * dt));
    cam.pitch += (0.3 - cam.pitch) * (1 - Math.exp(-2 * dt));
  }
  focus.lerp(want, 1 - Math.exp(-(player.mode === 'ragdoll' ? 7 : 14) * dt));
  dir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  let dist = kart ? Math.max(cam.dist, 8.5) : cam.dist;
  const hit = ray(focus, dir, dist, GROUPS.qCamera);
  if (hit) dist = Math.max(1.2, hit.timeOfImpact - 0.3);
  camera.position.copy(focus).addScaledVector(dir, dist);
  const floor = town.heightAt(camera.position.x, camera.position.z) + 0.4;
  if (camera.position.y < floor) camera.position.y = floor;
  if (player.shake > 0) {
    camera.position.add(shakeV.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(player.shake * 0.5));
    player.shake = Math.max(0, player.shake - dt * 1.5);
  }
  camera.lookAt(focus);
}

// ── 물리 한 칸 / 화면 한 장 ──
function step(dt) {
  if (game.started && !ending.active) player.preStep(dt);
  for (const k of game.karts) k.preStep(dt);
  npcs.step(dt);
  town.stepProps(dt);
  world.step();
  if (game.started && !ending.active) player.postStep(dt);
  missions.step(dt);
  if (game.started && !ending.active) game.elapsed += dt;
}
function frameUpdate(dt) {
  if (!ending.active) player.frame(dt);
  else player.char.update(dt);
  for (const k of game.karts) k.sync(dt);
  npcs.frame(dt);
  town.syncDynamics();
  town.update(dt);
  ending.update(dt);
  updateFx(dt);
  updateCamera(dt);
  updateSky(dt, focus);
  missions.frame(dt);
  hud.update(dt);
  if (ending.active) { player.tag.position.copy(player.char.root.position).add(dir.set(0, 1.9, 0)); player.tag.visible = player.char.root.visible; }
}
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  acc += dt;
  let n = 0;
  while (acc >= FIXED && n < 5) { step(FIXED); acc -= FIXED; n++; }
  if (n === 5) acc = 0;
  frameUpdate(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
for (let i = 0; i < 90; i++) step(FIXED); // 볼링핀·공들이 자리 잡게
frameUpdate(FIXED);
requestAnimationFrame(frame);

// ── 시작 화면 ──
const startEl = $('start');
startEl.classList.remove('loading');
$('startLabel').textContent = '클릭해서 시작!';
function startGame() {
  if (game.started) return;
  startEl.classList.add('hide');
  game.started = true;
  document.body.classList.add('playing');
  game.cam.yaw = 0; game.cam.pitch = 0.3;
  focus.copy(SPAWN);
  audio();
  setMusic(true);
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* 무시 */ }
  setTimeout(() => toast('🎉 <b>겜브링 마을에 온 걸 환영해요!</b><br><small>오른쪽 미션을 깨고, 언덕 위 초대형 대포를 타 보세요</small>', 5200), 600);
}
startEl.addEventListener('click', startGame);

// ── 테스트용 손잡이 ──
window.__game = {
  game, town, player, missions, ending, npcs, karts: game.karts, KART_TUNE,
  get mode() { return player.mode; },
  pos() { const c = player.center(new THREE.Vector3()); return { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2) }; },
  start: startGame,
  teleport(x, y, z) { player.teleport(x, y, z); },
  setCam(yaw, pitch, dist) { game.cam.yaw = yaw; if (pitch !== undefined) game.cam.pitch = pitch; if (dist !== undefined) game.cam.dist = dist; },
  press(code) { player.press(code); },
  hold(code, on = true) { if (on) game.keys.add(code); else game.keys.delete(code); },
  simulate(seconds) {
    const n = Math.round(seconds / FIXED);
    for (let i = 0; i < n; i++) { step(FIXED); frameUpdate(FIXED); }
    renderer.render(scene, camera);
  },
  render() { renderer.render(scene, camera); },
  sfx,
};

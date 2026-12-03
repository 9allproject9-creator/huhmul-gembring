// 겜브링 마을 대난장: 시작점 (모든 걸 연결하고 게임을 돌려요)
import { THREE, renderer, scene, camera, canvas, world, game, FIXED, clamp, rand, lerpAngle, ray, GROUPS } from './core.js';
import { updateSky } from './sky.js';
import { buildTown } from './town.js';
import { createPlayer, SPAWN } from './player.js';
import { Kart, KART_TUNE } from './kart.js';
import { createCars } from './cars.js';
import { createNpcs } from './npc.js';
import { createBalloons } from './balloon.js';
import { createToilets } from './toilet.js';
import { createShark } from './shark.js';
import { createFlies } from './flies.js';
import { createMissions } from './missions.js';
import { createEnding } from './ending.js';
import { createHud } from './hud.js';
import { updateFx, toast } from './fx.js';
import { audio, sfx, setMusic, toggleMusic } from './audio.js';
import { on } from './events.js';

const $ = (id) => document.getElementById(id) ?? document.createElement('div');
const town = game.town = buildTown();
game.interactables = [];
const player = game.player = createPlayer(town);
game.karts = town.kartSpawns.map((s) => new Kart(s));
const cars = game.cars = createCars(town);
const npcs = game.npcs = createNpcs(town);
const balloons = game.balloons = createBalloons(town, player, cars, npcs);
const toilets = game.toilets = createToilets(town, player, cars, npcs);
const shark = game.shark = createShark(player, npcs);
const flies = createFlies(town, player);
const missions = game.missions = createMissions(town, player);
const ending = game.ending = createEnding(town, player, missions);
const hud = createHud(town, player, missions);
on('finalCannon', () => ending.start());

// ── 입력 ──
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
const live = () => game.started && !ending.active;
addEventListener('keydown', (e) => {
  if (BLOCK.includes(e.code)) e.preventDefault();
  if (!game.started) return;
  game.keys.add(e.code);
  if (e.repeat) return;
  if (ending.active) return;
  if (e.code === 'KeyM') toast(toggleMusic() ? '🎵 음악 켜짐' : '🔇 음악 꺼짐', 1200);
  else if (e.code === 'KeyH') hud.toggleHelp();
  else if (e.code === 'Tab') hud.toggleMissions();
  else if (e.code === 'KeyQ') player.fartDown();
  else if (e.code === 'KeyG') balloons.shoot();
  else player.press(e.code);
});
addEventListener('keyup', (e) => {
  game.keys.delete(e.code);
  if (e.code === 'KeyQ' && live()) player.fartUp();
});
addEventListener('blur', () => { game.keys.clear(); if (player.gas.charging) player.fartUp(); });

let dragging = false, lockFailed = false;
const locked = () => document.pointerLockElement === canvas;
function lockPointer() {
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFailed = true; }); } catch { lockFailed = true; }
}
document.addEventListener('pointerlockerror', () => { lockFailed = true; });
canvas.addEventListener('mousedown', (e) => {
  dragging = true;
  if (!live()) return;
  const wasLocked = locked();
  if (!wasLocked) lockPointer();
  if (e.button !== 0 || !(wasLocked || lockFailed)) return;
  if (player.mode === 'cannon') player.fire();
  else if (player.hasGun) balloons.shoot();
});
addEventListener('mouseup', () => { dragging = false; });
addEventListener('mousemove', (e) => {
  if (!live()) return;
  if (!locked() && !dragging) return;
  if (player.mode === 'cannon' && player.cannon?.aimable) { player.aimCannon(-e.movementX * 0.0022, -e.movementY * 0.0022); return; }
  game.cam.yaw -= e.movementX * 0.0028;
  game.cam.pitch = clamp(game.cam.pitch + e.movementY * 0.0028, -0.35, 1.3);
  game.cam.lastMouse = game.elapsed;
});
addEventListener('wheel', (e) => { game.cam.dist = clamp(game.cam.dist + e.deltaY * 0.01, 3.5, 20); }, { passive: true });
document.addEventListener('pointerlockchange', () => { $('crosshair').style.display = locked() ? 'block' : 'none'; });

// ── 카메라 ──
const focus = new THREE.Vector3().copy(SPAWN), want = new THREE.Vector3(), dir = new THREE.Vector3(), shakeV = new THREE.Vector3();
const cPos = new THREE.Vector3(), cLook = new THREE.Vector3(), tmp = new THREE.Vector3();
let introT = 0, flightZoom = 0, cannonBlend = 0;
function shake(dt, k) {
  if (player.shake > 0) {
    camera.position.add(shakeV.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(player.shake * k));
    player.shake = Math.max(0, player.shake - dt * 1.5);
  }
}
function updateCamera(dt) {
  if (!game.started) {
    introT += dt;
    const a = introT * 0.07 + 2.75;
    camera.position.set(Math.sin(a) * 44, 22 + Math.sin(introT * 0.3) * 2, 18 + Math.cos(a) * 44);
    camera.lookAt(0, 5, 20);
    focus.set(0, 3, 0);
    return;
  }
  if (game.camOverride) {
    camera.position.copy(game.camOverride.pos);
    shake(dt, 0.6);
    camera.lookAt(game.camOverride.look);
    focus.copy(game.camOverride.look);
    return;
  }
  const cam = game.cam;
  // 대포 조준 카메라: 대포 뒤에서 날아갈 곳을 보여 줘요
  if (player.mode === 'cannon' && player.cannon) {
    const c = player.cannon, s = c.scale ?? 1;
    if (cannonBlend === 0) { cPos.copy(camera.position); cLook.copy(focus); }
    const hx = Math.sin(c.yaw), hz = Math.cos(c.yaw);
    // 포신 바로 뒤, 살짝 위에서 포구 너머로 내려다보기
    // (포신 오른쪽 어깨 너머라서 떨어질 곳이 포신에 안 가려요)
    tmp.set(c.pivotPos.x - hx * 4.8 * s - hz * 1.7 * s, c.pivotPos.y + 4.6 * s, c.pivotPos.z - hz * 4.8 * s + hx * 1.7 * s);
    const aim = player.aim;
    const look = want.set(c.pivotPos.x + hx * 12, c.pivotPos.y - 1, c.pivotPos.z + hz * 12);
    if (c.aimable && aim.valid) look.lerp(aim.land, 0.8);
    if (c.labelSprite) c.labelSprite.visible = false;
    const k = 1 - Math.exp(-(cannonBlend < 1 ? 4 : 12) * dt);
    cannonBlend = Math.min(1, cannonBlend + dt * 1.5);
    cPos.lerp(tmp, k); cLook.lerp(look, k);
    camera.position.copy(cPos);
    shake(dt, 0.5);
    camera.lookAt(cLook);
    cam.yaw = c.yaw + Math.PI; cam.pitch = 0.32;
    focus.copy(c.pivotPos);
    return;
  }
  if (cannonBlend > 0) { cannonBlend = 0; player.focus(focus); for (const cn of town.cannons) if (cn.labelSprite) cn.labelSprite.visible = true; }
  player.focus(want);
  const kart = player.mode === 'kart' ? player.kart : null;
  if (kart && game.elapsed - cam.lastMouse > 1.2) {
    const v = kart.body.linvel();
    if (Math.hypot(v.x, v.z) > 1.5) cam.yaw = lerpAngle(cam.yaw, kart.heading() + Math.PI, 1 - Math.exp(-2.5 * dt));
    cam.pitch += (0.3 - cam.pitch) * (1 - Math.exp(-2 * dt));
  }
  // 날아가는 중엔 높이서 내려다보기 (아래 차들이랑 떨어질 곳이 보이게)
  const flying = player.mode === 'ragdoll' && !!player.flight;
  flightZoom += ((flying ? 1 : 0) - flightZoom) * (1 - Math.exp(-(flying ? 3 : 1.5) * dt));
  if (flying && game.elapsed - cam.lastMouse > 0.8) cam.pitch += (0.8 - cam.pitch) * (1 - Math.exp(-2 * dt));
  if (flying && player.flightLand?.valid) { // 떨어질 쪽으로 살짝 앞서 보기
    tmp.subVectors(player.flightLand.pos, want); tmp.y = 0;
    const L = tmp.length();
    if (L > 0.01) want.addScaledVector(tmp, Math.min(3, L * 0.3) / L);
  }
  focus.lerp(want, 1 - Math.exp(-(player.mode === 'ragdoll' ? 7 : player.mode === 'away' ? 4 : 14) * dt));
  dir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  let dist = (kart ? Math.max(cam.dist, 8.5) : cam.dist) + flightZoom * 6;
  const hit = ray(focus, dir, dist, GROUPS.qCamera);
  if (hit) dist = Math.max(1.2, hit.timeOfImpact - 0.3);
  camera.position.copy(focus).addScaledVector(dir, dist);
  const floor = town.heightAt(camera.position.x, camera.position.z) + 0.4;
  if (camera.position.y < floor) camera.position.y = floor;
  shake(dt, 0.5);
  // 날 때는 살짝 아래를 봐서 겜브링은 화면 위쪽, 떨어질 곳(동그라미)은 화면 가운데
  camera.lookAt(tmp.set(focus.x, focus.y - 3 * flightZoom, focus.z));
}

// ── 물리 한 칸 / 화면 한 장 ──
function step(dt) {
  if (live()) player.preStep(dt);
  for (const k of game.karts) k.preStep(dt);
  npcs.step(dt);
  balloons.step(dt);
  town.stepProps(dt);
  world.step();
  cars.step(dt);
  if (live()) player.postStep(dt);
  toilets.step(dt);
  shark.step(dt);
  flies.step(dt);
  missions.step(dt);
  if (live()) game.elapsed += dt;
}
function frameUpdate(dt) {
  if (!ending.active) player.frame(dt);
  else player.char.update(dt);
  for (const k of game.karts) k.sync(dt);
  npcs.frame(dt);
  town.syncDynamics();
  town.update(dt);
  cars.frame(dt);
  balloons.frame(dt);
  toilets.frame(dt);
  shark.frame(dt);
  flies.frame(dt);
  ending.update(dt);
  updateFx(dt);
  updateCamera(dt);
  updateSky(dt, focus);
  missions.frame(dt);
  hud.update(dt);
  if (ending.active) { player.tag.position.copy(player.char.root.position).add(dir.set(0, 1.9, 0)); player.tag.visible = player.char.root.visible; }
}
let last = performance.now(), acc = 0;
let frozen = false; // 테스트용: 실시간 진행 멈추기
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (frozen) { requestAnimationFrame(frame); return; } // simulate()가 직접 그려요
  acc += dt;
  let n = 0;
  while (acc >= FIXED && n < 5) { step(FIXED); acc -= FIXED; n++; }
  if (n === 5) acc = 0;
  frameUpdate(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
for (let i = 0; i < 90; i++) step(FIXED); // 자동차·공들이 자리 잡게
frameUpdate(FIXED);
requestAnimationFrame(frame);

// ── 시작 화면 ──
const startEl = $('start');
startEl.classList.remove('loading');
$('startLabel').textContent = '클릭해서 시작!';
window.__booted = true;
function startGame() {
  if (game.started) return;
  startEl.classList.add('hide');
  game.started = true;
  document.body.classList.add('playing');
  game.cam.yaw = Math.PI; game.cam.pitch = 0.42; game.cam.dist = 6.5;
  focus.copy(SPAWN);
  audio();
  setMusic(true);
  lockPointer();
  setTimeout(() => toast('🎉 <b>겜브링 마을 대난장!</b><br><small>앞에 있는 대포에 걸어 들어가 봐요 → 마우스로 조준, 클릭하면 슝~!</small>', 5200), 600);
  setTimeout(() => toast('💨 <b>Q</b>를 꾹 눌렀다 떼면 방귀 추진! 공중에서 뀌면 더 멀리 날아가요', 4200), 7000);
}
startEl.addEventListener('click', startGame);

// ── 테스트용 손잡이 ──
window.__game = {
  game, town, player, missions, ending, npcs, cars, balloons, toilets, shark, flies, karts: game.karts, KART_TUNE,
  get mode() { return player.mode; },
  pos() { const c = player.center(new THREE.Vector3()); return { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2) }; },
  start: startGame,
  teleport(x, y, z) { player.teleport(x, y, z); },
  setCam(yaw, pitch, dist) { game.cam.yaw = yaw; if (pitch !== undefined) game.cam.pitch = pitch; if (dist !== undefined) game.cam.dist = dist; },
  press(code) { if (code === 'KeyQ') player.fartDown(); else if (code === 'KeyG') balloons.shoot(); else player.press(code); },
  release(code) { if (code === 'KeyQ') player.fartUp(); },
  hold(code, on = true) { if (on) game.keys.add(code); else game.keys.delete(code); },
  click() { if (player.mode === 'cannon') player.fire(); else if (player.hasGun) balloons.shoot(); },
  aim(dYaw, dElev) { player.aimCannon(dYaw, dElev); },
  simulate(seconds) {
    const n = Math.round(seconds / FIXED);
    for (let i = 0; i < n; i++) { step(FIXED); frameUpdate(FIXED); }
    renderer.render(scene, camera);
  },
  render() { renderer.render(scene, camera); },
  freeze(on = true) { frozen = on; },
  sfx,
};

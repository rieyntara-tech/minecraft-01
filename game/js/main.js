// main.js — boot the renderer and the rift, then run the title, play, pause, lose and win states.
// The twist lives in daynight.js (when night falls, gravity points up) and player.js enforces it.

import { World, WORLD_HEIGHT } from './world.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { DayNight } from './daynight.js';
import { Hud } from './hud.js';
import {
  AIR, LUMEN, HOTBAR, startingInventory, collectBlock, consumeBlock, selectedBlock, blockDef,
} from './blocks.js';
import { seedFromString } from './random.js';
import { setupShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seedText = params.get('seed') ?? '7';
const seed = seedFromString(seedText);
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 600);

const world = new World(scene, seed);
const player = new Player(world, camera);
const dayNight = new DayNight(scene);
const input = new Input(canvas);
const hud = new Hud();

const game = {
  mode: shotName ? 'shot' : 'title',
  score: 0,
  goal: 20,
  won: false,
  lost: false,
  shot: shotName,
};

const inventory = startingInventory();

// ---------------------------------------------------------------- target highlight

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
  new THREE.LineBasicMaterial({ color: 0x9cffe9, transparent: true, opacity: 0.95, fog: false }),
);
highlight.visible = false;
scene.add(highlight);

function setHighlight(hit) {
  if (!hit) {
    highlight.visible = false;
    return;
  }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}

function currentTarget() {
  return world.raycast(player.eyePosition(), player.lookDirection(), 6.5);
}

// ---------------------------------------------------------------- lumen point lights

const lumenLights = [];
for (let i = 0; i < 7; i++) {
  const light = new THREE.PointLight(0x6bf7d8, 0, 20, 2);
  light.visible = false;
  scene.add(light);
  lumenLights.push(light);
}
let lightTimer = 0;

function updateLumenLights(dt) {
  lightTimer -= dt;
  if (lightTimer > 0) return;
  lightTimer = 0.35;
  const px = Math.floor(player.position.x);
  const py = Math.floor(player.position.y + 1);
  const pz = Math.floor(player.position.z);
  const radius = 16;
  const y0 = Math.max(2, py - 20);
  const y1 = Math.min(WORLD_HEIGHT - 2, py + 22);
  const found = [];
  for (let y = y0; y <= y1; y++) {
    for (let z = pz - radius; z <= pz + radius; z++) {
      for (let x = px - radius; x <= px + radius; x++) {
        if (world.get(x, y, z) !== LUMEN) continue;
        const dx = x + 0.5 - player.position.x;
        const dy = y + 0.5 - player.position.y;
        const dz = z + 0.5 - player.position.z;
        found.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, d: dx * dx + dy * dy + dz * dz });
      }
    }
  }
  found.sort((a, b) => a.d - b.d);
  const strength = dayNight.isNight ? 2.4 : 0.5;
  lumenLights.forEach((light, i) => {
    const spot = found[i];
    if (!spot) {
      light.visible = false;
      return;
    }
    light.position.set(spot.x, spot.y, spot.z);
    light.intensity = strength;
    light.visible = true;
  });
}

// ---------------------------------------------------------------- block editing

function intersectsPlayer(x, y, z) {
  const p = player.position;
  const minX = x;
  const maxX = x + 1;
  const minY = y;
  const maxY = y + 1;
  const minZ = z;
  const maxZ = z + 1;
  return (
    p.x + 0.3 > minX && p.x - 0.3 < maxX
    && p.y + 1.8 > minY && p.y < maxY
    && p.z + 0.3 > minZ && p.z - 0.3 < maxZ
  );
}

function mineAt(hit) {
  if (!hit) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === AIR) return;
  world.setBlock(hit.x, hit.y, hit.z, AIR);
  collectBlock(inventory, id);
  if (id === LUMEN) {
    game.score += 1;
    hud.toast(`Lumen shard · ${game.score} / ${game.goal}`, 2);
    if (game.score >= game.goal) sealRift();
  }
  updateLumenLights(1);
  hud.update(inventory, dayNight, game.score, game.goal);
}

function placeAt(hit) {
  if (!hit) return;
  const id = selectedBlock(inventory);
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (!world.inside(x, y, z)) return;
  if (world.get(x, y, z) !== AIR) return;
  if (intersectsPlayer(x, y, z)) return;
  if (!consumeBlock(inventory, id)) {
    hud.toast(`No ${blockDef(id).name} left`, 1.6);
    return;
  }
  world.setBlock(x, y, z, id);
  updateLumenLights(1);
  hud.update(inventory, dayNight, game.score, game.goal);
}

input.onMouseDown = (button) => {
  if (game.mode !== 'playing') return;
  const hit = currentTarget();
  if (button === 0) mineAt(hit);
  else if (button === 2) placeAt(hit);
};

input.onWheel = (delta) => {
  if (game.mode !== 'playing') return;
  const dir = delta > 0 ? 1 : -1;
  inventory.selected = (inventory.selected + dir + HOTBAR.length) % HOTBAR.length;
  hud.update(inventory, dayNight, game.score, game.goal);
};

// ---------------------------------------------------------------- state changes

function startPlaying(requestLock = true) {
  game.mode = 'playing';
  hud.showTitle(false);
  hud.setVisible(true);
  hud.showPause(false);
  if (requestLock) input.requestLock();
}

function pauseGame() {
  if (game.mode !== 'playing') return;
  game.mode = 'paused';
  input.exitLock();
  hud.showPause(true);
  hud.update(inventory, dayNight, game.score, game.goal);
}

function resumeGame() {
  if (game.mode !== 'paused') return;
  game.mode = 'playing';
  hud.showPause(false);
  input.requestLock();
}

function restart(seedValue) {
  const value = String(seedValue ?? '7').trim() || '7';
  location.href = `?seed=${encodeURIComponent(value)}`;
}

function sealRift() {
  if (game.won) return;
  game.won = true;
  game.mode = 'won';
  input.exitLock();
  hud.showWin(true);
}

function loseToVoid() {
  if (game.mode === 'lost' || game.lost) return;
  const lost = Math.min(5, game.score);
  game.score -= lost;
  game.lost = true;
  game.mode = 'lost';
  input.exitLock();
  hud.showLose(true, lost);
  hud.toast('The rift pulled you under', 3);
  hud.update(inventory, dayNight, game.score, game.goal);
}

function respawn() {
  game.lost = false;
  game.mode = 'playing';
  dayNight.setTime(0.08);
  player.respawn();
  setHighlight(null);
  hud.showLose(false);
  hud.update(inventory, dayNight, game.score, game.goal);
  input.requestLock();
}

function handleGravityFlip() {
  const flipped = dayNight.isNight;
  hud.flashOnce();
  hud.toast(flipped ? 'NIGHTFALL · GRAVITY FLIPPED — ride the light up' : 'DAWN · GRAVITY RETURNS — the islands let go', 4);
}

// ---------------------------------------------------------------- UI wiring

document.getElementById('title-screen').addEventListener('click', () => {
  if (game.mode === 'title') startPlaying(true);
});
document.getElementById('resume-btn').addEventListener('click', resumeGame);
document.getElementById('restart-btn').addEventListener('click', () => {
  restart(document.getElementById('pause-seed').value);
});
document.getElementById('respawn-btn').addEventListener('click', respawn);
document.getElementById('win-btn').addEventListener('click', () => {
  game.mode = 'playing';
  hud.showWin(false);
  input.requestLock();
});

input.onLockChange = (locked) => {
  if (!locked && game.mode === 'playing') pauseGame();
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && game.mode === 'playing') pauseGame();
  if (e.code === 'KeyR' && game.mode === 'lost') respawn();
  if (game.mode !== 'playing') return;
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= HOTBAR.length) {
      inventory.selected = n - 1;
      hud.update(inventory, dayNight, game.score, game.goal);
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- screenshot staging

const shotCtx = {
  world,
  player,
  camera,
  dayNight,
  hud,
  inventory,
  game,
  seed,
  highlight: setHighlight,
  mineAt,
  placeAt,
  refreshHud: () => hud.update(inventory, dayNight, game.score, game.goal),
  refreshLights: () => updateLumenLights(1),
};

hud.setSeed(seed, seedText);
hud.setVisible(!shotName || shotName !== 'title');
hud.showPause(false);
hud.showLose(false);
hud.showWin(false);
if (shotName) {
  hud.showTitle(shotName === 'title');
  setupShot(shotName, shotCtx);
  hud.update(inventory, dayNight, game.score, game.goal);
} else {
  hud.showTitle(true);
  hud.update(inventory, dayNight, game.score, game.goal);
}

// ---------------------------------------------------------------- main loop

let last = performance.now();
let shotFrames = 0;
window.__shotReady = false;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (game.mode === 'playing') {
    const flipped = dayNight.update(dt);
    if (flipped) handleGravityFlip();
    player.update(dt, input, dayNight.isNight ? 1 : -1);
    setHighlight(currentTarget());
    updateLumenLights(dt);

    if (player.position.y < -8 || (dayNight.isNight && player.position.y > WORLD_HEIGHT + 14)) loseToVoid();
  } else if (game.mode === 'title' || game.mode === 'shot') {
    dayNight.update(dt);
    if (game.mode === 'shot') updateLumenLights(1);
  }

  hud.tick(dt);
  hud.update(inventory, dayNight, game.score, game.goal);
  renderer.render(scene, camera);

  if (shotName && !window.__shotReady) {
    shotFrames += 1;
    if (shotFrames > 12) window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

player.syncCamera();
requestAnimationFrame(frame);

// A small handle for local debugging and the automated play-through.
window.__lumenRift = {
  world,
  player,
  dayNight,
  game,
  inventory,
  seed,
  mine: () => mineAt(currentTarget()),
  place: () => placeAt(currentTarget()),
};

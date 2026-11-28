// shots.js — deterministic scenes behind ?shot=title|day|night&seed=N.
// Each one stages the real world, HUD and inventory, then lets main.js render it.

import { LUMEN, SLATE, MOSS, KILN } from './blocks.js';

/** Stage a screenshot scene. Returns a short caption for debugging. */
export function setupShot(name, ctx) {
  const mode = ['title', 'day', 'night'].includes(name) ? name : 'day';
  if (mode === 'title') return titleShot(ctx);
  if (mode === 'night') return nightShot(ctx);
  return dayShot(ctx);
}

function titleShot({ player, dayNight, camera, world }) {
  dayNight.setTime(0.11);
  player.gravityDir = -1;
  player.position.set(world.spawn.x + 0.5, world.spawn.y + 2.2, world.spawn.z + 0.5);
  player.yaw = 0.42;
  player.pitch = 0.12;
  player.eyeHeight = 1.62;
  player.syncCamera();
  camera.fov = 66;
  camera.updateProjectionMatrix();
  return 'title — sunrise over the valley';
}

function dayShot(ctx) {
  const { world, player, dayNight, inventory, game, hud, highlight, mineAt } = ctx;
  dayNight.setTime(0.2); // late morning: full daylight
  player.gravityDir = -1;

  // Stand on the spawn shelf, facing a freshly opened seam five blocks ahead.
  const px = world.spawn.x;
  const pz = world.spawn.z + 12;
  const ground = world.terrainHeight(px, pz);
  player.position.set(px + 0.5, ground + 1, pz + 0.5);
  player.yaw = 0;
  player.eyeHeight = 1.62;

  // A cut face of slate at eye level with lumen in it, plus the pit just mined out of it.
  const tx = px;
  const tz = pz - 6;
  const ty = world.terrainHeight(tx, tz);
  player.pitch = Math.atan2(ty + 1.5 - (ground + 1 + 1.62), pz - tz);
  player.syncCamera();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = 0; dy <= 2; dy++) world.setBlock(tx + dx, ty + dy, tz, SLATE);
  }
  world.setBlock(tx - 1, ty + 2, tz, KILN);
  world.setBlock(tx, ty + 1, tz, LUMEN);
  world.setBlock(tx + 1, ty + 2, tz, LUMEN);
  world.setBlock(tx, ty, tz + 1, 0);
  world.setBlock(tx, ty - 1, tz + 1, LUMEN);
  world.setBlock(tx + 1, ty, tz + 1, 0);
  world.setBlock(tx + 1, ty - 1, tz + 1, SLATE);
  highlight({ x: tx, y: ty + 1, z: tz });

  // A few collected shards already in the pack, and the seam's glow in the hole.
  game.score = 6;
  inventory.selected = 2;
  inventory.counts[MOSS] = 41;
  inventory.counts[SLATE] = 27;
  inventory.counts[LUMEN] = 3;
  inventory.counts[KILN] = 14;
  ctx.refreshLights();
  ctx.refreshHud();
  hud.toast('Lumen vein exposed · 6 / 20', 999);

  // Keep the staged seam from being immediately mined by a stray click.
  void mineAt;
  return 'day — mining a lumen seam with the HUD live';
}

function nightShot(ctx) {
  const { world, player, dayNight, inventory, game, hud, highlight } = ctx;
  dayNight.setTime(0.71); // deep night, gravity inverted
  player.gravityDir = 1;

  // Float below the big central island, looking up at its lit underside.
  const cx = world.spawn.x + 0.5;
  const cz = world.spawn.z + 11.5;
  player.position.set(cx, 57, cz);
  player.velocity.set(0, 0, 0);
  player.yaw = 0;
  player.pitch = 1.02;
  player.eyeHeight = 1.62;
  player.syncCamera();

  // A crescent of lumen shards around the island rim, and one close enough to target.
  for (let i = 0; i < 5; i++) {
    const x = Math.round(cx - 6 + i * 3);
    const z = Math.round(cz - 8);
    const y = 70 + ((i * 2) % 3);
    if (world.get(x, y, z) === 0) world.setBlock(x, y, z, LUMEN);
  }
  highlight({ x: Math.round(cx - 3), y: 72, z: Math.round(cz - 8) });

  game.score = 11;
  inventory.selected = 6;
  inventory.counts[LUMEN] = 11;
  inventory.counts[MOSS] = 18;
  inventory.counts[SLATE] = 21;
  ctx.refreshLights();
  ctx.refreshHud();
  hud.toast('NIGHT · GRAVITY FLIPPED — the islands are above you', 999);
  return 'night — flipped gravity beneath the lit sky islands';
}

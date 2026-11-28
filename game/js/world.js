// world.js — seeded voxel world generation, block storage, DDA raycasting and chunk meshing.
// One 128 × 96 × 128 rift: rolling moss, amberwood groves, lumen veins in the slate, and
// floating sky islands overhead. Geometry is merged per 16 × 16 chunk into a BufferGeometry.

import {
  AIR, MOSS, LOAM, SLATE, AMBERWOOD, FROND, ASH, LUMEN, BLOCKS, isSolid,
} from './blocks.js';
import { fbm2, hash3, Rng } from './random.js';

export const CHUNK = 16;
export const CHUNKS = 8;
export const WORLD_SIZE = CHUNK * CHUNKS;
export const WORLD_HEIGHT = 96;

/** Cube faces: corners wound outward, with a simple directional light shade per face. */
const FACES = [
  { dir: [1, 0, 0], shade: 0.84, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { dir: [-1, 0, 0], shade: 0.84, corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.5, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], shade: 0.72, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.72, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const CHUNK_KEY = (cx, cz) => `${cx},${cz}`;

export class World {
  constructor(scene, seed) {
    this.scene = scene;
    this.seed = seed | 0;
    this.size = WORLD_SIZE;
    this.height = WORLD_HEIGHT;
    this.blocks = new Uint8Array(this.size * this.size * this.height);
    this.chunkMeshes = new Map();
    this.solidMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.materials = [this.solidMaterial, this.glowMaterial];
    this.lumenPositions = [];
    this.spawn = { x: this.size / 2, y: 0, z: this.size / 2 };
    this.generate();
    this.buildAll();
  }

  // ---------------------------------------------------------------- storage

  index(x, y, z) {
    return (y * this.size + z) * this.size + x;
  }

  inside(x, y, z) {
    return x >= 0 && x < this.size && z >= 0 && z < this.size && y >= 0 && y < this.height;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.blocks[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    this.blocks[this.index(x, y, z)] = id;
  }

  /** Solid for raycasts and meshing. */
  solidAt(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  /** Solid for player collision; the outer walls are invisible barriers. */
  collidesAt(x, y, z) {
    if (x < 0 || x >= this.size || z < 0 || z >= this.size) return true;
    if (y < 0 || y >= this.height) return false;
    return this.blocks[this.index(x, y, z)] !== AIR;
  }

  /** Highest solid block in a column, or -1. */
  surfaceY(x, z) {
    const xi = x | 0;
    const zi = z | 0;
    if (xi < 0 || xi >= this.size || zi < 0 || zi >= this.size) return -1;
    const base = zi * this.size + xi;
    for (let y = this.height - 1; y >= 0; y--) {
      if (this.blocks[y * this.size * this.size + base] !== AIR) return y;
    }
    return -1;
  }

  // ---------------------------------------------------------------- generation

  terrainHeight(x, z) {
    const rolling = fbm2(x * 0.032, z * 0.032, this.seed, 4);
    const ridge = fbm2(x * 0.085, z * 0.085, this.seed + 977, 3);
    let h = 20 + rolling * 24 + ridge * 7;
    // A level shelf around the spawn so the first morning is not a cliff walk.
    const dx = x - this.spawn.x;
    const dz = z - this.spawn.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 9) h = h * (d / 9) + 31 * (1 - d / 9);
    return Math.max(10, Math.min(this.height - 8, Math.floor(h)));
  }

  generate() {
    const seed = this.seed;
    const rng = new Rng(seed ^ 0x51ed3a);
    const size = this.size;

    // Terrain columns: ash in the low basins, moss on top, loam and slate beneath.
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const h = this.terrainHeight(x, z);
        const beach = h < 24 && fbm2(x * 0.12, z * 0.12, seed + 31, 2) > 0.46;
        for (let y = 0; y <= h; y++) {
          let id = SLATE;
          if (y === h) id = beach ? ASH : MOSS;
          else if (y > h - 4) id = LOAM;
          this.set(x, y, z, id);
        }
      }
    }

    // Lumen veins: short random walks through the slate, deeper than the soil.
    for (let vein = 0; vein < 86; vein++) {
      let x = rng.range(3, size - 4);
      let z = rng.range(3, size - 4);
      let y = rng.range(4, Math.max(5, this.terrainHeight(x, z) - 5));
      const steps = rng.range(6, 20);
      for (let i = 0; i < steps; i++) {
        if (this.get(x, y, z) === SLATE) this.set(x, y, z, LUMEN);
        const axis = rng.int(3);
        if (axis === 0) x += rng.pick([-1, 1]);
        else if (axis === 1) z += rng.pick([-1, 1]);
        else y = Math.max(3, y + rng.pick([-1, 1]));
        if (x < 2 || x >= size - 2 || z < 2 || z >= size - 2) break;
      }
    }

    // Amberwood groves.
    for (let tree = 0; tree < 54; tree++) {
      const x = rng.range(5, size - 6);
      const z = rng.range(5, size - 6);
      if (Math.hypot(x - this.spawn.x, z - this.spawn.z) < 7) continue;
      const h = this.surfaceY(x, z);
      if (h < 0 || this.get(x, h, z) !== MOSS) continue;
      const trunk = rng.range(4, 6);
      for (let i = 1; i <= trunk; i++) this.set(x, h + i, z, AMBERWOOD);
      const top = h + trunk;
      const radius = rng.range(2, 3);
      for (let dy = -1; dy <= 2; dy++) {
        const r = radius - Math.abs(dy - 1) * 0.6;
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dz = -radius; dz <= radius; dz++) {
            if (dx * dx + dz * dz > r * r + 0.4) continue;
            if (dx === 0 && dz === 0 && dy < 1) continue;
            if (this.get(x + dx, top + dy, z + dz) === AIR) this.set(x + dx, top + dy, z + dz, FROND);
          }
        }
      }
    }

    // Sky islands: the place the night's gravity pulls you.
    this.buildSkyIsland(this.spawn.x, 78, this.spawn.z, 12, 9, 5, rng);
    this.buildSkyIsland(28, 72, 96, 9, 7, 4, rng);
    this.buildSkyIsland(100, 84, 32, 10, 8, 5, rng);
    this.buildSkyIsland(38, 88, 34, 8, 8, 4, rng);
    this.buildSkyIsland(96, 74, 100, 11, 7, 4, rng);

    // Spawn on the cleared shelf (terrain only — never on an island or a tree).
    this.spawn.y = this.terrainHeight(this.spawn.x, this.spawn.z) + 1;

    // Index the lumen blocks for the night lights.
    this.lumenPositions.length = 0;
    for (let y = 0; y < this.height; y++) {
      for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
          if (this.blocks[this.index(x, y, z)] === LUMEN) this.lumenPositions.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
        }
      }
    }
  }

  /** One floating island: a moss-capped slate lens with lumen crystals on its underside. */
  buildSkyIsland(cx, cy, cz, rx, rz, ry, rng) {
    const cxi = Math.round(cx);
    const czi = Math.round(cz);
    for (let dy = -ry; dy <= 2; dy++) {
      const t = dy < 0 ? 1 - (dy / ry) * (dy / ry) : dy === 0 ? 1 : 0.62;
      if (t <= 0) continue;
      const layerX = Math.max(1, Math.floor(rx * Math.sqrt(t)));
      const layerZ = Math.max(1, Math.floor(rz * Math.sqrt(t)));
      for (let dx = -layerX; dx <= layerX; dx++) {
        for (let dz = -layerZ; dz <= layerZ; dz++) {
          const nx = dx / layerX;
          const nz = dz / layerZ;
          if (nx * nx + nz * nz > 1 + rng.next() * 0.22) continue;
          const x = cxi + dx;
          const z = czi + dz;
          const y = cy + dy;
          let id = SLATE;
          if (dy === 2 && rng.next() > 0.14) id = MOSS;
          else if (dy === 2) id = FROND;
          else if (dy === 1 && rng.next() > 0.62) id = LOAM;
          this.set(x, y, z, id);
        }
      }
    }
    // Hanging lumen shards under the island, plus a few crystals on top.
    const shards = rng.range(7, 13);
    for (let i = 0; i < shards; i++) {
      const angle = rng.next() * Math.PI * 2;
      const r = Math.sqrt(rng.next()) * 0.72;
      const x = Math.round(cxi + Math.cos(angle) * rx * r);
      const z = Math.round(czi + Math.sin(angle) * rz * r);
      let y = cy - ry + 1;
      while (y > cy - ry - 3 && this.get(x, y, z) === AIR) y--;
      if (this.get(x, y, z) !== AIR) {
        const drop = rng.range(1, 3);
        for (let d = 1; d <= drop; d++) {
          const yy = y - d;
          if (this.get(x, yy, z) === AIR) this.set(x, yy, z, LUMEN);
        }
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = cxi + rng.range(-rx + 2, rx - 2);
      const z = czi + rng.range(-rz + 2, rz - 2);
      if (this.get(x, cy + 2, z) === MOSS && this.get(x, cy + 3, z) === AIR) this.set(x, cy + 3, z, LUMEN);
    }
  }

  // ---------------------------------------------------------------- meshing

  buildAll() {
    for (let cz = 0; cz < CHUNKS; cz++) {
      for (let cx = 0; cx < CHUNKS; cx++) this.buildChunk(cx, cz);
    }
  }

  buildChunk(cx, cz) {
    const key = CHUNK_KEY(cx, cz);
    const old = this.chunkMeshes.get(key);
    if (old) {
      this.scene.remove(old);
      old.traverse((child) => child.geometry?.dispose());
      this.chunkMeshes.delete(key);
    }

    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];
    const glowPositions = [];
    const glowNormals = [];
    const glowColors = [];
    const glowIndices = [];
    const color = new THREE.Color();
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;

    for (let y = 0; y < this.height; y++) {
      for (let z = z0; z < z0 + CHUNK; z++) {
        for (let x = x0; x < x0 + CHUNK; x++) {
          const id = this.blocks[this.index(x, y, z)];
          if (id === AIR) continue;
          const def = BLOCKS[id];
          if (!def) continue;
          const glow = def.glow;
          const jitter = 0.9 + hash3(x, y, z, this.seed) * 0.2;
          for (const face of FACES) {
            const nx = x + face.dir[0];
            const ny = y + face.dir[1];
            const nz = z + face.dir[2];
            if (this.solidAt(nx, ny, nz)) continue;
            const shade = face.shade * jitter;
            color.setHex(def.color);
            if (glow) {
              color.multiplyScalar(Math.min(1.6, shade * 1.3 + 0.35));
            } else {
              color.multiplyScalar(shade * 0.92);
            }
            const r = color.r;
            const g = color.g;
            const b = color.b;
            const P = glow ? glowPositions : positions;
            const N = glow ? glowNormals : normals;
            const C = glow ? glowColors : colors;
            const I = glow ? glowIndices : indices;
            const base = P.length / 3;
            for (const [ox, oy, oz] of face.corners) {
              P.push(x + ox, y + oy, z + oz);
              N.push(face.dir[0], face.dir[1], face.dir[2]);
              C.push(r, g, b);
            }
            I.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    const group = new THREE.Group();
    if (positions.length > 0) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.solidMaterial);
      group.add(mesh);
    }
    if (glowPositions.length > 0) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(glowPositions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(glowNormals, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(glowColors, 3));
      geometry.setIndex(glowIndices);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.glowMaterial);
      group.add(mesh);
    }
    if (group.children.length === 0) return;
    group.matrixAutoUpdate = false;
    this.scene.add(group);
    this.chunkMeshes.set(key, group);
  }

  /** Set a block and rebuild the chunk(s) whose geometry it changes. */
  setBlock(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    this.blocks[this.index(x, y, z)] = id;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.buildChunk(cx, cz);
    if (x % CHUNK === 0 && cx > 0) this.buildChunk(cx - 1, cz);
    if (x % CHUNK === CHUNK - 1 && cx < CHUNKS - 1) this.buildChunk(cx + 1, cz);
    if (z % CHUNK === 0 && cz > 0) this.buildChunk(cx, cz - 1);
    if (z % CHUNK === CHUNK - 1 && cz < CHUNKS - 1) this.buildChunk(cx, cz + 1);
    return true;
  }

  // ---------------------------------------------------------------- raycast

  /**
   * Voxel DDA: the first solid block along a ray, with the face normal to place against.
   * Returns { x, y, z, nx, ny, nz, id } or null.
   */
  raycast(origin, direction, maxDistance = 6.5) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const dx = direction.x;
    const dy = direction.y;
    const dz = direction.z;
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    const tMaxX = dx !== 0 ? ((dx > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX) : Infinity;
    const tMaxY = dy !== 0 ? ((dy > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY) : Infinity;
    const tMaxZ = dz !== 0 ? ((dz > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ) : Infinity;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let distance = 0;

    for (let guard = 0; guard < 128; guard++) {
      const id = this.get(x, y, z);
      if (isSolid(id)) return { x, y, z, nx, ny, nz, id };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        distance = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        distance = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        distance = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (distance > maxDistance) return null;
    }
    return null;
  }
}

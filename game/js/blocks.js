// blocks.js — the rift's block palette, drop rules and hotbar inventory.
// Original flat-shaded colours only: no textures, no borrowed names.

export const AIR = 0;
export const MOSS = 1;
export const LOAM = 2;
export const SLATE = 3;
export const AMBERWOOD = 4;
export const FROND = 5;
export const ASH = 6;
export const LUMEN = 7;
export const KILN = 8;

/**
 * Every block type. `color` is the base vertex colour, `glow` marks lumen blocks (drawn unlit),
 * `drop` is the hotbar block a mined block gives back.
 */
export const BLOCKS = [
  null,
  { id: MOSS, name: 'Moss', color: 0x6fae5a, glow: false, drop: MOSS, solid: true },
  { id: LOAM, name: 'Loam', color: 0x8a5a3b, glow: false, drop: LOAM, solid: true },
  { id: SLATE, name: 'Slate', color: 0x7b8590, glow: false, drop: SLATE, solid: true },
  { id: AMBERWOOD, name: 'Amberwood', color: 0xb07a3e, glow: false, drop: AMBERWOOD, solid: true },
  { id: FROND, name: 'Frond', color: 0x3f8f6b, glow: false, drop: FROND, solid: true },
  { id: ASH, name: 'Ash', color: 0xd9c9a3, glow: false, drop: ASH, solid: true },
  { id: LUMEN, name: 'Lumen', color: 0x6bf7d8, glow: true, drop: LUMEN, solid: true },
  { id: KILN, name: 'Kiln Brick', color: 0xc96f4a, glow: false, drop: KILN, solid: true },
];

/** The eight hotbar slots, in key order 1–8. */
export const HOTBAR = [MOSS, LOAM, SLATE, AMBERWOOD, FROND, ASH, LUMEN, KILN];

/** Starting inventory: enough to build a little, none of the good light yet. */
export function startingInventory() {
  return {
    counts: { [MOSS]: 24, [LOAM]: 24, [SLATE]: 32, [AMBERWOOD]: 16, [FROND]: 8, [ASH]: 12, [LUMEN]: 0, [KILN]: 20 },
    selected: 0,
  };
}

/** Whether a block id is solid (all non-air blocks are). */
export function isSolid(id) {
  return id !== AIR && id >= 1 && id < BLOCKS.length;
}

/** The block definition for an id, or null for air. */
export function blockDef(id) {
  return id > 0 && id < BLOCKS.length ? BLOCKS[id] : null;
}

/** Add one mined block to the inventory; returns the block id added. */
export function collectBlock(inventory, id) {
  const def = blockDef(id);
  if (def === null) return null;
  inventory.counts[def.drop] = (inventory.counts[def.drop] ?? 0) + 1;
  return def.drop;
}

/** The block id in the selected hotbar slot. */
export function selectedBlock(inventory) {
  return HOTBAR[inventory.selected] ?? MOSS;
}

/** Take one block from a slot, if there is one; returns whether it was placed. */
export function consumeBlock(inventory, id) {
  if (!(inventory.counts[id] > 0)) return false;
  inventory.counts[id] -= 1;
  return true;
}

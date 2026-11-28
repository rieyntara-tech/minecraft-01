// hud.js — all the DOM the player reads: clock, lumen goal, hotbar, crosshair and overlays.
// The canvas is the world; everything here is a thin layer above it.

import { BLOCKS, HOTBAR, startingInventory } from './blocks.js';

const SLOT_COLORS = HOTBAR.map((id) => `#${BLOCKS[id].color.toString(16).padStart(6, '0')}`);

export class Hud {
  constructor() {
    this.root = document.getElementById('hud');
    this.clock = document.getElementById('clock-time');
    this.phase = document.getElementById('clock-phase');
    this.dayLabel = document.getElementById('clock-day');
    this.score = document.getElementById('lumen-score');
    this.goal = document.getElementById('lumen-goal');
    this.bar = document.getElementById('lumen-bar');
    this.hotbar = document.getElementById('hotbar');
    this.toastEl = document.getElementById('toast');
    this.title = document.getElementById('title-screen');
    this.pause = document.getElementById('pause-menu');
    this.lose = document.getElementById('lose-screen');
    this.win = document.getElementById('win-screen');
    this.flash = document.getElementById('flash');
    this.seedLabel = document.getElementById('title-seed');
    this.pauseSeed = document.getElementById('pause-seed');
    this.loseAmount = document.getElementById('lose-amount');
    this.toastTimer = 0;
    this.hotbarCache = '';
    this.buildHotbar();
  }

  buildHotbar() {
    this.hotbar.innerHTML = '';
    this.slots = HOTBAR.map((id, i) => {
      const def = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.index = String(i);
      slot.innerHTML = `
        <span class="slot-key">${i + 1}</span>
        <span class="slot-swatch" style="--swatch:${SLOT_COLORS[i]}"></span>
        <span class="slot-name">${def.name}</span>
        <span class="slot-count">0</span>`;
      this.hotbar.appendChild(slot);
      return slot;
    });
  }

  setVisible(visible) {
    this.root.style.display = visible ? '' : 'none';
  }

  showTitle(visible) {
    this.title.style.display = visible ? '' : 'none';
  }

  showPause(visible) {
    this.pause.style.display = visible ? '' : 'none';
  }

  showLose(visible, amount = 0) {
    this.lose.style.display = visible ? '' : 'none';
    if (visible) this.loseAmount.textContent = `−${amount} lumen`;
  }

  showWin(visible) {
    this.win.style.display = visible ? '' : 'none';
  }

  setSeed(seed, label) {
    this.seedLabel.textContent = `seed ${label}`;
    if (this.pauseSeed) this.pauseSeed.value = String(seed);
  }

  update(inventory, dayNight, lumen, goal) {
    this.clock.textContent = dayNight.clockText();
    this.phase.textContent = dayNight.phaseText();
    this.phase.classList.toggle('night', dayNight.isNight);
    this.dayLabel.textContent = `DAY ${dayNight.day}`;
    this.score.textContent = String(lumen);
    this.goal.textContent = String(goal);
    this.bar.style.width = `${Math.min(100, (lumen / goal) * 100)}%`;
    this.root.classList.toggle('is-night', dayNight.isNight);

    const cache = `${inventory.selected}|${HOTBAR.map((id) => inventory.counts[id] ?? 0).join(',')}`;
    if (cache === this.hotbarCache) return;
    this.hotbarCache = cache;
    this.slots.forEach((slot, i) => {
      const id = HOTBAR[i];
      slot.classList.toggle('selected', i === inventory.selected);
      slot.querySelector('.slot-count').textContent = String(inventory.counts[id] ?? 0);
    });
  }

  toast(text, seconds = 2.6) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    this.toastTimer = seconds;
  }

  flashOnce() {
    this.flash.classList.remove('run');
    // restart the animation
    void this.flash.offsetWidth;
    this.flash.classList.add('run');
  }

  tick(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('show');
    }
  }
}

/** A fresh inventory, re-exported for the game setup. */
export const newInventory = startingInventory;

// SCURRY - HUD: minimal monospace readouts, contextual prompts, toasts.
// All DOM lives in index.html; this module just writes text into it.

import { S } from '../state.js';
import { clockString, phaseName } from '../systems/daycycle.js';
import { loadSave, observeSave } from '../systems/save.js';
import { NUT_CARRY_LIMIT, isPantryNut, pantryCarryValue, pantryProgress } from '../systems/winter-pantry.js';

const el = {};
let recovery = null;
const write = (node, value) => { if (node.textContent !== value) node.textContent = value; };
export function initHUD() {
  for (const id of ['hud-stash', 'hud-carried', 'hud-clock', 'hud-act', 'hud-bury', 'hud-warn',
    'hud-toast', 'hud-gossip', 'hud-climb', 'hud-bar', 'pantry-meter', 'pantry-count', 'pantry-label',
    'pantry-award', 'pantry-forage', 'hud-deed', 'btn-act', 'btn-bury']) {
    el[id] = document.getElementById(id);
  }
  // Save persistence (systems/save.js): load at boot - applies the saved
  // stash + mute + bests into S / S.save before the first frame.
  const save = loadSave();
  // Title screen: one dry line for returning squirrels, nothing if no save.
  if (save && save.exists) {
    const line = document.getElementById('hud-save-line');
    line.textContent = save.pantryEarned ? 'Welcome back. The pantry’s at ' + save.stash + '.'
      : 'Your pantry’s at ' + save.stash + ' of ' + pantryProgress(0).goal + '.';
  }
}

const FOOD_NAMES = { acorn: 'Acorn', pretzel: 'Pretzel bit', sandwich: 'Sandwich scrap', peanut: 'Peanut',
  popcorn: 'Popcorn', croissant: 'Croissant' };

function updatePrompt(id, text) {
  const node = el['hud-' + id];
  node.hidden = !text;
  el['btn-' + id].classList.toggle('available', !!text);
  if (!text) return;
  const key = S.isTouch ? (id === 'act' ? 'ACT' : 'BURY') : (id === 'act' ? 'E' : 'F');
  write(node.firstElementChild, key);
  write(node.lastElementChild, text.replace(/^[EF]\s*[-—·]\s*/i, ''));
}

export function updateHUD(act, bury, warnText, dt) {
  observeSave(); // save persistence: dirty-checked, writes only on change
  if (!el['hud-stash']) return;
  const pantry = pantryProgress(S.stash);
  el['hud-bar'].classList.toggle('complete', pantry.complete);
  write(el['pantry-label'], pantry.complete ? 'Pantry full' : 'Winter pantry');
  write(el['pantry-count'], pantry.stored + ' / ' + pantry.goal);
  const meter = el['pantry-meter'];
  const filled = Math.min(pantry.stored, pantry.goal);
  if (meter.max !== pantry.goal) meter.max = pantry.goal;
  if (meter.value !== filled) meter.value = filled;
  write(el['hud-stash'], S.caps > 0 ? 'Caps ' + S.caps : '');
  const carryLabel = isPantryNut(S.carried)
    ? 'Cheeks ' + (1 + S.cheekNuts.length) + '/' + NUT_CARRY_LIMIT
    : FOOD_NAMES[S.carried] || S.carried;
  write(el['hud-carried'], S.carried
    ? carryLabel + ' · +' + pantryCarryValue(S.carried, S.cheekNuts.length) : 'Paws empty');
  el['pantry-award'].hidden = !S.pantryEarned;
  el['pantry-forage'].hidden = !S.firstForageDone;
  el['hud-carried'].classList.toggle('carrying', !!S.carried);
  write(el['hud-clock'], clockString(S.timeHours) + ' · ' + phaseName(S.timeHours));
  updatePrompt('act', act);
  updatePrompt('bury', bury);
  el['hud-climb'].hidden = !S.player.climbing || S.relocating;
  write(el['hud-warn'], warnText || '');
  updateDeedBanner(dt);
  if (recovery && (recovery.remaining -= dt) <= 0) recovery = null;
  const message = recovery?.text || (S.message && performance.now() < S.message.until ? S.message.text : '');
  el['hud-toast'].classList.toggle('catch-recovery', !!recovery);
  el['hud-toast'].style.opacity = message ? 1 : 0;
  write(el['hud-toast'], message);
}

// Deeds get their own banner so they never cover what the park just said.
const deeds = [];
let deedTime = 0;
export function showDeed(deed, count, total) {
  deeds.push({ deed, count, total });
}
function updateDeedBanner(dt) {
  if (deedTime > 0 && (deedTime -= dt) <= 0) { deeds.shift(); el['hud-deed'].hidden = true; }
  if (deedTime > 0 || !deeds.length) return;
  const { deed, count, total } = deeds[0];
  deedTime = 4.5;
  write(el['hud-deed'].querySelector('strong'), deed.name);
  write(el['hud-deed'].querySelector('span'), 'Squirrel deed ' + count + ' / ' + total);
  el['hud-deed'].hidden = false;
}

export function showCatchRecap(text) {
  recovery = { text, remaining: 7 };
}

// The player has moved on: let the answer to their action show.
export function dismissCatchRecap() { recovery = null; }

export function toast(text, seconds = 3.2) {
  S.message = { text, until: performance.now() + seconds * 1000 };
}

export function setGossip(text) {
  if (el['hud-gossip']) {
    el['hud-gossip'].textContent = text || '';
    el['hud-gossip'].style.opacity = text ? 1 : 0;
  }
}

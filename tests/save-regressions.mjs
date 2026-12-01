// SCURRY save regression suite. No browser, npm, bundler or Three.js needed.
// Imports the production source with only S/audio dependencies stubbed, so
// dawn tracking, dirty-checking, storage exceptions and schema guards run real.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const source = readFileSync(new URL('../js/systems/save.js', import.meta.url), 'utf8');
const pantrySource = readFileSync(new URL('../js/systems/winter-pantry.js', import.meta.url), 'utf8');
const pantryUrl = 'data:text/javascript;base64,' + Buffer.from(pantrySource).toString('base64');
async function harness(storage, initial = {}) {
  const S = { stash: 0, caps: 0, muted: false, timeHours: 17.6, ...initial };
  let muted = false;
  globalThis.__scurryTestS = S;
  globalThis.__scurryTestAudio = { get: () => muted, set: m => { muted = !!m; } };
  if (storage === undefined) delete globalThis.localStorage;
  else Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => storage });
  const body = source
    .replace("import { S } from '../state.js';", 'const S = globalThis.__scurryTestS;')
    .replace("import { WINTER_PANTRY_GOAL } from './winter-pantry.js';",
      'const { WINTER_PANTRY_GOAL } = await import(' + JSON.stringify(pantryUrl) + ');')
    .replace("import { isMuted, setMuted } from './audio.js';",
      'const { get: isMuted, set: setMuted } = globalThis.__scurryTestAudio;');
  assert.ok(!body.includes("import {"), 'dependency stubs must match source imports');
  const mod = await import('data:text/javascript;base64,' + Buffer.from(body + '\n// ' + Math.random()).toString('base64'));
  return { S, ...mod, getMuted: () => muted, setMuted: m => { muted = !!m; } };
}
function memoryStore(initial = null) {
  let raw = initial, writes = 0;
  return { getItem: () => raw, setItem: (k, v) => { raw = v; writes++; },
    get raw() { return raw; }, get writes() { return writes; } };
}
test('first session with no save does not emit writes until something changes', async () => {
  const s = memoryStore();
  const h = await harness(s);
  assert.equal(h.loadSave().exists, false);
  h.observeSave();
  assert.equal(s.writes, 0);
  h.S.stash = 3; h.S.caps = 2; h.observeSave();
  assert.equal(s.writes, 1);
  assert.deepEqual([JSON.parse(s.raw).stash, JSON.parse(s.raw).caps], [3, 2]);
  h.observeSave();
  assert.equal(s.writes, 1);
});
test('persisted values load, sanitize and update audio without rewrite', async () => {
  const s = memoryStore(JSON.stringify({ v: 1, stash: 5.9, caps: 7.2, bestDays: 3,
    daysPlayed: 8, muted: true, savedAt: 12345 }));
  const h = await harness(s);
  const save = h.loadSave();
  assert.equal(save.exists, true);
  assert.deepEqual([h.S.stash, h.S.caps, save.bestDays, save.daysPlayed], [5, 7, 3, 8]);
  assert.equal(h.getMuted(), true);
  h.observeSave();
  assert.equal(s.writes, 0);
  h.S.caps = 4;
  h.observeSave();
  assert.equal(s.writes, 1);
  assert.deepEqual([JSON.parse(s.raw).stash, JSON.parse(s.raw).caps], [5, 4]);
});
test('corrupted JSON and blocked localStorage do not throw', async () => {
  const bad = await harness(memoryStore('{nope'));
  assert.equal(bad.loadSave().exists, false);
  bad.S.stash = 2;
  assert.doesNotThrow(() => bad.observeSave());
  const denied = { getItem() { throw Error('private'); },
    setItem() { throw Error('quota'); } };
  const h = await harness(denied);
  assert.equal(h.loadSave().exists, false);
  h.S.stash = 3;
  assert.doesNotThrow(() => h.observeSave());
});
test('the guide can be dismissed at zero stash and stays dismissed across reloads', async () => {
  const s = memoryStore();
  const h = await harness(s);
  h.loadSave();
  assert.equal(h.S.firstForageDone, false);
  h.S.firstForageDone = true; h.observeSave(); h.observeSave();
  assert.equal(s.writes, 1);
  assert.equal(JSON.parse(s.raw).firstForageDone, true);
  const returning = await harness(s);
  returning.loadSave();
  assert.equal(returning.S.firstForageDone, true);
});
test('legacy players with a stocked pantry do not see the tutorial', async () => {
  const s = memoryStore(JSON.stringify({v: 1, stash: 3}));
  const h = await harness(s);
  h.loadSave(); h.observeSave();
  assert.equal(h.S.firstForageDone, true);
  assert.equal(s.writes, 0);
});
test('an earned winter badge survives losses and reloads without inflating the live stash', async () => {
  const s = memoryStore(), h = await harness(s);
  h.loadSave();
  h.S.stash = 61; h.S.pantryEarned = true; h.observeSave();
  h.S.stash = 45; h.observeSave();
  const returning = await harness(s);
  const save = returning.loadSave();
  assert.equal(save.pantryEarned, true);
  assert.equal(save.stash, 45);
  returning.observeSave();
  assert.equal(s.writes, 2);
});
test('legacy saves at the goal inherit the badge without a load-time rewrite', async () => {
  const s = memoryStore(JSON.stringify({v: 1, stash: 60}));
  const h = await harness(s);
  assert.equal(h.loadSave().pantryEarned, true);
  h.observeSave();
  assert.equal(s.writes, 0);
  h.S.stash = 45; h.observeSave();
  assert.equal(JSON.parse(s.raw).pantryEarned, true);
});
test('a tab that was already open cannot erase another tab’s badge when muting', async () => {
  const s = memoryStore(JSON.stringify({ v: 1, stash: 59 }));
  const older = await harness(s);
  older.loadSave();
  const winner = await harness(s);
  winner.loadSave();
  winner.S.stash = 60; winner.S.pantryEarned = true; winner.observeSave();
  assert.equal(JSON.parse(s.raw).pantryEarned, true);
  older.setMuted(true); older.observeSave();
  assert.deepEqual([JSON.parse(s.raw).muted, older.S.pantryEarned], [true, true]);
  const returning = await harness(s);
  const save = returning.loadSave();
  assert.deepEqual([save.stash, save.pantryEarned], [59, true]);
});
test('unsupported future save stays byte-for-byte intact', async () => {
  const raw = JSON.stringify({ v: 99, stash: 100, futurePerks: ['rainbow tail'] });
  const s = memoryStore(raw);
  const h = await harness(s);
  assert.equal(h.loadSave().exists, false);
  h.S.stash = 10; h.S.caps = 30; h.observeSave();
  assert.equal(s.raw, raw);
  assert.equal(s.writes, 0);
});
test('write payload sanitizes invalid live stash and bottle caps', async () => {
  const s = memoryStore(), h = await harness(s);
  h.loadSave(); h.observeSave();
  h.S.stash = -5; h.S.caps = Infinity; h.setMuted(true); h.observeSave();
  const data = JSON.parse(s.raw);
  assert.deepEqual([data.stash, data.caps, data.muted], [0, 0, true]);
});
test('midnight wrap counts no day; next dawn increments exactly once', async () => {
  const s = memoryStore(), h = await harness(s, { timeHours: 23.95 });
  h.loadSave();
  h.observeSave(); // first observation seeds, not a day
  h.S.timeHours = 0.04; h.observeSave();
  assert.equal(h.S.save.daysPlayed, 0);
  h.S.timeHours = 5.99; h.observeSave();
  h.S.timeHours = 6.01; h.observeSave();
  assert.deepEqual([h.S.save.daysPlayed, h.S.save.bestDays, h.S.save.currentRunDays], [1, 1, 1]);
  h.S.timeHours = 6.20; h.observeSave();
  assert.equal(h.S.save.daysPlayed, 1);
});

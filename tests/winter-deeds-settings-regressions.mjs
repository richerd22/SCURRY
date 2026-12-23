import assert from 'node:assert/strict';
import { test } from 'node:test';
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const { S } = await import('../js/state.js');
const { approachSnow, isUnderCover } = await import('../js/systems/winter-rules.js');
const { DEFAULTS, SETTINGS_KEY, cleanSettings, loadSettings, changeSetting, turnHead } = await import('../js/systems/settings.js');
const { DEEDS, DEEDS_KEY, deed, deedProgress, initDeeds, updateDeeds } = await import('../js/systems/deeds.js');
const { BAR_STEPS, PLAY_BARS, REST_BARS, musicStep } = await import('../js/systems/music.js');

test('the first snow settles slowly, melts quickly, and never overshoots', () => {
  let level = 0, seconds = 0;
  while (level < 1) { level = approachSnow(level, 1, .1); seconds += .1; assert.ok(level <= 1 && seconds < 90); }
  assert.ok(seconds > 30);
  assert.equal(approachSnow(1, 0, 60), 0);
  assert.ok(isUnderCover({ inBurrow: true }) && !isUnderCover({ inFenway: true }));
});
test('settings survive junk, clamp to their ranges and steer both kinds of look', () => {
  assert.deepEqual(cleanSettings('nope'), { ...DEFAULTS });
  assert.deepEqual(cleanSettings({ look: 99, music: -3, sound: NaN, snow: 'yes' }), { ...DEFAULTS, look: 2.2, music: 0 });
  store.set(SETTINGS_KEY, '{broken');
  assert.deepEqual({ ...loadSettings() }, { ...DEFAULTS });
  const p = { yaw: 0, pitch: 0 };
  turnHead(p, 10, 10, .01);
  assert.ok(Math.abs(p.yaw + .1) < 1e-9 && Math.abs(p.pitch + .1) < 1e-9);
  changeSetting('invertY', true); changeSetting('look', 2);
  turnHead(p, 0, 10, .01);
  assert.ok(Math.abs(p.pitch - .1) < 1e-9);
  turnHead(p, 0, 1e6, .01);
  assert.equal(p.pitch, 1.45);
  assert.equal(JSON.parse(store.get(SETTINGS_KEY)).look, 2);
});
test('each deed is announced once, remembered, and unknown ids are ignored', () => {
  const said = [];
  store.set(DEEDS_KEY, JSON.stringify({ v: 1, ids: ['swan', 'bogus'] }));
  initDeeds((d, count) => said.push([d.id, count]));
  assert.equal(deedProgress().count, 1);
  assert.equal(deed('swan'), false);
  assert.equal(deed('made-up'), false);
  assert.ok(deed('crow')); deed('crow');
  S.player.inMBTA = true;
  updateDeeds({ count: 15, total: 15 }); updateDeeds({ count: 15, total: 15 });
  assert.deepEqual(said, [['crow', 2], ['charlie', 3], ['historian', 4]]);
  for (const { id } of DEEDS) deed(id);
  assert.ok(deedProgress().complete);
  initDeeds();
  assert.ok(deedProgress().complete, 'a reload keeps the golden acorn');
});
test('music rests between phrases and stays in a comfortable register', () => {
  const bars = PLAY_BARS + REST_BARS;
  for (const mood of ['dawn', 'day', 'golden', 'evening', 'night', 'under'])
    for (let step = 0; step < bars * BAR_STEPS; step++) {
      const notes = musicStep(step, mood, () => .1);
      if (Math.floor(step / BAR_STEPS) >= PLAY_BARS) assert.equal(notes.length, 0);
      for (const n of notes) assert.ok(Number.isInteger(n.midi) && n.midi >= 28 && n.midi <= 96 && n.gain < 1);
    }
});

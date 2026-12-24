import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the title is lit by the day cycle before and while it moves', () => {
  const main = read('js/main.js');
  assert.match(main, /openTitle\(camera\);\s*updateDaycycle\(0, true\)/);
  assert.match(main, /updateTitle\(dt, camera\);\s*updateDaycycle\(0, S\.lowQ\)/);
});

test('shadows follow the title camera, then go back to the squirrel', () => {
  const title = read('js/ui/title-sequence.js');
  assert.match(title, /S\.sunFocus = S\.isTouch \? NO_SHADOWS : camera\.position/);
  assert.match(title.slice(title.indexOf('function closeTitle')), /S\.sunFocus = null/);
  assert.match(read('js/systems/daycycle.js'), /S\.sunFocus \|\| S\.player/);
});

test('Play gives shadows back to every frame', () => {
  assert.match(read('js/main.js'), /closeTitle\(camera\);\s*renderer\.shadowMap\.autoUpdate = true;/);
});

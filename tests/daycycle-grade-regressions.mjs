import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayGrade } from '../js/systems/daycycle-grade.js';

const num = (g, i) => g.a[i] + (g.b[i] - g.a[i]) * g.t;
test('dawn, morning, noon, golden hour, dusk and midnight carry distinct lighting and fog', () => {
  const [dawn, morning, noon, golden, dusk, night] = [6.1, 9, 12, 17.6, 19.4, 0].map(h => dayGrade(h));
  assert.equal(new Set([dawn, morning, noon, golden, dusk, night].map(g => g.a[3])).size, 6);
  assert.ok(dawn.sunX > 0 && golden.sunX < 0 && noon.sunY > golden.sunY);
  assert.ok(dawn.warmHaze > morning.warmHaze && golden.warmHaze > noon.warmHaze);
  assert.ok(num(dawn, 8) > num(morning, 8) && num(golden, 8) < num(dusk, 8) && num(dusk, 8) < num(night, 8));
  assert.ok(num(noon, 10) > num(golden, 10) && num(golden, 10) > num(night, 10));
  assert.equal(night.stars, 1);
  assert.equal(night.sunDisc, 0);
});

test('palette, lamp and sky fades stay continuous across twilight and midnight', () => {
  for (const h of [0, 4.9, 6.1, 7.4, 9, 12, 16, 17.6, 18.7, 19.4, 20.6, 24]) {
    const before = dayGrade(h - 0.0001), after = dayGrade(h + 0.0001);
    for (const i of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
      assert.ok(Math.abs(num(before, i) - num(after, i)) < 1, `key ${i} at ${h}`);
    for (const k of ['day', 'sunDisc', 'warmHaze', 'stars'])
      assert.ok(Math.abs(before[k] - after[k]) < 0.001, `${k} at ${h}`);
  }
  assert.deepEqual(dayGrade(-0.5), dayGrade(23.5));
});

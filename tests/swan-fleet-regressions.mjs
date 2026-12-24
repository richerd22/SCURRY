import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const url = src => 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
const layoutUrl = url(read('js/world/garden-lagoon-layout.js'));
const { lagoonWaterClearance, GARDEN_BRIDGE, GARDEN_BRIDGE_PIER, GARDEN_DOCK } = await import(layoutUrl);
const { SWAN_FLEET, SWAN_HULL, swanDriftPose, swanHullPoints, swanHullGap } =
  await import(url(read('js/world/swan-fleet.js').replace("'./garden-lagoon-layout.js'", `'${layoutUrl}'`)));
const { swanRidePose } = await import(url(read('js/systems/swan-ride-rules.js')));

const period = d => d.w ? 2 * Math.PI / Math.abs(d.w) : 1;
// every pose a boat can hold, at steps under 0.25 m
const poses = d => {
  if (d.role === 'ride') return Array.from({ length: 1201 }, (_, i) => swanRidePose(i / 1200));
  return Array.from({ length: 240 }, (_, i) => swanDriftPose(d, period(d) * i / 240));
};
const tracks = new Map(SWAN_FLEET.map(d => [d.id, poses(d)]));

test('six boats with stable unique ids, and exactly one carries the squirrel', () => {
  assert.equal(SWAN_FLEET.length, 6);
  assert.equal(new Set(SWAN_FLEET.map(d => d.id)).size, 6);
  assert.deepEqual(SWAN_FLEET.filter(d => d.role === 'ride').map(d => d.id), ['ride']);
  const [ride] = SWAN_FLEET;
  assert.deepEqual([ride.cx, ride.cz], [GARDEN_DOCK.boatX, GARDEN_DOCK.boatZ]);
  for (const p of ['js/main.js', 'js/systems/swan-ride.js'])
    assert.doesNotMatch(read(p), /S\.boats\??\.?\[\d/, p + ' picks a boat by position');
});

test('every hull outline keeps 0.35 m of water from both shores for its whole route', () => {
  for (const [id, track] of tracks) {
    let least = Infinity;
    for (const p of track) for (const [x, z] of swanHullPoints(p)) least = Math.min(least, lagoonWaterClearance(x, z));
    assert.ok(least >= .35, `${id} comes within ${least.toFixed(3)} m of a bank`);
  }
});

test('only the ride boat goes near the bridge; every boat clears the dock deck', () => {
  const pier = GARDEN_BRIDGE_PIER.z + GARDEN_BRIDGE_PIER.width / 2 + .1;
  const dock = { x0: GARDEN_DOCK.x - 4.75, x1: GARDEN_DOCK.x + 4.75, z0: GARDEN_DOCK.z - 1.8, z1: GARDEN_DOCK.z + 1.8 };
  for (const [id, track] of tracks) for (const p of track) for (const [x, z] of swanHullPoints(p)) {
    if (id !== 'ride') assert.ok(Math.abs(z) > pier + .35, `${id} reaches the bridge at ${x},${z}`);
    else if (Math.abs(z) < pier)
      assert.ok(Math.abs(Math.abs(x - GARDEN_BRIDGE.x) - GARDEN_BRIDGE_PIER.offset) > GARDEN_BRIDGE_PIER.width, 'ride meets a pier');
    const gap = Math.hypot(Math.max(dock.x0 - x, 0, x - dock.x1), Math.max(dock.z0 - z, 0, z - dock.z1));
    assert.ok(gap >= .35, `${id} is ${gap.toFixed(3)} m from the dock`);
  }
});

test('all 15 pairs stay at least 0.15 m apart at every combination of phases', () => {
  let pairs = 0;
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    const a = SWAN_FLEET[i], b = SWAN_FLEET[j];
    const locked = a.w && a.w === b.w && ['cx', 'cz', 'rx', 'rz'].every(k => a[k] === b[k]);
    let least = Infinity;
    if (locked) for (let k = 0; k < 480; k++) {
      const t = period(a) * k / 480;
      least = Math.min(least, swanHullGap(swanDriftPose(a, t), swanDriftPose(b, t)));
    }
    // separate clocks: assume the worst, any pose against any pose
    else for (const p of tracks.get(a.id)) for (const q of tracks.get(b.id)) least = Math.min(least, swanHullGap(p, q));
    assert.ok(least >= .15, `${a.id} and ${b.id} close to ${least.toFixed(3)} m`);
    pairs++;
  }
  assert.equal(pairs, 15);
});

test('cruising boats turn gently at a pedalling pace, on one absolute clock', () => {
  for (const d of SWAN_FLEET.filter(d => d.role === 'cruise')) {
    const n = 720, t = period(d) / n;
    for (let i = 0; i < n; i++) {
      const p = swanDriftPose(d, i * t), q = swanDriftPose(d, (i + 1) * t);
      const metres = Math.hypot(q.x - p.x, q.z - p.z);
      const turn = Math.abs(Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)));
      assert.ok(metres / t < 1, d.id + ' outruns a pedal boat');
      assert.ok(metres / turn > 2, d.id + ' spins on the spot');
      const heading = Math.atan2(-(q.x - p.x), -(q.z - p.z));
      assert.ok(Math.abs(Math.atan2(Math.sin(heading - p.yaw), Math.cos(heading - p.yaw))) < .02, d.id + ' slides sideways');
    }
  }
  assert.doesNotMatch(read('js/world/swan-fleet.js'), /Math\.random|performance\.now/);
  assert.match(read('js/systems/daycycle.js'), /swanDriftPose\(d, ?now/);
});

test('the browser measures drawn hulls against the box these proofs use', () => {
  const harness = read('harness/browser-smoke.mjs');
  assert.match(read('js/main.js'), /surveySwanTraffic/);
  assert.match(harness, /traffic\.outsideBox/);
  assert.ok(SWAN_HULL.halfWidth > 1.6 && SWAN_HULL.halfLength > 4.7);
});

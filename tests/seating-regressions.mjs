import assert from 'node:assert/strict';
import test from 'node:test';
import { claimSeat, createSeatRegistry, releaseSeat, seatedOriginY, seatPoint, seatSegment } from '../js/systems/seating-rules.js';
import { createSurfaceIndex, walkSurface } from '../js/systems/collision.js';

test('registry assigns stable slots and only their owner can release them', () => {
  const { slots, add } = createSeatRegistry();
  const chair = add({ x: 2, y: .48, z: 1, rotY: Math.PI / 2, kind: 'chair' });
  const rail = add({ x: 2, y: .88, z: 1, rotY: Math.PI / 2, kind: 'backrest' });
  const visitor = {}, squirrel = {};
  assert.deepEqual(slots.map(s => [s.id, s.kind, s.occupant]), [[0, 'chair', null], [1, 'backrest', null]]);
  assert.equal(claimSeat(chair, visitor), true);
  assert.equal(claimSeat(chair, squirrel), false);
  assert.equal(claimSeat(rail, squirrel), true);
  assert.equal(releaseSeat(chair, squirrel), false);
  assert.equal(chair.occupant, visitor);
  assert.equal(releaseSeat(chair, visitor), true);
  assert.equal(claimSeat(chair, squirrel), true);
});

test('rotated bench supports match seat depth and expose a distinct narrow backrest top', () => {
  const seat = { x: 1, y: .545, z: 2, rotY: Math.PI / 4 };
  const rail = { ...seat, ...seatPoint(seat, -.427), y: 1.18 };
  const segments = [seatSegment(seat, 2.42, .60), seatSegment(rail, 2.46, .08)];
  const lookup = createSurfaceIndex([], [], segments);
  function surface(point, fromY) {
    return walkSurface(point.x, point.z, fromY, .08, 0, [], [], segments, lookup);
  }
  assert.equal(surface(seatPoint(seat, .29, .75), seat.y), seat.y);
  assert.equal(surface(seatPoint(seat, .32, .75), seat.y), 0);
  assert.equal(surface(seatPoint(rail, .03, .75), rail.y), rail.y);
  assert.equal(surface(seatPoint(rail, .06, .75), rail.y), 0);
});

test('sitting pose hips meet each surface, including ground-level blankets', () => {
  for (const [kind, y, modelHip, fallbackHip] of [
    ['blanket', .04, .44, .49],
    ['step', .40, .40, .485],
    ['chair', .475, .40, .485],
    ['bench', .545, .40, .485],
    ['rim', .96, .40, .485],
  ]) {
    for (const [rigged, hip] of [[true, modelHip], [false, fallbackHip]]) {
      const scale = .95;
      assert.ok(Math.abs(seatedOriginY({ kind, y }, scale, rigged) + hip * scale - y) < 1e-9, kind);
    }
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { claimSeat, createSeatRegistry, releaseSeat, seatedOrigin, seatedOriginY, seatPoint, seatSupport, seatVenueRank } from '../js/systems/seating-rules.js';
import { createSurfaceIndex, walkSurface } from '../js/systems/collision.js';
import { actorVisible, parkShift } from '../js/systems/park-shifts.js';

test('the dusk shift keeps some late-registered venues without growing the crowd', () => {
  const venues = ['state-house-steps', 'soldiers-and-sailors-steps', 'brewer-fountain',
    'bench-0', 'bench-4', 'bench-6', 'bench-15', 'bench-19', 'frog-pond', 'garden-chairs'];
  const activeAtDusk = order => [...order].sort((a, b) => seatVenueRank(a) - seatVenueRank(b))
    .filter((_, rank) => actorVisible(rank, order.length, parkShift(18.5).sitters));
  const active = activeAtDusk(venues);
  assert.equal(active.length, 6);
  assert.ok(active.includes('garden-chairs'));
  assert.deepEqual(activeAtDusk(venues.reverse()), active);
});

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
  const segments = [seatSupport(seat, 2.42, .60), seatSupport(rail, 2.46, .08)];
  const lookup = createSurfaceIndex([], [], segments);
  function surface(point, fromY) {
    return walkSurface(point.x, point.z, fromY, .08, 0, [], [], segments, lookup);
  }
  assert.equal(surface(seatPoint(seat, .29, .75), seat.y), seat.y);
  assert.equal(surface(seatPoint(seat, .32, .75), seat.y), 0);
  assert.equal(surface(seatPoint(rail, .03, .75), rail.y), rail.y);
  assert.equal(surface(seatPoint(rail, .06, .75), rail.y), 0);
});

test('all four rotated bench corners support a landing without extending beyond the seat', () => {
  const seat = { x: 52, z: -22, rotY: .4, y: .545 };
  const segments = [seatSupport(seat, 2.42, .60)];
  for (const index of [null, createSurfaceIndex([], [], segments)]) {
    for (const end of [-1, 1]) for (const edge of [-1, 1]) {
      for (const [side, depth, expected] of [[1.20, .29, seat.y], [1.21, .30, seat.y], [1.22, .29, 0], [1.20, .31, 0]]) {
        const { x, z } = seatPoint(seat, edge * depth, end * side);
        assert.equal(walkSurface(x, z, seat.y, .08, 0, [], [], segments, index), expected);
      }
    }
  }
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

test('seated hips stay in the footprint and the sitter faces the front of the seat', () => {
  const scale = 1.05;
  for (const [kind, width, depth] of [
    ['chair', .53, .49], ['bench', 2.42, .60], ['rim', .70, .34], ['step', 1, .52],
  ]) {
    for (const rotY of [-1.02, 0, Math.PI * .8]) {
      const slot = { x: 12, z: -28, rotY, kind };
      for (const hips of [{ x: -.009, z: -.279 }, { x: 0, z: 0 }]) {
        const origin = seatedOrigin(slot, scale, hips);
        const hip = seatPoint(origin, hips.z * scale, hips.x * scale);
        const dx = hip.x - slot.x, dz = hip.z - slot.z;
        const side = dx * Math.cos(rotY) - dz * Math.sin(rotY);
        const depthInSeat = dx * Math.sin(rotY) + dz * Math.cos(rotY);
        assert.ok(Math.abs(side) < width / 2, kind);
        assert.ok(Math.abs(depthInSeat) < depth / 2, kind);
        assert.equal(origin.rotY, rotY, kind);
      }
    }
  }
});

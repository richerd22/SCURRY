import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { claimSeat, createSeatRegistry, releaseSeat, seatedOrigin, seatedOriginY, seatPoint, seatSupport, seatVenueRank } from '../js/systems/seating-rules.js';
import { createObstacleIndex, createSurfaceIndex, resolveHorizontal, walkSurface } from '../js/systems/collision.js';
import { actorVisible, parkShift } from '../js/systems/park-shifts.js';
import { seatPlacementConflicts } from '../js/systems/seat-placement.js';

const seatingSource = readFileSync(new URL('../js/systems/seating.js', import.meta.url), 'utf8')
  .replace(/^import .* from ['"](.+)['"];$/gm, (line, path) =>
    path.startsWith('./') ? line.replace(path, new URL('../js/systems/' + path, import.meta.url).href) : '')
  .replace('const registry =', 'export const S = { solids: [], solidBoxes: [], walls: [] };\nconst registry =');
const { S, buildSeating, registerSeat, stayingPerched, seatWalkRoute, seatedLegStance } =
  await import('data:text/javascript;base64,' + Buffer.from(seatingSource).toString('base64'));

test('player perches between picnic owners and leaves when the blanket closes', () => {
  const vector = (x, y, z) => ({ x, y, z, set(x, y, z) { Object.assign(this, { x, y, z }); } });
  S.player = { pos: vector(2, .2, 4.2), vel: vector(1, 0, 1), grounded: true, begging: 0 };
  S.interactables = [];
  const ownerSlot = registerSeat({ x: 3, z: 4, y: .24, kind: 'blanket' });
  const owner = { stage: 'sitting' };
  claimSeat(ownerSlot, owner);
  const support = seatSupport({ x: 2, z: 4, y: .24, rotY: .7 }, 2.6, 2.6);
  const mesh = { visible: true };
  S.blankets = [{ x: 2, z: 4, support, mesh, seats: [ownerSlot] }];
  buildSeating(null, {});

  assert.equal(S.interactables.length, 1);
  const [perch] = S.interactables;
  assert.equal(perch.label(), 'E - perch on picnic blanket');
  perch.action();
  assert.equal(ownerSlot.occupant, owner);
  assert.equal(S.player.pos.y, support.y);
  assert.equal(S.player.pos.x, 2);
  assert.equal(S.player.pos.z, 4);
  assert.equal(perch.label(), 'E - leave perch');
  perch.action();
  assert.equal(S.player.perch, null);
  perch.action();
  mesh.visible = false;
  support.disabled = true;
  assert.equal(stayingPerched(S.player), false);
  assert.equal(perch.label(), null);
  perch.action();
  assert.equal(S.player.perch, null);
});

test('seat walk route sweeps around elevated bench boards in either direction', () => {
  const walls = [{ x0: -.32, z0: 1, x1: .32, z1: 1, r: .15, minY: .46, maxY: .56 }];
  const index = createObstacleIndex([], [], walls, .25);
  const free = (x, z) => {
    const probe = { x, y: .4, z };
    resolveHorizontal(probe, [], [], walls, .25, null, index);
    return Math.hypot(probe.x - x, probe.z - z) < .003;
  };
  const front = { x: 0, z: 0 }, entry = { x: 0, z: 2 };
  const route = seatWalkRoute(front, entry, free);
  assert.ok(route.length > 2);
  assert.deepEqual(route[0], front);
  assert.deepEqual(route.at(-1), entry);
  for (let i = 1; i < route.length; i++) for (let k = 0; k <= 40; k++) {
    const a = route[i - 1], b = route[i], t = k / 40;
    assert.ok(free(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t));
  }
  assert.equal(seatWalkRoute(front, entry, () => false), null);
});

test('seated stance is asymmetric, stable, and alternates the leading leg', () => {
  for (let i = 0; i < 12; i++) {
    const left = seatedLegStance(i, 'L'), right = seatedLegStance(i, 'R');
    assert.deepEqual(seatedLegStance(i, 'L'), left);
    assert.notEqual(Math.abs(left.yaw), Math.abs(right.yaw));
    assert.equal(left.pitch < right.pitch, i % 2 === 0);
  }
  assert.notDeepEqual(seatedLegStance(0, 'L'), seatedLegStance(2, 'L'));
});

test('registered seat footprints clear burrows, trunks, blocking props and walls', () => {
  const { slots, add } = createSeatRegistry();
  const chair = add({ kind: 'chair', x: 83.1268, z: -3.9504, y: 1.65, rotY: .47, width: .53, depth: .49 });
  const bench = add({ kind: 'bench', x: -96, z: -20, y: .545, rotY: 1.9, width: 2.42, depth: .60 });
  const step = add({ kind: 'step', x: 0, z: 0, y: .55, rotY: Math.PI / 4, width: .60, depth: .52 });
  const obstacles = {
    burrows: [{ x: 82.2, z: -5.2, r: 1.5, burrowEntrance: 'mound' }],
    circles: [{ x: -96, z: -20, r: .3, maxY: 3.45 }],
    boxes: [{ minX: -.05, maxX: .05, minZ: -.05, maxZ: .05, maxY: 1 }],
    walls: [{ x0: -2, x1: 2, z0: .31, z1: .31, r: .02, maxY: 1 }],
  };
  assert.deepEqual(seatPlacementConflicts(slots, obstacles).map(c => [c.seat, c.obstacle]),
    [[chair.id, 'burrow'], [bench.id, 'circle'], [step.id, 'box'], [step.id, 'wall']]);
  chair.x += 1.7;
  chair.z += .75;
  bench.z -= 2;
  obstacles.boxes[0].maxY = step.y;
  obstacles.walls[0].z0 = obstacles.walls[0].z1 = .45;
  assert.deepEqual(seatPlacementConflicts(slots, obstacles), []);
});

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

test('picnic cloth supports a grounded step on and off its rotated edge only while visible', () => {
  const lawn = 0.11;
  const cloth = { x: 36, z: 30, y: lawn + .04, rotY: .7 };
  const support = seatSupport(cloth, 2.6, 2.6);
  const index = createSurfaceIndex([], [], [support]);
  const floor = (forward, side, feetY) => {
    const { x, z } = seatPoint(cloth, forward, side);
    return walkSurface(x, z, feetY, .08, lawn, [], [], [support], index);
  };
  assert.equal(floor(1.29, 1.29, lawn), cloth.y);
  assert.equal(floor(1.31, 1.29, cloth.y), lawn);
  support.disabled = true;
  assert.equal(floor(1.29, 1.29, cloth.y), lawn);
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

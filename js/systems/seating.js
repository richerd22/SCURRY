import { S } from '../state.js';
import { inWater, visibleGroundHeight } from '../world/world.js';
import { toast } from '../ui/hud.js';
import { createObstacleIndex, resolveHorizontal } from './collision.js';
import { actorVisible } from './park-shifts.js';
import { claimSeat, createSeatRegistry, releaseSeat, seatedOrigin, seatedOriginY, seatPoint, seatVenueRank } from './seating-rules.js';

const registry = createSeatRegistry();
export const seatSlots = registry.slots;
export const registerSeat = registry.add;
const visitors = [];
const blanketPerches = new Map();
const fallbackHip = { x: 0, z: 0 };
const VISITOR_RADIUS = .25;
const WALK_SPEED = 1.1;
const obstacles = createObstacleIndex(S.solids, S.solidBoxes, S.walls, VISITOR_RADIUS);

export function seatWalkRoute(front, entry, free) {
  const clear = (a, b) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .08);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!free(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  };
  if (!free(front.x, front.z)) return null;
  const entryClear = free(entry.x, entry.z);
  if (entryClear && clear(front, entry)) return [front, entry];

  const step = .35, limit = 10;
  const start = { ...front, ix: 0, iz: 0, cost: 0, parent: null };
  const open = [start], costs = new Map([[0, 0]]);
  let end = start, endDist = Math.hypot(front.x - entry.x, front.z - entry.z);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (open.length) {
    const p = open.shift();
    const dist = Math.hypot(p.x - entry.x, p.z - entry.z);
    if (entryClear && dist < step * 2 && clear(p, entry)) {
      end = { ...entry, parent: p };
      break;
    }
    if (dist < endDist) { end = p; endDist = dist; }
    for (const [dx, dz] of dirs) {
      const ix = p.ix + dx, iz = p.iz + dz;
      if (Math.abs(ix) > limit || Math.abs(iz) > limit) continue;
      const key = ix * (2 * limit + 1) + iz;
      const cost = p.cost + Math.hypot(dx, dz) * step;
      if (cost >= (costs.get(key) ?? Infinity)) continue;
      const x = front.x + ix * step, z = front.z + iz * step;
      if (!clear(p, { x, z })) continue;
      costs.set(key, cost);
      const estimate = cost + Math.hypot(x - entry.x, z - entry.z);
      open.push({ x, z, ix, iz, cost, estimate, parent: p });
    }
    open.sort((a, b) => a.estimate - b.estimate);
  }
  if (!end.parent) return null;
  const path = [];
  for (let p = end; p; p = p.parent) path.unshift({ x: p.x, z: p.z });
  const route = [front];
  for (let i = 0; i < path.length - 1;) {
    let j = path.length - 1;
    while (j > i + 1 && !clear(path[i], path[j])) j--;
    route.push(path[j]);
    i = j;
  }
  return route;
}

function clearVisitorStep(x, z) {
  if (inWater(x, z)) return false;
  const y = visibleGroundHeight(x, z);
  const probe = { x, y, z };
  for (const offset of [0, .23, .46, .69, .92, 1.15, 1.38]) {
    probe.y = y + offset;
    resolveHorizontal(probe, S.solids, S.solidBoxes, S.walls, VISITOR_RADIUS, null, obstacles);
    if (Math.hypot(probe.x - x, probe.z - z) > .003) return false;
  }
  return true;
}

export function seatedLegStance(index, side) {
  const lead = index % 2 ? side === 'R' : side === 'L';
  const variation = ((index * 7) % 11) / 10;
  return { yaw: (side === 'L' ? -1 : 1) * (lead ? .20 + .17 * variation : .04 + .08 * variation),
    pitch: lead ? -.22 - .2 * variation : .10 + .12 * variation };
}

function atPark(p) {
  return !S.relocating && !p.inHollow && !p.inBurrow && !p.inMBTA &&
    !p.inFenway && !p.inGarden && !p.inCityHall && !p.inEsplanade && !p.onSwanBoat;
}

export function leavePerch(p) {
  releaseSeat(p.perch, p);
  p.perch = null;
}

export function stayingPerched(p) {
  const s = p.perch;
  if (s && (!atPark(p) || !seatAvailable(s) || !p.grounded || Math.abs(p.pos.y - s.y) > .08 ||
      Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > .15)) leavePerch(p);
  return !!p.perch;
}

function seatAvailable(s) {
  const blanket = blanketPerches.get(s);
  return !blanket || (blanket.mesh.visible && !blanket.support.disabled);
}

function canPerch(s, p) {
  return atPark(p) && seatAvailable(s) && p.grounded && !p.climbing && p.begging <= 0 && !p.perch && !s.occupant &&
    Math.abs(p.pos.y - s.y) < .92 && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 1.22;
}

export function buildSeating(scene, { makeHuman, setPose, setLook, registerHumanActor, startBeg, canOfferBeg }) {
  const venues = new Map();
  for (const blanket of S.blankets) {
    const { x, z, support } = blanket;
    const rotY = Math.atan2(support.z0 - support.z1, support.x1 - support.x0);
    const slot = registerSeat({ x, z, y: support.y, rotY, kind: 'blanket', width: .4, depth: .4 });
    blanketPerches.set(slot, blanket);
  }
  for (const slot of seatSlots) {
    if (slot.kind === 'blanket' && !blanketPerches.has(slot)) continue;
    if (slot.venue) {
      if (!venues.has(slot.venue)) venues.set(slot.venue, []);
      venues.get(slot.venue).push(slot);
    }
    const p = S.player;
    S.interactables.push({
      x: slot.x, y: slot.y, z: slot.z, r: 2.15, heightRange: 1.4,
      label: () => {
        if (!atPark(p)) return null;
        if (p.perch === slot && stayingPerched(p)) return 'E - leave perch';
        if (slot.occupant?.stage === 'sitting' && (canOfferBeg ? canOfferBeg(slot.occupant) : slot.occupant.cooldown <= 0)) return 'E - beg from sitter';
        const target = slot.kind === 'backrest' ? 'backrest' : slot.kind === 'blanket' ? 'picnic blanket' : 'seat';
        return canPerch(slot, p) ? 'E - perch on ' + target : null;
      },
      action: () => {
        if (p.perch === slot) { leavePerch(p); return; }
        if (slot.occupant?.stage === 'sitting') { startBeg(slot.occupant); return; }
        if (!canPerch(slot, p) || !claimSeat(slot, p)) return;
        p.perch = slot;
        p.pos.set(slot.x, slot.y, slot.z);
        p.vel.set(0, 0, 0);
        p.yaw = slot.rotY + Math.PI;
        p.moving = false;
      },
    });
  }
  for (const choices of venues.values()) {
    const i = visitors.length;
    const mesh = makeHuman(.95 + (i % 5) * .025);
    mesh.userData.seatVisitor = true;
    mesh.visible = false;
    scene.add(mesh);
    const presence = registerHumanActor(mesh, choices[0].x, choices[0].z, .31);
    visitors.push({ choices, mesh, presence, setPose, setLook, slot: null, stage: 'away',
      timer: i % 3 * .2, next: 0, cooldown: 0, look: 0, reach: 2.4, groundY: choices[0].y, i });
  }
  visitors.slice().sort((a, b) => seatVenueRank(a.choices[0].venue) - seatVenueRank(b.choices[0].venue))
    .forEach((visitor, rank) => { visitor.attendanceRank = rank; });
}

function place(a, point, y, facing) {
  a.x = a.presence.x = point.x;
  a.z = a.presence.z = point.z;
  a.groundY = a.slot && a.stage === 'sitting' ? a.slot.y : y;
  a.mesh.position.set(a.x, y, a.z);
  a.mesh.rotation.y = facing;
}

function approach(a, slot, tableau) {
  const distance = slot.front ?? (slot.kind === 'chair' ? .51 : .60);
  const front = seatPoint(slot, distance);
  const entry = seatPoint(slot, distance + 1.65);
  const route = tableau ? [front, entry] : seatWalkRoute(front, entry, clearVisitorStep);
  if (!route) return false;
  a.slot = slot;
  a.stage = 'approach';
  a.timer = 0;
  a.front = front;
  a.front.y = visibleGroundHeight(a.front.x, a.front.z);
  a.route = route;
  a.waypoint = route.length - 2;
  const start = route.at(-1);
  const next = route[a.waypoint];
  place(a, start, visibleGroundHeight(start.x, start.z), Math.atan2(next.x - start.x, next.z - start.z));
  a.setPose(a.mesh, 'walk');
  return true;
}

function sit(a) {
  const s = a.slot;
  a.stage = 'sitting';
  a.timer = 19 + ((a.i * 7 + a.next * 11) % 20);
  a.lapTime = 0;
  a.look = 0;
  a.seatedRig = null;
  a.setPose(a.mesh, 'sit');
  placeSeated(a, s.rotY);
}

function placeSeated(a, facing) {
  const s = a.slot;
  const scale = a.mesh.scale.y;
  const actor = a.mesh.userData.actor;
  const rigged = actor.model;
  const origin = seatedOrigin(s, scale, actor.seatedHip ?? fallbackHip, facing);
  const y = seatedOriginY(s, scale, rigged);
  a.seatedRig = rigged;
  place(a, s, y, origin.rotY);
  a.mesh.position.set(origin.x, y, origin.z);
}

function depart(a) {
  releaseSeat(a.slot, a);
  a.stage = 'depart';
  a.timer = 0;
  a.waypoint = 1;
  a.setPose(a.mesh, 'rising');
}

export function updateSeating(dt, density) {
  const p = S.player;
  const playerNearSeats = atPark(p);
  for (const a of visitors) {
    const active = actorVisible(a.attendanceRank, visitors.length, density);
    const tableau = S.debugShot && active;
    a.cooldown = Math.max(0, a.cooldown - dt);
    if (!active && a.slot?.occupant === a) {
      if (density > 0 && !S.debugShot && a.stage === 'sitting') depart(a);
      else {
        releaseSeat(a.slot, a);
        a.stage = 'away';
        a.timer = 0;
      }
    }
    if (a.stage === 'away') {
      a.mesh.visible = false;
      a.timer -= dt;
      if (!active || a.timer > 0) continue;
      for (let tries = 0; tries < a.choices.length; tries++) {
        const choice = a.choices[a.next++ % a.choices.length];
        if (!claimSeat(choice, a)) continue;
        if (!approach(a, choice, tableau)) {
          releaseSeat(choice, a);
          a.timer = 1;
          continue;
        }
        a.mesh.visible = true;
        if (tableau) sit(a);
        break;
      }
      continue;
    }
    const s = a.slot;
    if (a.stage === 'sitting') {
      if (a.seatedRig !== a.mesh.userData.actor.model) placeSeated(a, s.rotY);
      if (tableau) continue;
      a.timer -= dt;
      const dx = p.pos.x - s.x, dz = p.pos.z - s.z;
      const dist2 = playerNearSeats ? dx * dx + dz * dz : Infinity;
      let look = 0;
      if (dist2 < 2.6 ** 2 && Math.abs(p.pos.y - s.y) < 1.1) {
        const angle = Math.atan2(dx, dz) - s.rotY;
        const glance = Math.atan2(Math.sin(angle), Math.cos(angle));
        if (Math.abs(glance) < 1.65) look = Math.max(-.34, Math.min(.34, glance));
      }
      a.look += (look - a.look) * Math.min(1, dt * 6);
      if (Math.abs(a.look) > .001) a.setLook(a.mesh, a.look);
      const onLap = dist2 < .38 ** 2 && p.grounded && Math.abs(p.pos.y - s.y) < .12;
      a.lapTime = onLap ? a.lapTime + dt : 0;
      if (a.lapTime > .4) {
        toast('The visitor shoos you off their lap and stands up.', 2.4);
        depart(a);
      } else if (a.timer <= 0) depart(a);
      continue;
    }
    if (!active && density === 0) {
      a.stage = 'away';
      a.mesh.visible = false;
      a.timer = 0;
      continue;
    }
    const lastTimer = a.timer;
    a.timer += dt;
    if (a.stage === 'settling' || (a.stage === 'depart' && a.timer < .45)) {
      const entering = a.stage === 'settling';
      const t = Math.min(1, a.timer / .45);
      const u = entering ? 1 - t : t;
      const facing = entering ? s.rotY + Math.PI * Math.max(0, 1 - t * 3) : s.rotY;
      placeSeated(a, facing);
      const pos = a.mesh.position;
      pos.set(pos.x + (a.front.x - pos.x) * u, pos.y + (a.front.y - pos.y) * u,
        pos.z + (a.front.z - pos.z) * u);
      a.x = a.presence.x = pos.x;
      a.z = a.presence.z = pos.z;
      if (entering && t === 1) sit(a);
      continue;
    }
    const walkingIn = a.stage === 'approach';
    if (!walkingIn && lastTimer < .45) place(a, a.front, a.front.y, s.rotY);
    let budget = WALK_SPEED * (walkingIn ? dt : Math.min(dt, a.timer - .45));
    while (budget > 0 && a.route[a.waypoint]) {
      const next = a.route[a.waypoint];
      const dx = next.x - a.x, dz = next.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0) {
        const t = Math.min(1, budget / d);
        const x = a.x + dx * t, z = a.z + dz * t;
        place(a, { x, z }, visibleGroundHeight(x, z), Math.atan2(dx, dz));
      }
      if (budget >= d) a.waypoint += walkingIn ? -1 : 1;
      budget -= d;
    }
    a.setPose(a.mesh, 'walk', a.timer * 8);
    if (!a.route[a.waypoint]) {
      if (walkingIn) {
        a.stage = 'settling';
        a.timer = 0;
        a.setPose(a.mesh, 'seating');
      } else {
        a.stage = 'away';
        a.timer = 8 + (a.i * 3 % 9);
        a.mesh.visible = false;
      }
    }
  }
}

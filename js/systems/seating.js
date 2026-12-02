import { S } from '../state.js';
import { visibleGroundHeight } from '../world/world.js';
import { toast } from '../ui/hud.js';
import { actorVisible } from './park-shifts.js';
import { claimSeat, createSeatRegistry, releaseSeat, seatedOrigin, seatedOriginY, seatPoint, seatVenueRank } from './seating-rules.js';

const registry = createSeatRegistry();
export const seatSlots = registry.slots;
export const registerSeat = registry.add;
const visitors = [];
const fallbackHip = { x: 0, z: 0 };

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
  if (s && (!atPark(p) || !p.grounded || Math.abs(p.pos.y - s.y) > .08 ||
      Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > .15)) leavePerch(p);
  return !!p.perch;
}

function canPerch(s, p) {
  return atPark(p) && p.grounded && !p.climbing && p.begging <= 0 && !p.perch && !s.occupant &&
    Math.abs(p.pos.y - s.y) < .92 && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 1.22;
}

export function buildSeating(scene, { makeHuman, setPose, setLook, registerHumanActor, startBeg, canOfferBeg }) {
  const venues = new Map();
  for (const slot of seatSlots) {
    if (slot.kind === 'blanket') continue;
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
        return canPerch(slot, p) ? 'E - perch on ' + (slot.kind === 'backrest' ? 'backrest' : 'seat') : null;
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

function approach(a, slot) {
  a.slot = slot;
  a.stage = 'approach';
  a.timer = 0;
  a.front = seatPoint(slot, slot.front ?? .45);
  a.front.y = visibleGroundHeight(a.front.x, a.front.z);
  a.entry = seatPoint(slot, (slot.front ?? .45) + 1.65);
  a.setPose(a.mesh, 'walk');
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
        approach(a, choice);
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
    const t = Math.min(1, (a.timer - (walkingIn ? 0 : .45)) / 1.5);
    const u = walkingIn ? 1 - t : t;
    const x = a.front.x + (a.entry.x - a.front.x) * u;
    const z = a.front.z + (a.entry.z - a.front.z) * u;
    place(a, { x, z }, visibleGroundHeight(x, z), s.rotY + (walkingIn ? Math.PI : 0));
    a.setPose(a.mesh, 'walk', a.timer * 8);
    if (t === 1) {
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

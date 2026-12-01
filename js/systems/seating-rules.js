export function createSeatRegistry() {
  const slots = [];
  return {
    slots,
    add(spec) {
      const slot = { ...spec, id: slots.length, occupant: null };
      slots.push(slot);
      return slot;
    },
  };
}

export function claimSeat(slot, occupant) {
  if (!occupant || slot.occupant) return false;
  slot.occupant = occupant;
  return true;
}

export function releaseSeat(slot, occupant) {
  if (!occupant || slot?.occupant !== occupant) return false;
  slot.occupant = null;
  return true;
}

export function seatVenueRank(venue) {
  let hash = 2166136261;
  for (let i = 0; i < venue.length; i++) hash = Math.imul(hash ^ venue.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function seatedOriginY(slot, scale, rigged) {
  const hips = slot.kind === 'blanket' ? (rigged ? .44 : .49) : (rigged ? .40 : .485);
  return slot.y - scale * hips;
}

const hipDepth = { chair: -.02, bench: -.10, rim: .08, step: .07 };

export function seatedOrigin(slot, scale, hip, rotY = slot.rotY) {
  const anchor = seatPoint(slot, hipDepth[slot.kind] ?? 0);
  return { ...seatPoint({ ...anchor, rotY }, -hip.z * scale, -hip.x * scale), rotY };
}

export function seatPoint(slot, forward, side = 0) {
  const sin = Math.sin(slot.rotY), cos = Math.cos(slot.rotY);
  return { x: slot.x + sin * forward + cos * side, z: slot.z + cos * forward - sin * side };
}

export function seatSegment(slot, width, depth) {
  const inset = Math.max(0, (width - depth) / 2);
  const a = seatPoint(slot, 0, -inset), b = seatPoint(slot, 0, inset);
  return { x0: a.x, z0: a.z, x1: b.x, z1: b.z, r: depth / 2, y: slot.y };
}

export function seatSupport(slot, width, depth) {
  const a = seatPoint(slot, 0, -width / 2), b = seatPoint(slot, 0, width / 2);
  return { x0: a.x, z0: a.z, x1: b.x, z1: b.z, r: depth / 2, y: slot.y, squareEnds: true };
}

function axes(rotY) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  return [[c, -s], [s, c]];
}

function rectangle(x, z, width, depth, rotY = 0) {
  return { x, z, half: [width / 2, depth / 2], axes: axes(rotY) };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

function circleOverlaps(rect, x, z, radius) {
  const offset = [x - rect.x, z - rect.z];
  const u = Math.max(0, Math.abs(dot(offset, rect.axes[0])) - rect.half[0]);
  const v = Math.max(0, Math.abs(dot(offset, rect.axes[1])) - rect.half[1]);
  return u * u + v * v < radius * radius;
}

function rectanglesOverlap(a, b) {
  const offset = [b.x - a.x, b.z - a.z];
  const extent = (r, axis) => Math.abs(dot(r.axes[0], axis)) * r.half[0] +
    Math.abs(dot(r.axes[1], axis)) * r.half[1];
  return [...a.axes, ...b.axes].every(axis => Math.abs(dot(offset, axis)) < extent(a, axis) + extent(b, axis));
}

function wallOverlaps(rect, wall) {
  const { x0, z0, x1, z1, r = .05 } = wall;
  return circleOverlaps(rect, x0, z0, r) || circleOverlaps(rect, x1, z1, r) ||
    rectanglesOverlap(rect, rectangle((x0 + x1) / 2, (z0 + z1) / 2,
      Math.hypot(x1 - x0, z1 - z0), 2 * r, Math.atan2(z0 - z1, x1 - x0)));
}

export function seatPlacementConflicts(seats, { circles, boxes, walls, burrows }) {
  const conflicts = [];
  for (const seat of seats) {
    if (!(seat.width > 0 && seat.depth > 0)) {
      conflicts.push({ seat: seat.id, kind: seat.kind, obstacle: 'missing footprint' });
      continue;
    }
    const rect = rectangle(seat.x, seat.z, seat.width, seat.depth, seat.rotY);
    const blocksSeat = shape => (shape.seatId === undefined || shape.seatId !== (seat.parentSeatId ?? seat.id)) &&
      seat.y + .25 > (shape.minY ?? -Infinity) &&
      seat.y + .005 < (shape.maxY ?? Math.max(shape.maxY0 ?? Infinity, shape.maxY1 ?? Infinity));
    const record = (obstacle, shape) => conflicts.push({ seat: seat.id, kind: seat.kind, x: seat.x, z: seat.z, obstacle, shape });
    for (const portal of burrows) {
      if (circleOverlaps(rect, portal.x, portal.z, portal.r) ||
          (portal.burrowEntrance === 'mound' && circleOverlaps(rect, portal.x + .8, portal.z + .5, .7)))
        record('burrow', portal);
    }
    for (const circle of circles) if (blocksSeat(circle) && circleOverlaps(rect, circle.x, circle.z, circle.r)) record('circle', circle);
    for (const box of boxes) {
      if (blocksSeat(box) && rectanglesOverlap(rect, rectangle((box.minX + box.maxX) / 2,
        (box.minZ + box.maxZ) / 2, box.maxX - box.minX, box.maxZ - box.minZ))) record('box', box);
    }
    for (const wall of walls) if (blocksSeat(wall) && wallOverlaps(rect, wall)) record('wall', wall);
  }
  return conflicts;
}

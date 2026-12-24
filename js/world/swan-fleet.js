// The six Swan Boats and where each one goes. Pure data and maths: the scene,
// the stowaway ride, the unit proof and the browser survey all read this file.
// Five boats keep to loops that never meet; the sixth carries the squirrel.
import { GARDEN_DOCK } from './garden-lagoon-layout.js';

const TAU = Math.PI * 2;
const loop = (id, cx, cz, rx, rz, seconds, ph = 0) =>
  Object.freeze({ id, role: 'cruise', cx, cz, rx, rz, w: TAU / seconds, ph });

// Two boats share the east loop half a lap apart. One clock drives both, so
// that gap can never close. `wait` holds station off the north shore.
export const SWAN_FLEET = Object.freeze([
  Object.freeze({ id: 'ride', role: 'ride', cx: GARDEN_DOCK.boatX, cz: GARDEN_DOCK.boatZ,
    rx: 0, rz: 0, w: 0, ph: 0, yaw: Math.PI / 2 }),
  loop('west', -148, 16.5, 4.8, 7, 66, .6),
  loop('east-1', -116.5, 21, 5.8, 9, 84, 0),
  loop('east-2', -116.5, 21, 5.8, 9, 84, Math.PI),
  loop('north-east', -116.5, -14.5, 3, 3.2, 46, 2.1),
  Object.freeze({ id: 'north', role: 'wait', cx: -130, cz: -48.9,
    rx: .5, rz: .15, w: TAU / 40, ph: 0, yaw: Math.PI / 2 }),
]);

// A box that contains every drawn part of a boat, bumpers and flags included.
export const SWAN_HULL = Object.freeze({ halfWidth: 1.72, halfLength: 4.86 });

export function swanDriftPose(d, seconds, out = {}) {
  const th = d.ph + seconds * d.w;
  out.x = d.cx + d.rx * Math.cos(th);
  out.z = d.cz + d.rz * Math.sin(th);
  out.yaw = d.yaw !== undefined ? d.yaw
    : Math.atan2(d.rx * Math.sin(th) * d.w, -d.rz * Math.cos(th) * d.w);
  return out;
}

export function swanHullPoints(pose, step = .3) {
  const { halfWidth: w, halfLength: l } = SWAN_HULL, c = Math.cos(pose.yaw), s = Math.sin(pose.yaw), out = [];
  const add = (x, z) => out.push([pose.x + c * x + s * z, pose.z - s * x + c * z]);
  const nx = Math.ceil(2 * w / step), nz = Math.ceil(2 * l / step);
  for (let i = 0; i <= nx; i++) for (const z of [-l, l]) add(-w + 2 * w * i / nx, z);
  for (let i = 1; i < nz; i++) for (const x of [-w, w]) add(x, -l + 2 * l * i / nz);
  return out;
}

// Gap between two hull boxes along their best separating axis: a lower bound
// on the true distance, and negative when they overlap.
export function swanHullGap(a, b) {
  const { halfWidth: w, halfLength: l } = SWAN_HULL, dx = b.x - a.x, dz = b.z - a.z;
  const turn = b.yaw - a.yaw, c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
  let best = -Infinity;
  for (const p of [a, b]) {
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    best = Math.max(best,
      Math.abs(dx * cos - dz * sin) - w - w * c - l * s,
      Math.abs(dx * sin + dz * cos) - l - l * c - w * s);
  }
  return best;
}

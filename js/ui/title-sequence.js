// SCURRY - the title: slow establishing shots at squirrel height, briefed with
// far more gravity than a squirrel deserves.
import { S } from '../state.js';
import { visibleGroundHeight } from '../world/world.js';
import { clockString } from '../systems/daycycle.js';
import { WINTER_PANTRY_GOAL } from '../systems/winter-pantry.js';

// [x, height above ground, z] at each end of the move, and what it looks at.
const SHOTS = [
  { place: 'Footbridge, Public Garden', status: () => 'One squirrel. Hungry.',
    from: [-97, 2.4, 9], to: [-101, 1.5, -5], look: [-138, 1.6, 0] },
  { place: 'State House, Beacon Hill', status: () => 'Dome confirmed gold. Not edible.',
    from: [139, .8, -41], to: [150, 1.1, -45], look: [184, 11, -90] },
  { place: 'The Hollow, near the Frog Pond', status: () => 'Pantry at ' + S.stash + ' of ' + WINTER_PANTRY_GOAL + '.',
    from: [66, .5, 6], to: [71, .8, 2.5], look: [80, 4, -8] },
  { place: 'Park Street station', status: () => 'Rats report minor delays.',
    from: [169, .6, -19], to: [174, .9, -21], look: [181, 2, -32] },
  { place: 'Parkman Bandstand', status: () => 'Ranger in the area. Carries a net.',
    from: [118, .5, 57], to: [123, 1.2, 59], look: [140, 3, 42] },
];
const NO_SHADOWS = { x: 0, z: -3000 }; // the shadow box moves off the map; nothing recompiles
const SHOT_SECONDS = 9, CUT_SECONDS = .4, SLEEP_AFTER = 150;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

let time = 0, total = 0, shot = 0, moving = false;
const line = () => document.getElementById('briefing');
const text = () => SHOTS[shot].place + '\n' + clockString(S.timeHours) + ' hours\n' + SHOTS[shot].status();
function frame(camera) {
  const { from, to, look } = SHOTS[shot];
  // On a wide screen the words own the left, so the subject sits right of centre.
  const w = innerWidth, h = innerHeight;
  if (w > h) camera.setViewOffset(w, h, -w * .2, 0, w, h);
  else camera.clearViewOffset();
  const k = Math.min(1, time / SHOT_SECONDS), p = from.map((v, i) => v + (to[i] - v) * k);
  camera.position.set(p[0], visibleGroundHeight(p[0], p[2]) + p[1], p[2]);
  // Shadows fall where the title is looking; phones skip them until Play.
  S.sunFocus = S.isTouch ? NO_SHADOWS : camera.position;
  camera.lookAt(look[0], visibleGroundHeight(look[0], look[2]) + look[1], look[2]);
}
export function openTitle(camera) {
  frame(camera);
  line().textContent = text();
}
// Motion waits for the park to finish streaming, so it never slows a load.
export function rollTitle() { moving = !still; time = 0; }
export const titleIsMoving = () => moving && total < SLEEP_AFTER;
export function updateTitle(dt, camera) {
  if (!titleIsMoving()) return;
  time += dt; total += dt;
  const cut = document.getElementById('title-cut');
  if (time > SHOT_SECONDS - CUT_SECONDS) cut.style.opacity = 1;
  if (time >= SHOT_SECONDS) {
    time = 0; shot = (shot + 1) % SHOTS.length;
    cut.style.opacity = 0;
  }
  const full = text(), typed = shot || total > SHOT_SECONDS ? full.slice(0, Math.floor(time * 34)) : full;
  if (line().textContent !== typed) line().textContent = typed;
  frame(camera);
}
export function closeTitle(camera) {
  camera.clearViewOffset();
  S.sunFocus = null;
  moving = false;
  document.getElementById('title-cut').style.opacity = 0;
}

// SCURRY - food: spawn, toss, gather, carry and bury.
// Sources: begging tosses, benches, the pretzel cart, trash cans (jackpot),
// and picnic blankets (steal it when they're not looking... or don't).

import { deed } from './deeds.js';
import * as THREE from 'three';
import { S } from '../state.js';
import { visibleGroundHeight, isGrass } from '../world/world.js';
import { sfx } from './audio.js';
import { toast, setGossip } from '../ui/hud.js';
import { playerGroundHeight, setCarriedVisual, surfaceAt, interactionLineClear } from './player.js';
import { walkSurface } from './collision.js';
import { ACORN_PATCH, NUT_CARRY_LIMIT, WINTER_PANTRY_GOAL, crossedPantryMilestone, isPantryNut, pantryCarryValue, pantryMilestoneMessage } from './winter-pantry.js';

const FOOD_STYLE = {
  acorn:    { color: 0x7a4a22, s: 0.055 },
  peanut:   { color: 0xc8a86a, s: 0.045 },
  popcorn:  { color: 0xf5edd6, s: 0.05 },   // arena spill (TD Garden destination)
  croissant:{ color: 0xd9a860, s: 0.075 },  // rat-market premium
};
// A shared sphere and one material per type: repeated food pickups and
// respawns shouldn't compile hundreds of identical GPU materials on iPhones.
const geoCache = new THREE.SphereGeometry(1, 8, 6);
const foodMats = {};
const capGeo = new THREE.SphereGeometry(FOOD_STYLE.acorn.s * 0.95, 8, 5);
const capMat = new THREE.MeshStandardMaterial({ color: 0x54331a, roughness: 1 });

function makeSandwich() {
  const group = new THREE.Group();
  for (const [y, height, size, color] of [
    [-.035,.028,1,0xe5be75], [-.012,.014,1.05,0x569134], [-.001,.013,.97,0xc56a48],
    [.021,.030,1,0xf3d497],
  ]) {
    const shape = new THREE.Shape().moveTo(-.09 * size, -.067 * size)
      .lineTo(.094 * size, -.061 * size).lineTo(-.068 * size, .10 * size).closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: height, bevelEnabled: true, bevelSize: .005, bevelThickness: .003, bevelSegments: 1,
    }).rotateX(-Math.PI / 2).translate(0, y - height / 2, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: .92 }));
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

function makePretzel() {
  const knots = [[-.053,-.037,0],[.004,.025,0],[.052,.047,0],[.089,.019,0],[.085,-.035,0],
    [.035,-.058,0],[-.035,-.058,0],[-.085,-.035,0],[-.089,.019,0],[-.052,.047,0],
    [-.004,.025,.026],[.053,-.037,0]];
  const strand = new THREE.CatmullRomCurve3(knots.map(([x,z,over]) => new THREE.Vector3(x, -.037 + over, z)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(strand, 36, .013, 6),
    new THREE.MeshStandardMaterial({ color: 0xb66a2a, roughness: .76 }));
  mesh.castShadow = true;
  return mesh;
}

const snackTemplates = { sandwich: makeSandwich(), pretzel: makePretzel() };

function makeFoodMesh(type) {
  if (snackTemplates[type]) return snackTemplates[type].clone();
  const st = FOOD_STYLE[type];
  const mat = foodMats[type] || (foodMats[type] = new THREE.MeshStandardMaterial({ color: st.color, roughness: 0.9 }));
  const m = new THREE.Mesh(geoCache, mat);
  m.scale.set(st.s, st.s * 0.75, st.s * 1.25);
  m.castShadow = true;
  if (type === 'acorn') {
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = st.s * 0.5; cap.scale.y = 0.5;
    m.add(cap);
  }
  return m;
}

export function spawnFood(type, x, z, opts = {}) {
  const gy = opts.y ?? visibleGroundHeight(x, z);
  return placeFood(type, makeFoodMesh(type), x, z, gy, opts);
}

function placeFood(type, mesh, x, z, gy, opts = {}) {
  mesh.position.set(x, gy + 0.05, z);
  S.scene.add(mesh);
  // Preserve an explicitly placed floor (arena parquet, Esplanade lawn,
  // canopy cache). The old per-frame groundHeight() snap moved all those
  // foods to y=0 regardless of the destination's visible floor.
  const item = { type, mesh, x, z, floorY: gy,
    source: opts.source || 'world', steal: !!opts.steal,
    blanket: opts.blanket || null, born: performance.now() };
  S.foods.push(item);
  return item;
}

const projectiles = [];
// Settle on the highest real support at or just below the aim point: the
// lawn, a bench, the bridge deck, or a destination's own floor.
export function tossFood(type, from, to, floorY = surfaceAt(to.x, to.z, to.y, 0.015)) {
  const mesh = makeFoodMesh(type);
  mesh.position.copy(from);
  S.scene.add(mesh);
  const target = new THREE.Vector3(to.x, floorY + 0.05, to.z);
  projectiles.push({ mesh, type, from: from.clone(), to: target, floorY, t: 0, dur: 0.55 });
}

// ambient spawns near benches, carts, trash cans
const AMBIENT = [
  ['acorn', 30, -58], ['acorn', 92, -25], ['peanut', 55, -10], ['pretzel', 124, 52],
  ['acorn', 15, 66], ['peanut', 172, 4], ['acorn', -100, -18], ['peanut', -163, 18],
  ['sandwich', 44, -26], ['acorn', 108, 30], ['peanut', -88, 60], ['acorn', 66, 84],
  ['pretzel', -20, -50], ['acorn', 190, -56], ['peanut', 8, -84], ['acorn', -150, -60],
];
let respawnTimer = 8;
const restockable = (x, z) => (x < 172 || z > -72) && isGrass(x, z);
const acornPatch = [];

export function acornPatchForage() {
  const acorns = S.foods.filter(food => food.source === 'acorn-patch');
  return { count: acorns.length, target: nearestForageFood(acorns) };
}

export function stockedPicnic() {
  return nearestForageFood(S.foods.filter(food => food.blanket));
}

function nearestForageFood(foods) {
  const pos = S.player.pos;
  let nearest = null, distance = Infinity;
  for (const food of foods) {
    const d = Math.hypot(pos.x - food.x, pos.z - food.z);
    if (d < distance) {
      nearest = food;
      distance = d;
    }
  }
  return nearest;
}

export function initFood() {
  for (const [type, x, z] of AMBIENT) spawnFood(type, x, z, { source: 'ambient' });
  for (const [x, z] of ACORN_PATCH.spots) {
    if (!isGrass(x, z) || S.solids.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 0.6)) continue;
    acornPatch.push({ x, z, item: spawnFood('acorn', x, z, { source: 'acorn-patch' }), wait: 65 });
  }
  // blanket food: stealable
  for (const b of S.blankets) {
    for (const [type, dx, dz] of [['sandwich', .4, -.3], ['pretzel', -.5, .5]]) {
      const x = b.x + dx, z = b.z + dz;
      spawnFood(type, x, z, { steal: true, blanket: b, y: b.clothHeight(x, z) });
    }
  }
  // trash can jackpots: interactable digs
  for (const c of S.trashCans || []) {
    const lip = surfaceAt(c.x, c.z, c.y + 1, 0);
    let cooldown = 0;
    S.interactables.push({
      x: c.x, z: c.z, y: c.y, r: 1.5,
      label: () => cooldown > 0 ? null : 'E - raid trash can',
      action: () => {
        if (cooldown > 0) return;
        cooldown = 45;
        sfx.dig();
        if (Math.random() < 0.8) {
          const type = ['pretzel', 'sandwich', 'peanut'][(Math.random() * 3) | 0];
          const p = S.player.pos;
          tossFood(type, new THREE.Vector3(c.x, lip, c.z), p, surfaceAt(p.x, p.z, p.y, 0.005));
          toast('jackpot. perfectly good food, thrown away. humans.', 2.6);
        } else {
          toast('just a banana peel. tragic.', 2.2);
        }
      },
      tick: (dt) => { if (cooldown > 0) cooldown -= dt; },
    });
  }
}

export function dropCarried() {
  if (!S.carried) return null;
  const P=S.player.pos;
  let angle = Math.random() * Math.PI * 2;
  let first = null;
  for (const type of [S.carried, ...S.cheekNuts]) {
    const x = P.x + 0.4 * Math.cos(angle), z = P.z + 0.4 * Math.sin(angle);
    const item = spawnFood(type,x,z,{y:surfaceAt(x,z,P.y+.25,0)});
    first ??= item;
    angle += Math.PI * 2 / NUT_CARRY_LIMIT;
  }
  clearCarried();
  return first;
}

export function updateFood(dt) {
  for (const spot of acornPatch) {
    if (S.foods.includes(spot.item)) continue;
    spot.wait -= dt;
    const p = S.player.pos;
    if (spot.wait <= 0 && Math.hypot(p.x - spot.x, p.z - spot.z) > 9) {
      spot.item = spawnFood('acorn', spot.x, spot.z, { source: 'acorn-patch' });
      spot.wait = 65;
    }
  }
  // toss arcs
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.t += dt / p.dur;
    if (p.t >= 1) {
      projectiles.splice(i, 1);
      p.mesh.rotation.x = 0;
      placeFood(p.type, p.mesh, p.to.x, p.to.z, p.floorY);
    } else {
      p.mesh.position.lerpVectors(p.from, p.to, p.t);
      p.mesh.position.y += Math.sin(p.t * Math.PI) * 1.1;
      p.mesh.rotation.x += dt * 9;
    }
  }
  // Gentle bob/glint on food. Static floors were sampled once at spawn;
  // caller-provided ground heights must survive every frame (other realms).
  const now = performance.now() / 1000;
  for (const f of S.foods) {
    if(f.blanket)f.mesh.visible=f.blanket.mesh?.visible!==false;
    f.mesh.position.y = (f.steal ? f.mesh.position.y : f.floorY + 0.05 + Math.sin(now * 2 + f.x) * 0.008);
    f.mesh.rotation.y += dt * 0.7;
  }
  // ambient respawn keeps the park stocked
  respawnTimer -= dt;
  if (respawnTimer <= 0) {
    respawnTimer = 9;
    // Canopy caches, market croissants and destination snacks live in the
    // same registry but must NOT exhaust the Common's ambient food budget.
    // Cap the park's freely scattered ground food independently.
    let ambientCount = 0;
    for (const food of S.foods) if (food.source === 'ambient') ambientCount++;
    if (ambientCount < 20) {
      // An anchor can itself sit too near a path, so it earns no free pass:
      // move on to the next one until a spot is really open lawn.
      const first = (Math.random() * AMBIENT.length) | 0;
      for (let i = 0; i < AMBIENT.length; i++) {
        const [type, x, z] = AMBIENT[(first + i) % AMBIENT.length];
        const nx = x + (Math.random() - 0.5) * 6, nz = z + (Math.random() - 0.5) * 6;
        const spot = [[nx, nz], [x, z]].find(([sx, sz]) => restockable(sx, sz));
        if (!spot) continue;
        spawnFood(type, spot[0], spot[1], { source: 'ambient' });
        break;
      }
    }
  }
  for (const it of S.interactables) if (it.tick) it.tick(dt);
}

// pickup / steal / bury decisions, called from main's interaction scan
// Vertical pickup gate, in metres between the food's y and the player's
// FEET y (S.player.pos is feet - see state.js / player.js). Food items
// store no y of their own (spawnFood keeps only x/z on the item), so the
// gate reads f.mesh.position.y, which is the live y at scan time: main's
// loop runs scanInteractions after updateFood and updateCanopy, so cache
// food has already been re-pinned to its branch for this frame.
// Explicit spawn floors are stable and do not get overwritten by a home-park
// height sample each frame (critical for Esplanade, TD Garden and roofs).
// Per-source audit of intended dy (food mesh y minus feet y):
//   ground spawns / respawns / drops / swaps / beg + trash-can tosses:
//     supporting surface + 0.05, dy ~0.05
//   blanket steal food: mesh pinned 0.05m above the local cloth
//   ground food grabbed from a low walkable surface beside it
//     (bandstand stage gy+1.1, bridge deck 1.15, monument step gy+1.2):
//     dy up to ~1.25 - the highest intended case, sets the gate floor
//   canopy cache food (canopy.js): mesh at platY + 0.07 where platY is
//     canopyY - 0.55 and elm canopyY is gy + 7.1..10.6, so dy ~0.07
//     standing on the canopy platform, but dy >= ~6.6 from the ground
// Drops and trash jackpots settle on their queried landing surface.
const FOOD_REACH_Y = 1.5;
const FOOD_REACH_XZ = 1.15;
function canReachFood(f, pos) {
  return S.foods.includes(f) && f.mesh.visible !== false && Math.abs(f.mesh.position.y - pos.y) <= FOOD_REACH_Y
    && Math.hypot(pos.x - f.x, pos.z - f.z) <= FOOD_REACH_XZ;
}
function cheeksFullFor(type) {
  return isPantryNut(type) && isPantryNut(S.carried) && S.cheekNuts.length >= NUT_CARRY_LIMIT - 1;
}

export function nearestFoodAction() {
  const P = S.player.pos;
  let best = null, bd = 1e9;
  for (const f of S.foods) {
    if (f.mesh.visible === false || cheeksFullFor(f.type) || Math.abs(f.mesh.position.y - P.y) > FOOD_REACH_Y) continue;
    const d = Math.hypot(P.x - f.x, P.z - f.z);
    if (d <= FOOD_REACH_XZ && d < bd && interactionLineClear(P,f.x,f.mesh.position.y,f.z)) {
      bd = d; best = f;
    }
  }
  if (!best || bd > FOOD_REACH_XZ) return null;
  if (best.steal) {
    const b = best.blanket;
    return {
      distance: bd,
      label: (S.carried ? 'E - swap for ' + best.type : 'E - snatch it')
        + (b.lookingAway ? ' (they\'re not looking)' : ' (THEY ARE LOOKING)'),
      action: () => {
        // The crow, goose or another input may already have consumed it
        // since the last prompt scan. Never remove a different inventory item.
        if (!collectFood(best, P)) return;
        if (!b.lookingAway) {
          S.rangerAlert = 14;
          sfx.yelp();
          toast('SPOTTED. the ranger has been informed. rude.', 3);
        } else {
          deed('smooth');
          toast('smooth. a true professional.', 2);
        }
      },
    };
  }
  return {
    distance: bd,
    label: S.carried && !(isPantryNut(S.carried) && isPantryNut(best.type))
      ? 'E - swap for ' + best.type : 'E - take ' + best.type,
    action: () => collectFood(best, P),
  };
}

function collectFood(item, pos) {
  if (!canReachFood(item, pos) || cheeksFullFor(item.type) ||
      !interactionLineClear(pos,item.x,item.mesh.position.y,item.z) || !removeFood(item)) return false;
  if (isPantryNut(item.type) && isPantryNut(S.carried)) {
    S.cheekNuts.push(item.type);
  } else {
    dropCarried();
    S.carried = item.type;
    setCarriedVisual(item.type);
  }
  sfx.chomp();
  return true;
}

function clearCarried() {
  S.carried = null;
  S.cheekNuts.length = 0;
  setCarriedVisual(null);
}

export function takeCarriedSnack() {
  const snack = S.carried;
  if (!snack) return null;
  S.carried = S.cheekNuts.shift() || null;
  setCarriedVisual(S.carried);
  return snack;
}
function removeFood(f) {
  const index = S.foods.indexOf(f);
  if (index < 0) return false;
  S.foods.splice(index, 1);
  S.scene.remove(f.mesh);
  return true;
}
// shared removal for other systems (geese eating off the bridge deck)
export function removeFoodItem(f) { removeFood(f); }

// The home park owns isGrass(): away from the Common/Garden its paths and
// lagoon tests are undefined, so remote concrete and even burrow tunnels
// previously passed as grass. Keep the rule local until a realm supplies its
// own explicit buryable ground mask (never silently treat all land as grass).
function canBuryHere() {
  const player = S.player;
  const P = player.pos;
  if (!S.carried || !player.grounded || player.climbing || player.perch || player.onSwanBoat) return false;
  if (player.inHollow || player.inBurrow || player.inFenway || player.inGarden ||
      player.inCityHall || player.inEsplanade || player.inMBTA) return false;
  if (!isGrass(P.x, P.z)) return false;
  const ground = playerGroundHeight(P.x, P.z);
  if (Math.abs(P.y - ground) > .005 || surfaceAt(P.x, P.z, P.y, .005) > ground) return false;
  return !S.blankets.some(b => walkSurface(P.x,P.z,Infinity,0,-Infinity,[],[],[b.support]) !== -Infinity);
}
export function buryAction() {
  if (!canBuryHere()) return null;
  return {
    label: S.cheekNuts.length ? 'F - bury ' + (1 + S.cheekNuts.length) + ' nuts' : 'F - bury the ' + S.carried,
    action: () => {
      // A prompt may be executed twice before the next render, or after
      // teleport / jump. Reject stale actions instead of minting free stash.
      if (!canBuryHere()) return;
      const value = pantryCarryValue(S.carried, S.cheekNuts.length);
      const previousStash = S.stash;
      if (S.cheekNuts.length === NUT_CARRY_LIMIT - 1) deed('cheeks');
      clearCarried();
      S.stash += value;
      sfx.dig();
      const milestone = crossedPantryMilestone(previousStash, S.stash);
      toast(milestone ? pantryMilestoneMessage(milestone)
        : '+' + value + ' to the winter pantry · ' + S.stash + ' stored.', milestone ? 4.2 : 2.4);
      if (S.onStashChange) S.onStashChange();
      if (milestone === WINTER_PANTRY_GOAL && !S.pantryEarned) {
        S.pantryEarned = true;
        S.onPantryEarned?.();
      }
    },
  };
}

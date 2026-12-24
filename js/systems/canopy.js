// SCURRY - canopy highways: the squirrel world above the park.
// Deliberate branch routes between neighbouring big trees whose crowns
// nearly touch, cache hollows stocked with bonus food on those routes,
// one dead snag bridging Charles Street, and a lookout perch on the west
// edge of the Common with the stream cam bolted to it.
//
// The upper bark faces are walkable between the two canopy discs, so
// feet follow the same curved, cambered surface that WebGL draws.
//
// Build order: trees.js calls buildCanopy() after fitting the Common and
// Garden crowns. Cache food
// is stocked through food.js's spawnFood(); updateFood() snaps non-steal
// food meshes to the ground every frame, so updateCanopy() (called from
// main right after updateHollow, i.e. after updateFood) re-pins cache
// food to its branch and runs the slow-restock timers.

import * as THREE from 'three';
import { S, MAP } from '../state.js';
import { groundHeight } from '../world/world.js';
import { registerSweepTarget } from '../world/sweep-targets.js';
import { barkTex } from '../world/textures.js';
import { spawnFood } from './food.js';
import { toast } from '../ui/hud.js';
import { sfx } from './audio.js';

// bridge admission: crowns nearly touch, heights compatible
const MAX_DIST = 14;      // trunk-to-trunk metres
const MAX_GAP = 7;        // open air between canopy platform edges
const MAX_DY = 3.2;       // platform height difference
const LOOP_GAP = 2.5;     // crowns actually touching: keep loop hops too
const CACHE_COUNT = 6;
const CACHE_RESPAWN = 150; // seconds before a raided hollow restocks
const CACHE_STOCK = ['acorn', 'peanut'];

let built = false;
const caches = [];        // {x, z, y, tree, stock: [{type, item}], timer}
let perchState = null;    // {x, z, y, tree, cooldown}

const platY = (t) => t.crown.y;
const platR = (t) => t.crown.r;

// ---------------------------------------------------------------- network
// Kruskal over candidate pairs, shortest crown-gap first, plus short loop
// hops where crowns genuinely touch. Returns index pairs into S.trees.
function computeNetwork(trees) {
  const cand = [];
  for (let i = 0; i < trees.length; i++) for (let j = i + 1; j < trees.length; j++) {
    const a = trees[i], b = trees[j];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    const gap = d - platR(a) - platR(b);
    const dy = Math.abs(platY(a) - platY(b));
    if (d <= MAX_DIST && gap <= MAX_GAP && dy <= MAX_DY) cand.push({ i, j, d, gap, dy });
  }
  cand.sort((p, q) => p.gap - q.gap || p.d - q.d);
  const parent = trees.map((_, i) => i);
  const find = (x) => parent[x] === x ? x : (parent[x] = find(parent[x]));
  const edges = [];
  for (const e of cand) {
    const a = find(e.i), b = find(e.j);
    if (a !== b) { parent[a] = b; edges.push(e); }
    else if (e.gap <= LOOP_GAP) edges.push(e);
  }
  return edges;
}

// ------------------------------------------------------------ bridge build
let barkMat, routeMat, snagMat;
const limbGeo = new THREE.CylinderGeometry(0.11, 0.15, 1, 6);
const UP = new THREE.Vector3(0, 1, 0);

function limb(scene, from, to, mat) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  if (len < 0.01) return;
  const m = new THREE.Mesh(limbGeo, mat || barkMat);
  m.scale.set(1, len, 1);
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  m.castShadow = true;
  scene.add(m);
}

// deterministic per-bridge rng (textures.js LCG style - same park every load)
function bridgeRng(a, b) {
  let s = (Math.round((a.x + 220) * 131 + (a.z + 140) * 17) * 48271 +
    Math.round((b.x + 220) * 131 + (b.z + 140) * 17) * 69621) % 2147483646 + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

const LIMB_RADIAL = 8;
function appendLimb({ pos, uv, idx }, rings, side, phase, crowns = []) {
  const stride = LIMB_RADIAL + 1;
  const offset = pos.length / 3;
  const vertices = [];
  let length = 0;
  for (let i = 0; i < rings.length; i++) {
    const { x, y, z, r, depth } = rings[i];
    if (i) length += Math.hypot(x - rings[i - 1].x, y - rings[i - 1].y, z - rings[i - 1].z);
    for (let j = 0; j <= LIMB_RADIAL; j++) {
      const th = (j / LIMB_RADIAL) * Math.PI * 2;
      const across = Math.cos(th) * r * (1 + .1 * Math.sin(3 * th + phase + length * .6));
      const vx = Math.fround(x + side.x * across), vz = Math.fround(z + side.z * across);
      let camber = 1;
      if (j <= LIMB_RADIAL / 2 || j === LIMB_RADIAL) {
        for (const crown of crowns) {
          const edge = Math.abs(Math.hypot(vx - crown.x, vz - crown.z) - crown.r);
          camber = Math.min(camber, Math.max(0, edge - .36) / .7);
        }
      }
      const v = { x: vx, y: Math.fround(y - (1 - Math.sin(th)) * depth * camber), z: vz };
      vertices.push(v);
      pos.push(v.x, v.y, v.z);
      uv.push(j / LIMB_RADIAL, length / 1.35);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const branchTop = [];
    for (let j = 0; j < LIMB_RADIAL; j++) {
      const a = i * stride + j, b = a + stride;
      idx.push(offset + a, offset + a + 1, offset + b,
        offset + b, offset + a + 1, offset + b + 1);
      if (crowns.length && j < LIMB_RADIAL / 2) {
        branchTop.push([vertices[a], vertices[a + 1], vertices[b]],
          [vertices[b], vertices[a + 1], vertices[b + 1]]);
      }
    }
    if (crowns.length) {
      const top = branchTop.flat();
      S.platformSegments.push({
        branchTop,
        minX: Math.min(...top.map(v => v.x)), maxX: Math.max(...top.map(v => v.x)),
        minZ: Math.min(...top.map(v => v.z)), maxZ: Math.max(...top.map(v => v.z)),
      });
    }
  }
  for (let j = 1; j < LIMB_RADIAL - 1; j++) {
    const last = offset + (rings.length - 1) * stride;
    idx.push(offset, offset + j + 1, offset + j, last, last + j, last + j + 1);
  }
}

function buildBridge(batches, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d < .01) return 0;
  const side = { x: dz / d, z: -dx / d };
  const ya = platY(a), yb = platY(b);
  const crowns = [a.crown, b.crown];
  const exit = Math.min(1, crowns[0].r / d), entry = Math.max(0, 1 - crowns[1].r / d);
  // No part of a crown projects past these joins along the route axis.
  // When crowns touch, put the extra ramp length over the lower disc.
  const rise = Math.abs(yb - ya);
  const runway = Math.min(1, Math.max(.1, rise * .65) / d);
  const t0 = ya < yb ? Math.max(0, Math.min(exit, entry - runway)) : exit;
  const t1 = ya < yb ? entry : Math.min(1, Math.max(entry, exit + runway));
  const R = bridgeRng(a, b);
  const bend = (R() < .5 ? -1 : 1) * Math.min(1.4, d * (.055 + R() * .045));
  const phase = R() * Math.PI * 2;
  const sag = Math.min(.68, d * .052, Math.max(0, entry - exit) * d * .12);
  const n = Math.max(8, Math.ceil(d / .65));
  const ringAt = t => {
    const u = t <= t0 ? 0 : t >= t1 ? 1 : (t - t0) / (t1 - t0);
    const curve = Math.sin(Math.PI * t) * (bend + .18 * Math.sin(phase + t * 9));
    const rootA = Math.exp(-t * d / 1.45), rootB = Math.exp(-(1 - t) * d / .85);
    const r = .64 - .21 * t + .38 * rootA + .23 * rootB + .035 * Math.sin(phase + t * 16);
    return {
      x: a.x + dx * t + side.x * curve,
      y: ya + (yb - ya) * u - Math.sin(Math.PI * u) * sag,
      z: a.z + dz * t + side.z * curve,
      r, depth: r * .69 + .31 * rootA + .15 * rootB,
    };
  };
  const knots = [...Array.from({ length: n + 1 }, (_, i) => i / n), t0, t1].sort((a,b) => a - b);
  const rings = knots.filter((t,i) => !i || t - knots[i - 1] > 1e-6).map(ringAt);

  const key = Math.floor((a.x + b.x) / 64) + ',' + Math.floor((a.z + b.z) / 64);
  if (!batches.has(key)) batches.set(key, { pos: [], uv: [], idx: [], routes: [] });
  const batch = batches.get(key);
  appendLimb(batch, rings, side, phase, crowns);
  const margin = Math.min(.5 / d, .2);
  batch.routes.push({
    name: `Link ${a.x.toFixed(2)},${a.z.toFixed(2)} → ${b.x.toFixed(2)},${b.z.toFixed(2)}`,
    path: [margin, ...knots.filter(t => t > margin && t < 1 - margin), 1 - margin]
      .map(ringAt).map(({ x, y, z }) => [x, y, z]),
  });

  for (const t of d > 10 ? [.32, .67] : [.52]) {
    const root = ringAt(Math.round(n * t) / n), sign = R() < .5 ? -1 : 1;
    const reach = .8 + R() * .65;
    const fx = side.x * sign * reach + dx / d * .6, fz = side.z * sign * reach + dz / d * .6;
    const length = Math.hypot(fx, fz), forkSide = { x: fz / length, z: -fx / length };
    const fork = [0, .34, .69, 1].map(u => {
      const r = .17 * (1 - u) + .012;
      return {
        x: root.x + side.x * sign * root.r * .54 + fx * u,
        y: root.y - root.depth * .82 + reach * u * (.32 + .25 * u),
        z: root.z + side.z * sign * root.r * .54 + fz * u,
        r, depth: r,
      };
    });
    appendLimb(batch, fork, forkSide, phase);
  }
  return d;
}

function addBranchMeshes(scene, batches) {
  for (const { pos, uv, idx, routes } of batches.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, routeMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.scurryCanopyBranches = true;
    scene.add(mesh);
    for (const { name, path } of routes)
      registerSweepTarget('park', name, 'canopy', path[0], path.at(-1), [mesh], path);
  }
}

// ------------------------------------------------------- Charles St snag
// The Common and the Garden face each other across Charles Street with no
// crowns anywhere near touching (nearest pair ~34m). One dead snag at the
// midpoint is the waypoint: climbable, a small bare platform on top, and
// a bridge leg to each side. Registered exactly like a normal tree, so
// the climb system, solids and canopy logic all treat it as one.
function buildSnag(scene, trees) {
  let A = null, B = null, bd = 1e9;
  for (const a of trees) {
    if (a.x <= MAP.charlesMaxX) continue;
    for (const b of trees) {
      if (b.x >= MAP.charlesMinX) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < bd) { bd = d; A = a; B = b; }
    }
  }
  if (!A || !B) return null;
  const x = (A.x + B.x) / 2, z = (A.z + B.z) / 2;
  const gy = groundHeight(x, z);
  const py = (platY(A) + platY(B)) / 2;
  const canopyY = py + 0.55;
  const crown = { x, z, r: 1.55, y: py };
  const rec = { x, z, r: 0.42, trunkRadius: 0.55, gy, trunkTop: canopyY - 0.6, canopyY, canopyR: 1.7, snag: true, crown };
  S.trees.push(rec);
  trees.push(rec);
  S.platforms.push(crown);
  S.solids.push({ x, z, r: rec.trunkRadius, minY: gy - 0.2, maxY: rec.trunkTop });
  // bare grey trunk + stub limbs, no leaves - it is very dead
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.52, canopyY - gy, 7), snagMat);
  trunk.position.y = (canopyY - gy) / 2;
  trunk.castShadow = true;
  g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 1.5, 5), snagMat);
    stub.position.y = (canopyY - gy) * (0.72 + i * 0.09);
    stub.rotation.z = 1.0;
    stub.rotation.y = i * 2.1;
    stub.translateY(0.7);
    stub.castShadow = true;
    g.add(stub);
  }
  g.position.set(x, gy, z);
  scene.add(g);
  return { rec, A, B, gap: bd };
}

// ------------------------------------------------------------ cache hollow
// A dark knot-hole on a stub limb at a route junction, stocked with bonus
// food via food.js's spawnFood. Pickup is the normal food flow; when a
// stocked item leaves S.foods it was collected, and the hollow restocks
// after CACHE_RESPAWN seconds.
function buildCache(scene, tree, neighbours) {
  // face the cache along the average bridge direction out of this tree
  let dx = 1, dz = 0;
  if (neighbours.length) {
    dx = 0; dz = 0;
    for (const nb of neighbours) { dx += nb.x - tree.x; dz += nb.z - tree.z; }
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  }
  const off = platR(tree) * 0.55;
  const x = tree.x + dx * off, z = tree.z + dz * off;
  const y = platY(tree) + 0.07;
  // stub limb from the trunk out to the cache point, just under the food
  limb(scene,
    new THREE.Vector3(tree.x, platY(tree) - 0.22, tree.z),
    new THREE.Vector3(x + dx * 0.5, platY(tree) - 0.22, z + dz * 0.5));
  // knot-hole disc + bark rim on a short upright stub at the junction
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.62, 7), barkMat);
  stub.position.set(x + dx * 0.42, y + 0.18, z + dz * 0.42);
  stub.castShadow = true;
  scene.add(stub);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.17, 16),
    new THREE.MeshBasicMaterial({ color: 0x120a05 }));
  hole.scale.y = 1.3;
  hole.position.set(x + dx * 0.42 + dx * 0.17, y + 0.24, z + dz * 0.42 + dz * 0.17);
  hole.lookAt(hole.position.x + dx, hole.position.y, hole.position.z + dz);
  scene.add(hole);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 6, 14), barkMat);
  rim.position.copy(hole.position);
  rim.lookAt(rim.position.x + dx, rim.position.y, rim.position.z + dz);
  scene.add(rim);

  const slot = { x, z, y, tree, stock: [], timer: 0 };
  slot.stock = CACHE_STOCK.map((type, i) => ({
    type,
    item: spawnFood(type, x + (i ? 0.38 : -0.1), z + (i ? 0.3 : 0.12), { y: y - 0.05 }),
  }));
  caches.push(slot);
  return slot;
}

function pickCacheTrees(trees, edges) {
  const deg = new Map(), adj = new Map();
  for (const e of edges) {
    deg.set(e.i, (deg.get(e.i) || 0) + 1);
    deg.set(e.j, (deg.get(e.j) || 0) + 1);
    (adj.get(e.i) || adj.set(e.i, []).get(e.i)).push(e.j);
    (adj.get(e.j) || adj.set(e.j, []).get(e.j)).push(e.i);
  }
  const picks = [];
  const hollowIdx = trees.findIndex((t) => t.hollow);
  if (hollowIdx >= 0 && deg.has(hollowIdx)) picks.push(hollowIdx);
  // Frog Pond hub: highest-degree bridged tree near the pond
  let hub = -1, hd = 0;
  for (const [i, d] of deg) {
    const t = trees[i];
    if (Math.hypot(t.x - 92, t.z + 5) < 48 && d > hd && !picks.includes(i)) { hd = d; hub = i; }
  }
  if (hub >= 0) picks.push(hub);
  // then spread by degree, at least 25m from every existing pick
  const byDeg = [...deg.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (const [i] of byDeg) {
    if (picks.length >= CACHE_COUNT) break;
    if (picks.includes(i)) continue;
    const t = trees[i];
    if (picks.every((p) => Math.hypot(trees[p].x - t.x, trees[p].z - t.z) >= 25)) picks.push(i);
  }
  return { picks, adj };
}

// ------------------------------------------------------------- the perch
// West edge of the Common, nearest big tree to Charles St on the Frog
// Pond sightline: a platform disc off its canopy, a support limb, and
// the stream cam itself - small box, lens, red eye - pointed east
// across the Common, the way the real one watches.
function buildPerch(scene, trees) {
  const cand = trees
    .filter((t) => !t.hollow && !t.snag && t.x > -45 && t.x < -15 && t.canopyR >= 3.3)
    .sort((a, b) => Math.hypot(a.x + 38, a.z + 2) - Math.hypot(b.x + 38, b.z + 2));
  if (!cand.length) return null;
  const t = cand[0];
  const py = platY(t);
  const px = t.x - (platR(t) + 0.9), pz = t.z;
  S.platforms.push({ x: px, z: pz, r: 1.15, y: py });
  // limb out to the perch + a diagonal brace back down to the trunk
  limb(scene, new THREE.Vector3(t.x - 0.3, py - 0.2, t.z), new THREE.Vector3(px - 0.5, py - 0.2, pz));
  limb(scene, new THREE.Vector3(px - 0.3, py - 0.24, pz), new THREE.Vector3(t.x - 1.1, py - 2.1, t.z));
  // the cam: pole, body, lens facing east, tally light
  const cam = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 6),
    new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.6, metalness: 0.5 }));
  pole.position.y = 0.27; cam.add(pole);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.15),
    new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.5, metalness: 0.3 }));
  body.position.y = 0.62; cam.add(body);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.09, 10),
    new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.25, metalness: 0.4 }));
  lens.rotation.z = Math.PI / 2;
  lens.position.set(0.17, 0.62, 0); cam.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.038, 10),
    new THREE.MeshBasicMaterial({ color: 0x39506b }));
  glass.rotation.y = Math.PI / 2;
  glass.position.set(0.216, 0.62, 0); cam.add(glass);
  const tally = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  tally.position.set(0.05, 0.71, 0.06); cam.add(tally);
  cam.position.set(px - 0.72, py, pz);
  cam.traverse((o) => { o.castShadow = true; });
  scene.add(cam);

  perchState = { x: px, z: pz, y: py, tree: t, cooldown: 0 };
  S.interactables.push({
    x: px, z: pz, y: py, r: 1.6,
    label: () => {
      if (!perchState || perchState.cooldown > 0) return null;
      const P = S.player.pos;
      if (!P || P.climbing || Math.abs(P.y - py) > 1.0) return null; // must be up on the perch
      return 'E - sit in frame';
    },
    action: () => {
      if (!perchState || perchState.cooldown > 0) return;
      perchState.cooldown = 60;
      sfx.squeak();
      toast('somewhere out there, chat just saw a squirrel. you\'re welcome, chat.', 3.6);
    },
    tick: (dt) => { if (perchState && perchState.cooldown > 0) perchState.cooldown -= dt; },
  });
  return perchState;
}

// ----------------------------------------------------------------- build
export function buildCanopy(scene, trees) {
  if (built) return;
  built = true;
  // the elms' own bark once their models are in, the drawn one otherwise
  barkMat = new THREE.MeshStandardMaterial({ map: S.elmBark?.map || barkTex(), color: S.elmBark?.color || 0xffffff, roughness: 1 });
  routeMat = barkMat.clone();
  routeMat.emissive.setHex(0xb3c2dc);
  routeMat.emissiveMap = barkMat.map;
  routeMat.emissiveIntensity = 0;
  snagMat = new THREE.MeshStandardMaterial({ map: barkTex(), color: 0x9d968c, roughness: 1 });

  const crossing = buildSnag(scene, trees);
  const edges = computeNetwork(trees);
  const batches = new Map();
  const summaries = [];
  let totalLen = 0;
  for (const e of edges) {
    totalLen += buildBridge(batches, trees[e.i], trees[e.j]);
    summaries.push({ a: [trees[e.i].x, trees[e.i].z], b: [trees[e.j].x, trees[e.j].z], d: +e.d.toFixed(1), gap: +e.gap.toFixed(1) });
  }
  if (crossing) {
    const si = trees.indexOf(crossing.rec);
    const ai = trees.indexOf(crossing.A), bi = trees.indexOf(crossing.B);
    for (const [i, j] of [[ai, si], [si, bi]]) {
      const a = trees[i], b = trees[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      totalLen += buildBridge(batches, a, b);
      summaries.push({ a: [a.x, a.z], b: [b.x, b.z], d: +d.toFixed(1), gap: 0, via: 'snag' });
      // crossing legs join the adjacency the cache picker sees
      edges.push({ i, j, d, gap: 0, dy: Math.abs(platY(a) - platY(b)) });
    }
  }
  addBranchMeshes(scene, batches);

  const { picks, adj } = pickCacheTrees(trees, edges);
  for (const i of picks) {
    buildCache(scene, trees[i], (adj.get(i) || []).map((j) => trees[j]));
  }
  const perch = buildPerch(scene, trees);

  // ledger for debugging / verification
  S.canopy = {
    bridges: summaries,
    bridgeCount: summaries.length,
    totalLength: +totalLen.toFixed(1),
    caches: caches.map((c) => ({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(2), stock: c.stock.map((s) => s.type) })),
    perch: perch ? { x: +perch.x.toFixed(1), z: +perch.z.toFixed(1), y: +perch.y.toFixed(2), tree: [perch.tree.x, perch.tree.z] } : null,
    snag: crossing ? { x: +crossing.rec.x.toFixed(1), z: +crossing.rec.z.toFixed(1), crossGap: +crossing.gap.toFixed(1) } : null,
  };
  console.info('[canopy] ' + summaries.length + ' bridges, ' + totalLen.toFixed(0) + 'm of route, ' +
    caches.length + ' cache hollows' + (perch ? ', perch at ' + perch.x.toFixed(0) + ',' + perch.z.toFixed(0) : ''));
}

// ---------------------------------------------------------------- update
// Cache upkeep: re-pin stocked food to its branch (updateFood snaps
// non-steal food to the ground each frame; this runs after it), notice
// pickups, and restock raided hollows on a slow timer.
export function updateCanopy(dt) {
  if (!built) return;
  const hour = S.timeHours;
  routeMat.emissiveIntensity = S.lowQ ? .8 * (
    THREE.MathUtils.smoothstep(hour, 18, 21) + 1 - THREE.MathUtils.smoothstep(hour, 5, 8)) : 0;
  const now = performance.now() / 1000;
  const P = S.player.pos;
  for (const slot of caches) {
    let missing = 0;
    for (const s of slot.stock) {
      if (s.item && S.foods.includes(s.item)) {
        s.item.mesh.position.y = slot.y + Math.sin(now * 2 + s.item.x) * 0.008;
      } else if (s.item) {
        s.item = null; // collected (pickup removes it from S.foods)
        missing++;
      } else missing++;
    }
    if (missing > 0 && slot.timer <= 0) {
      slot.timer = CACHE_RESPAWN;
      if (P && Math.hypot(P.x - slot.x, P.z - slot.z) < 7 && Math.abs(P.y - slot.y) < 2.5) {
        toast('cache hollow cleaned out. somewhere, a very organised squirrel is furious.', 2.8);
        sfx.chomp();
      }
    }
    if (slot.timer > 0) {
      slot.timer -= dt;
      if (slot.timer <= 0) {
        for (const s of slot.stock) {
          if (!s.item) {
            const i = slot.stock.indexOf(s);
            s.item = spawnFood(s.type, slot.x + (i ? 0.38 : -0.1), slot.z + (i ? 0.3 : 0.12), { y: slot.y - 0.05 });
          }
        }
      }
    }
  }
}

// SCURRY - trees. Big elms everywhere: climbable trunks, walkable canopy discs,
// and one great tree near the Frog Pond that hides the Hollow's front door.

import { ARLINGTON_ENTRY, PARK_ST_HEADHOUSE, STATE_HOUSE } from './boston-landmark-layout.js';
import { takesSnow } from './winter.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { S, MAP } from '../state.js';
import { groundHeight, visibleGroundHeight, seedDistToPaths, inWater, isSeedGrass, isPlantable } from './world.js';
import { barkTex, leafTex, grassBladeTex } from './textures.js';
import { stageParkModel, scheduleParkWork, trackParkWork, fitModel, shadowify } from '../systems/models.js';
import { buildCanopy } from '../systems/canopy.js';
import { GARDEN_ISLAND,isGardenIsland } from './garden-lagoon-layout.js';

// small deterministic rng so the park is the same park every load
let seed = 1337;
// Built ground: a scattered tree landing here would grow through the landmark.
const LANDMARK_GROUND = [
  [STATE_HOUSE.x, STATE_HOUSE.z, STATE_HOUSE.halfWidth + 2, STATE_HOUSE.halfDepth + 5],
  [-186, -73, 5.5, 5.5],                             // Ether Monument
  [ARLINGTON_ENTRY.x + 3, ARLINGTON_ENTRY.z, 6, 4],  // Arlington station
  [PARK_ST_HEADHOUSE.x + 2, PARK_ST_HEADHOUSE.z, 8, 5],
];
function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

const bark = barkTex();
const trunkMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 1 });
const trunkMat2 = new THREE.MeshStandardMaterial({ map: bark, color: 0xcfc0ae, roughness: 1 });
const leaf = leafTex();
const leafMats = [0x517d33, 0x5f8a38, 0x6f9a42, 0x7fa34a].map(c =>
  new THREE.MeshStandardMaterial({ map: leaf, color: c, roughness: 1 }));
// darker interior greens: blobs seated low/inside a canopy wear these,
// so a crown reads as a lit shell over a shadowed core instead of one
// flat ball of the same green
const leafDarkMats = [0x38591f, 0x406325].map(c =>
  new THREE.MeshStandardMaterial({ map: leaf, color: c, roughness: 1 }));
for (const material of [...leafMats, ...leafDarkMats]) clearNearLeaves(material);

// Canopy geometry variants (v0.6.9): a plain sphere reads as a lollipop
// at human height. These four share the sphere's topology but displace
// every vertex radially by a position-only sine field - position-only
// means the UV seam vertices move together, so no cracks - which breaks
// the silhouette into lobes. Each blob picks a variant AND a random
// rotation, so no two crowns share a profile.
function makeCanopyGeo(variant) {
  const geo = new THREE.SphereGeometry(1, 12, 9);
  const pos = geo.attributes.position;
  const s = variant * 7.31 + 1.7;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 3.4 + s) * 0.45
      + Math.sin(y * 5.1 + s * 1.7) * 0.30
      + Math.sin(z * 4.3 + s * 2.3) * 0.40
      + Math.sin((x + z) * 7.7 + s * 0.6) * 0.18;
    const d = 1 + n * 0.15;
    pos.setXYZ(i, x * d, y * d * 0.92, z * d);
  }
  geo.computeVertexNormals();
  return geo;
}
const canopyGeos = [0, 1, 2, 3].map(makeCanopyGeo);
// Visual picks (variant, rotation) run on their OWN rng stream: the
// shared rnd() stream also deals out tree positions, heights and
// canopy radii, and the canopy-bridge network is computed from those
// numbers - a visual choice must never move a tree.
let vseed = 424243;
function vrnd() { vseed = (vseed * 16807) % 2147483647; return (vseed - 1) / 2147483646; }
function canopyBlob(mat) {
  const m = new THREE.Mesh(canopyGeos[(vrnd() * canopyGeos.length) | 0], mat);
  m.rotation.set((vrnd() - 0.5) * 0.4, vrnd() * Math.PI * 2, (vrnd() - 0.5) * 0.4);
  return m;
}

function crownBounds(leaves, origin) {
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  const center = origin.getWorldPosition(new THREE.Vector3());
  for (const leaf of leaves) {
    leaf.updateWorldMatrix(true, false);
    const vertices = leaf.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(leaf.matrixWorld);
      bounds.expandByPoint(point.sub(center));
    }
  }
  return bounds;
}

export function crownSupport(x, gy, z, { min, max }) {
  return { x, z, r: Math.min(-min.x, max.x, -min.z, max.z) * .92,
    y: gy + (min.y + max.y) / 2 };
}

function fitCrown(rec, leaves, group) {
  const bounds = crownBounds(leaves, group);
  const disc = crownSupport(rec.x, rec.gy, rec.z, bounds);
  if (!(disc.r > 0) || !Number.isFinite(disc.y)) return false;
  const index = S.platforms.indexOf(rec.crown);
  if (index < 0) S.platforms.push(disc);
  else {
    S.platforms[index] = disc;
    S.onSurfaceReplaced?.(rec.crown, disc);
  }
  rec.crown = disc;
  rec.canopyY = disc.y + .55;
  rec.canopyR = disc.r / .92;
  rec.trunkSolid.maxY = Math.min(rec.trunkTop, disc.y);
  return true;
}

const up = new THREE.Vector3(0, 1, 0);
// Buttress roots: one skin that swells out of the trunk and runs down five
// ridges to wherever the lawn really is.
function rootFlare(rec, radius, baseAngle) {
  const seg = 30, rows = [[0, 1], [.1, .62], [.26, .32], [.5, .13], [.82, .03], [1.25, -.03]];
  const pos = [], uv = [], idx = [];
  rows.forEach(([rise, spread], r) => {
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, ridge = Math.pow(.5 + .5 * Math.cos((a - baseAngle) * 5 + .7 * Math.sin(a * 2)), 1.6);
      const reach = radius * (1.02 + spread * (.32 + (1.35 + .3 * Math.sin(a * 3 + baseAngle)) * ridge));
      const x = Math.cos(a) * reach, z = Math.sin(a) * reach;
      const lawn = visibleGroundHeight(rec.x + x, rec.z + z) - rec.gy;
      const y = r ? lawn * (1 - rise / 1.25) + radius * 1.7 * rise * (1 - .25 * spread) : lawn - .05;
      pos.push(x, y, z); uv.push(i / seg * 2, y / (radius * 6));
      if (r && i < seg) {
        const p = (r - 1) * (seg + 1) + i, q = p + seg + 1;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Every limb and root wears the bark of the tree model it grows from.
function wearModelBark(source) {
  if (S.elmBark || !source.map) return;
  S.elmBark = source;
  for (const m of [trunkMat, trunkMat2]) {
    m.map = source.map; m.color.copy(source.color); m.normalMap = source.normalMap; m.needsUpdate = true;
  }
}

function trunkDetails(scene, rec, radius, baseAngle, hollow = false) {
  const limbs = [];
  function taper(from, to, bottom, top) {
    const axis = to.clone().sub(from);
    const geo = new THREE.CylinderGeometry(top, bottom, axis.length(), 6);
    const matrix = new THREE.Matrix4().compose(from.clone().lerp(to, .5),
      new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()), new THREE.Vector3(1, 1, 1));
    limbs.push(geo.applyMatrix4(matrix));
  }
  limbs.push(rootFlare(rec, radius, baseAngle));
  const h = rec.crown.y - rec.gy;
  for (let i = 0; i < 2; i++) {
    const angle = baseAngle + i * 2.45;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const reach = rec.crown.r * (.55 + i * .1);
    const split = new THREE.Vector3(dx * reach * .55, h * (.73 + i * .07), dz * reach * .55);
    taper(new THREE.Vector3(0, h * (.53 + i * .09), 0), split, radius * .65, radius * .39);
    taper(split, new THREE.Vector3(dx * reach, h, dz * reach), radius * .43, radius * .09);
    taper(split, new THREE.Vector3(dx * reach * .74 - dz * reach * .26, h * .92,
      dz * reach * .74 + dx * reach * .26), radius * .27, radius * .06);
  }
  const mesh = new THREE.Mesh(mergeGeometries(limbs), hollow ? trunkMat2 : trunkMat);
  mesh.position.set(rec.x, rec.gy, rec.z);
  mesh.castShadow = true;
  scene.add(mesh);
  for (const geo of limbs) geo.dispose();
}

function registerCrown(rec, leaves, group) {
  rec.trunkSolid = { x: rec.x, z: rec.z, r: rec.trunkRadius, minY: rec.gy - .2, maxY: rec.trunkTop };
  S.trees.push(rec);
  S.solids.push(rec.trunkSolid);
  fitCrown(rec, leaves, group);
}

export function buildTrees(scene) {
  const spots = [];
  // hand-placed clusters guarantee canopy highways in key areas
  const clusters = [
    [30, -60], [38, -52], [24, -48],           // NW Common grove
    [88, -28], [97, -22], [84, -16], [104, -30], // around the Hollow tree
    [20, 60], [30, 68], [12, 70],              // SW Common lawn
    [170, -60], [178, -50], [164, -46],        // NE Common
    [176, 70], [166, 62],                      // SE Common
    [-176, -64], [-166, -56], [-184, -48],     // Garden NW
    [-90, 62], [-98, 70], [-82, 54],           // Garden S
    [-176, 58], [-186, 66],
  ];
  for (const [x, z] of clusters) spots.push([x + (rnd() - 0.5) * 4, z + (rnd() - 0.5) * 4, 0]);
  // scattered fill
  let tries = 0;
  while (spots.length < 120 && tries < 900) {
    tries++;
    const inGarden = rnd() < 0.36;
    const x = inGarden ? -200 + rnd() * 138 : -32 + rnd() * 232;
    const z = -96 + rnd() * 192;
    if (inWater(x, z) || seedDistToPaths(x, z) < 3.4) continue;
    if (Math.hypot(x - 95, z - 12) < 26 || Math.hypot(x - 140, z - z * 0 - 42) < 16) continue; // pond + bandstand plaza
    if (Math.hypot(x - 60, z + 45) < 15) continue;   // monument plaza
    if (Math.hypot(x + 25, z + 58) < 12) continue;  // fountain
    if (Math.hypot(x - 80, z + 8) < 7) continue;    // hollow tree space
    if (spots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 6.5)) continue;
    spots.push([x, z, 0]);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.55, 1, 7);
  const branchGeo = new THREE.CylinderGeometry(0.09, 0.16, 1, 5);

  for (const [x, z] of spots) {
    const gy = groundHeight(x, z);
    const h = 6.5 + rnd() * 3.5;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, rnd() < 0.5 ? trunkMat : trunkMat2);
    trunk.scale.set(1, h, 1);
    trunk.position.y = h / 2;
    trunk.castShadow = true;
    tree.add(trunk);
    // a few branches
    const nb = 3 + (rnd() * 3 | 0);
    for (let i = 0; i < nb; i++) {
      const b = new THREE.Mesh(branchGeo, trunkMat);
      const bl = 2 + rnd() * 2.4;
      b.scale.set(1, bl, 1);
      b.position.y = h * (0.62 + rnd() * 0.3);
      b.rotation.z = 0.7 + rnd() * 0.5;
      b.rotation.y = rnd() * Math.PI * 2;
      b.translateY(bl / 2);
      tree.add(b);
    }
    // Canopy: 4-6 displaced lobes. Low/interior lobes wear the dark greens, the
    // high shell wears the lit ones - depth without extra meshes.
    const canopyR = 2.6 + rnd() * 1.3;
    const canopyY = gy + h + 0.6;
    const blobs = 4 + (rnd() * 3 | 0);
    const leaves = [];
    for (let i = 0; i < blobs; i++) {
      const yOff = (rnd() - 0.5) * 1.2;
      const mat = yOff < -0.15
        ? leafDarkMats[(rnd() * leafDarkMats.length) | 0]
        : leafMats[(rnd() * leafMats.length) | 0];
      const leafMesh = canopyBlob(mat);
      const r = canopyR * (0.62 + rnd() * 0.45);
      leafMesh.scale.set(r, r * 0.55, r);
      leafMesh.position.set((rnd() - 0.5) * 2.6, h + 0.6 + yOff, (rnd() - 0.5) * 2.6);
      leafMesh.castShadow = true;
      tree.add(leafMesh);
      leaves.push(leafMesh);
    }
    // one high crown lobe for a fuller silhouette
    const crown = canopyBlob(leafMats[(rnd() * leafMats.length) | 0]);
    const cr = canopyR * 0.66;
    crown.scale.set(cr, cr * 0.6, cr);
    crown.position.set(0, h + 1.7, 0);
    crown.castShadow = true;
    tree.add(crown);
    leaves.push(crown);
    if (LANDMARK_GROUND.some(([lx, lz, hw, hd]) => Math.abs(x - lx) < hw && Math.abs(z - lz) < hd)) continue;
    tree.position.set(x, gy, z);
    scene.add(tree);
    const rec = { x, z, r: 0.55, trunkRadius: 0.62, gy, trunkTop: gy + h, canopyY, canopyR };
    elmVisuals.push({ group: tree, rec, targetH: elmTargetH(rec) });
    registerCrown(rec, leaves, tree);
  }

  buildUnderstory(scene);
  buildHollowTree(scene);
  buildMallWaypoint(scene);
  const routeTrees = S.trees.slice();
  buildGardenIslandTree(scene);
  return trackParkWork(swapHeroTrees(scene, routeTrees));
}

// A rocky, vegetated landmass that a swimming squirrel can explore. Its
// trunk and boulders register real Y-bounded collision solids, and its
// leaf crown registers an actual walkable platform; not decoration.
// The standalone island canopy has no invented aerial bridge to shore.
function buildGardenIslandTree(scene){
 const x=GARDEN_ISLAND.x,z=GARDEN_ISLAND.z,gy=groundHeight(x,z);
 if(!isGardenIsland(x,z)||inWater(x,z)||gy<.17)
  throw Error('Garden island tree is not planted on exposed solid soil');
 const h=4.5,canopyR=2.45,canopyY=gy+h+.65;
 const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.29,.44,h,8),trunkMat);
 trunk.position.set(x,gy+h/2,z);trunk.castShadow=true;scene.add(trunk);
 for(const [dx,dz,scale,mat] of [
  [-.7,.2,1,leafDarkMats[0]],[.65,.4,.88,leafMats[1]],
  [.1,-.7,1.05,leafMats[2]],[-.1,.1,.78,leafMats[3]]
 ]){
  const c=new THREE.Mesh(canopyGeos[1],mat);
  c.scale.set(canopyR*scale,canopyR*.52*scale,canopyR*scale);
  c.position.set(x+dx,canopyY,z+dz);c.castShadow=true;
  scene.add(c);
 }
 const trunkRadius=.48;
 S.trees.push({x,z,r:.44,trunkRadius,gy,trunkTop:gy+h,canopyY,canopyR});
 S.solids.push({x,z,r:trunkRadius,minY:gy-.12,maxY:gy+h});
 S.platforms.push({x,z,r:canopyR*.92,y:canopyY-.55});
 const rockMat=new THREE.MeshStandardMaterial({color:0x87847b,roughness:.98});
 for(const [rx,rz,sx,sz] of [
  [-137,-31.5,.51,.33],[-131,-33,.45,.31],[-134,-27.8,.48,.28]
 ]){
  if(!isGardenIsland(rx,rz)||inWater(rx,rz))
   throw Error('Garden island boulder spawned in the lagoon');
  const base=groundHeight(rx,rz),stone=new THREE.Mesh(
   new THREE.DodecahedronGeometry(1,0),rockMat);
  stone.scale.set(sx,sz,sx*.83);stone.position.set(rx,base+sz*.67,rz);
  stone.rotation.y=(rx+rz)*.18;stone.castShadow=true;scene.add(stone);
  S.solids.push({x:rx,z:rz,r:sx*.88,minY:base-.02,maxY:base+sz*1.35});
 }
}

// The western Mall waypoint elm (v0.6.2): the two elms flanking the west
// end of the Mall stand 27.9 m apart - far beyond bridge reach - which
// left the whole western Mall row off the canopy network. One planted
// elm at their midpoint, broad-crowned like the old Mall elms, brings
// both legs inside admission (d ~13.9 m, crown gap < 7 m, dy < 0.7 m).
// Fixed constants, no rnd(): the seeded scatter's park must not move.
// Appended after the scatter + hero swap, before buildCanopy, exactly
// like the Hollow tree - registries only ever grow at the tail.
function buildMallWaypoint(scene) {
  const x = -20.8, z = -12.8, gy = groundHeight(x, z);
  const canopyR = 4.5, canopyY = 9.6;
  const h = canopyY - gy - 0.6;
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.58, 1, 7), trunkMat);
  trunk.scale.set(1, h, 1);
  trunk.position.y = h / 2;
  trunk.castShadow = true;
  tree.add(trunk);
  const branchGeo = new THREE.CylinderGeometry(0.09, 0.16, 1, 5);
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(branchGeo, trunkMat);
    const bl = 2.6 + (i % 2) * 0.7;
    b.scale.set(1, bl, 1);
    b.position.y = h * (0.66 + (i % 3) * 0.1);
    b.rotation.z = 0.85;
    b.rotation.y = i * 1.7 + 0.4;
    b.translateY(bl / 2);
    tree.add(b);
  }
  const blobs = [[0, 0, 1], [1.9, 0.7, 0.72], [-1.8, 0.5, 0.78], [0.6, -1.7, 0.7], [-0.9, 1.6, 0.66]];
  const leaves = blobs.map(([bx, bz, bs], i) => {
    const leafMesh = new THREE.Mesh(canopyGeos[i % canopyGeos.length], leafMats[i % leafMats.length]);
    leafMesh.rotation.y = i * 1.13;
    const r = canopyR * bs;
    leafMesh.scale.set(r, r * 0.55, r);
    leafMesh.position.set(bx, h + 0.6 + (i % 2) * 0.5, bz);
    leafMesh.castShadow = true;
    tree.add(leafMesh);
    return leafMesh;
  });
  const crown = new THREE.Mesh(canopyGeos[2], leafMats[2]);
  const cr = canopyR * 0.66;
  crown.scale.set(cr, cr * 0.6, cr);
  crown.position.set(0, h + 1.7, 0);
  crown.castShadow = true;
  tree.add(crown);
  tree.position.set(x, gy, z);
  scene.add(tree);
  const rec = { x, z, r: 0.55, trunkRadius: 0.62, gy, trunkTop: gy + h, canopyY, canopyR };
  registerCrown(rec, [...leaves, crown], tree);
  trunkDetails(scene, rec, rec.r, heroYaw(x, z));
}

// Bushes + grass tufts: the squirrel-height detail layer. At 25cm eye height
// a lawn of flat paint reads empty; instanced tufts make it a grass forest.
function buildUnderstory(scene) {
  // bushes: dark flattened blobs tucked along fences, beds and tree lines
  const bushGeo = new THREE.SphereGeometry(1, 8, 6);
  const bushMat = new THREE.MeshStandardMaterial({ map: leafTex(), color: 0x39511f, roughness: 1 });
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 110);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3();
  let bi = 0, guard = 0, grown = 0;
  while (grown < 110 && guard++ < 3000) {
    const x = -200 + rnd() * 405, z = -100 + rnd() * 200;
    if (!isSeedGrass(x, z) || seedDistToPaths(x, z) < 2.8) continue;
    if (Math.hypot(x - 95, z - 12) < 24) continue;
    const s = 0.55 + rnd() * 0.95;
    Q.setFromAxisAngle(V.set(0, 1, 0), rnd() * Math.PI * 2);
    M.compose(new THREE.Vector3(x, groundHeight(x, z) + s * 0.32, z), Q, SC.set(s, s * 0.62, s));
    grown++;
    if (isPlantable(x, z, 2.8)) bushes.setMatrixAt(bi++, M);
  }
  bushes.count = bi;
  bushes.castShadow = true;
  scene.add(bushes);

  // grass tufts: crossed alpha planes, thousands of instances
  const bladeTex = grassBladeTex();
  const tuftGeo = new THREE.PlaneGeometry(0.55, 0.42);
  tuftGeo.translate(0, 0.21, 0);
  const tuftGeo2 = tuftGeo.clone(); tuftGeo2.rotateY(Math.PI / 2);
  const tuftMat = new THREE.MeshStandardMaterial({
    map: bladeTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1,
    // golden-hour floor (v0.6.1): the same blade texture doubles as the
    // emissive map, and daycycle keys the emissive colour to the horizon
    // - without it the cards' unlit faces crush to black silhouettes
    // against the sunlit lawn at low sun. See daycycle.js (S.tuftMat).
    emissiveMap: bladeTex, emissive: 0x000000,
  });
  tuftMat.onBeforeCompile = shader => takesSnow(shader, tuftMat, 1, .55);
  S.tuftMat = tuftMat;
  const COUNT = 6800; // 5200 -> 6800 (v0.6.27): tufts are the last rnd()
  // consumers in this module, so the extra 1600 append after the old
  // field - every existing tuft keeps its spot, the lawn just thickens.
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, COUNT);
  const tufts2 = new THREE.InstancedMesh(tuftGeo2, tuftMat, COUNT);
  const col = new THREE.Color();
  let ti = 0; guard = grown = 0;
  while (grown < COUNT && guard++ < COUNT * 30) {
    const x = -205 + rnd() * 415, z = -102 + rnd() * 204;
    if (!isSeedGrass(x, z)) continue;
    const s = 0.55 + rnd() * 0.85;
    const y = groundHeight(x, z);
    Q.setFromAxisAngle(V.set(0, 1, 0), rnd() * Math.PI);
    M.compose(new THREE.Vector3(x, y, z), Q, SC.set(s, s * (0.8 + rnd() * 0.5), s));
    col.setHSL(0.26 + rnd() * 0.05, 0.5, 0.37 + rnd() * 0.2);
    grown++;
    if (!isPlantable(x, z)) continue;
    tufts.setMatrixAt(ti, M);
    tufts2.setMatrixAt(ti, M);
    tufts.setColorAt(ti, col); tufts2.setColorAt(ti, col);
    ti++;
  }
  tufts.count = tufts2.count = ti;
  scene.add(tufts); scene.add(tufts2);
  // registered so the mobile perf ladder / shot-mode lowq can thin them out
  S.grassTufts = [tufts, tufts2];
  S.grassTuftCount = ti;
}

// The great tree by the Frog Pond: thicker trunk, a knot-hole at squirrel height.
function buildHollowTree(scene) {
  const x = 80, z = -8, gy = groundHeight(x, z);
  const tree = new THREE.Group();
  const h = 9;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.25, h, 10), trunkMat2);
  trunk.position.y = h / 2; trunk.castShadow = true;
  tree.add(trunk);
  const leaves = [];
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(canopyGeos[i % canopyGeos.length], leafMats[i % leafMats.length]);
    leaf.rotation.y = i * 0.9;
    const r = 3.4 + (i % 3);
    leaf.scale.set(r, r * 0.55, r);
    leaf.position.set((i - 2) * 1.6, h + 0.8 + (i % 2) * 0.9, ((i * 7) % 3 - 1) * 1.8);
    leaf.castShadow = true;
    tree.add(leaf);
    leaves.push(leaf);
  }
  // knot-hole: dark ellipse on the south face, squirrel height
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 20),
    new THREE.MeshBasicMaterial({ color: 0x120a05 })
  );
  hole.scale.y = 1.35;
  hole.position.set(0, 0.42, 1.13);
  tree.add(hole);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 18), trunkMat);
  rim.position.copy(hole.position); rim.scale.y = 1.35;
  tree.add(rim);
  tree.position.set(x, gy, z);
  scene.add(tree);

  const t = { x, z, r: 1.15, trunkRadius: 1.3, gy, trunkTop: gy + h, canopyY: gy + h + 0.8, canopyR: 4.6, hollow: true };
  const targetH = elmTargetH(t);
  registerCrown(t, leaves, tree);
  S.hollowTreePos = new THREE.Vector3(x, gy, z);
  S.hollowEntrance = new THREE.Vector3(x, gy + 0.3, z + 1.6);
  hollowVisual = { trunk, leaves, hole, rim, rec: t, targetH };
}

// ---------------------------------------------------------------------------
// HERO TREES - Quaternius "Trees" set (CC0 1.0), split from the 5-tree blob
// in the asset library into Tree1..Tree5.gltf (see assets-library ledger).
//
// The procedural elms stand until the corresponding hero and its crown
// support are ready. A failed load keeps both procedural geometry and support.
// ---------------------------------------------------------------------------

// Measured from the split GLBs (world units of each file): full height,
// bbox centre, trunk axis near the base, trunk radius near the base.
// fitModel centres the canopy bbox; the axis offsets below shift the clone
// back so the TRUNK (what the squirrel climbs) sits on the registered x/z.
const HERO_TREES = {
  'Tree1.gltf': { h: 6.867, cx: -0.105, cz: -0.126, ax: -0.01, az: 0.03, trunkR: 0.17 },
  'Tree2.gltf': { h: 6.555, cx: -0.095, cz: 0.051, ax: 0.01, az: -0.03, trunkR: 0.17 },
  'Tree3.gltf': { h: 5.281, cx: 0.631, cz: 0.060, ax: 0.01, az: -0.03, trunkR: 0.17 },
  'Tree4.gltf': { h: 5.096, cx: -0.237, cz: -0.098, ax: -0.02, az: 0.00, trunkR: 0.18 },
  'Tree5.gltf': { h: 2.980, cx: -0.005, cz: 0.010, ax: 0.01, az: 0.00, trunkR: 0.12 },
};
const elmVisuals = [];   // {group, rec} for every procedural elm, in build order
let hollowVisual = null; // {trunk, leaves, hole, rim, rec}

// deterministic per-position hash so hero rotations are stable across loads
function heroYaw(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * Math.PI * 2;
}

// A squirrel in a crown has its eyes among the leaf cards, and one card at arm's
// length fills the screen with flat green. Dissolve foliage right at the lens.
function clearNearLeaves(material) {
  if (material.userData.clearNear) return;
  material.userData.clearNear = true;
  material.customProgramCacheKey = () => 'near-leaves';
  material.onBeforeCompile = (shader) => {
    takesSnow(shader, material, 1, .5);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      float leafGrain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      if (length(vViewPosition) < mix(.8, 2.1, leafGrain)) discard;
      #include <map_fragment>`);
  };
}

// Crown shadows stay solid: cheaper than testing every leaf again per light.
const crownShadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });

// Build one fitted hero visual: height matched to the tree's registered
// canopy, trunk axis re-centred on the wrapper origin.
function stageHeroTree(file, targetH, mount, background) {
  const meta = HERO_TREES[file];
  return stageParkModel('assets/models/' + file, (tpl) => {
    const m = tpl.scene.clone(true);
    fitModel(m, tpl, targetH);
    const s = targetH / meta.h;
    m.position.x -= (meta.ax - meta.cx) * s;
    m.position.z -= (meta.az - meta.cz) * s;
    shadowify(m);
    m.traverse(o => {
      if (!o.isMesh) return;
      // the model ships its bark and leaves as polished metal, which mirrors
      // the sky and turns whole crowns mint
      o.material.metalness = 0; o.material.roughness = 1;
      if (o.material.name.endsWith('_Leaves')) {
        o.material.color.setHex(0xb9bf8c);
        // The leaf picture is a hard cutout. Blending it cost a full layer per
        // card, sorted wrongly, and kept snow (opaque surfaces only) off crowns.
        o.material.transparent = false; o.material.depthWrite = true; o.material.alphaTest = .35;
        o.customDepthMaterial = crownShadow;
        clearNearLeaves(o.material);
      } else {
        o.material.color.setHex(0xbccdd0); // elm brown, not terracotta
        wearModelBark(o.material);
      }
    });
    const g = new THREE.Group();
    g.add(m);
    return g;
  }, (group) => mount(group, meta.trunkR * targetH / meta.h), background);
}

// Visual height for an elm: registered canopy top plus a crown allowance,
// so the GLB silhouette roughly matches the procedural tree it replaces.
function elmTargetH(rec) {
  return (rec.canopyY - rec.gy) + rec.canopyR * 0.55;
}

async function swapHeroTrees(scene, routeTrees) {
  const swaps = [];
  // The Hollow tree by the Frog Pond gets the biggest tree (Tree1, 8,520 tris).
  // Its knot-hole + rim are the Hollow's front door, so they stay visible and
  // are re-seated on the GLB trunk's surface; only trunk + leaf blobs hide.
  if (hollowVisual) {
    const hv = hollowVisual;
    swaps.push(stageHeroTree('Tree1.gltf', hv.targetH, (group, trunkR) => {
      if (!placeHeroCrown(hv.rec, group, 0)) throw Error('Hollow crown has no leaf bounds');
      scene.add(group);
      hv.trunk.visible = false;
      for (const leaf of hv.leaves) leaf.visible = false;
      // re-seat the knot-hole on the (slimmer) GLB trunk, shrunk to fit it
      const f = Math.min(1, Math.max(0.45, trunkR / 1.15));
      hv.hole.scale.set(f, 1.35 * f, 1);
      hv.rim.scale.set(f, 1.35 * f, 1);
      hv.hole.position.set(0, 0.42, trunkR + 0.03);
      hv.rim.position.copy(hv.hole.position);
      trunkDetails(scene, hv.rec, trunkR, .4, true);
    }).then((mounted) => {
      if (!mounted) trunkDetails(scene, hv.rec, hv.rec.r, .4, true);
    }));
  }

  // Hero coverage (v0.6.9, widened v0.6.13): a hero clone is 2
  // primitives replacing a ~11-mesh procedural tree, so widening
  // coverage IMPROVES the look and cuts draw calls at once. Picks
  // are deduped through `used` - every elm becomes a hero at most
  // once. Priority order: the Mall, the Garden, the Frog Pond
  // grove, the hand-placed grove clusters, and the spawn lawn
  // (the first trees a new player ever sees).
  const used = new Set();
  const take = (list, cap) => {
    const out = [];
    for (const e of list) {
      if (out.length >= cap) break;
      if (used.has(e.rec)) continue;
      used.add(e.rec);
      out.push(e);
    }
    return out;
  };

  // The Mall: elms flanking the central promenade (z = -18).
  const mallAll = elmVisuals
    .filter(({ rec }) => rec.x >= -30 && rec.x <= 196 && Math.abs(rec.z + 18) <= 13)
    .sort((a, b) => (Math.abs(a.rec.z + 18) - Math.abs(b.rec.z + 18)) || (a.rec.x - b.rec.x));
  const mall = take(mallAll, 22);
  const mallModels = ['Tree2.gltf', 'Tree3.gltf', 'Tree4.gltf'];

  // Public Garden specimens: a spread of Garden elms across the west half.
  const gardenAll = elmVisuals
    .filter(({ rec }) => rec.x < -60)
    .sort((a, b) => a.rec.x - b.rec.x);
  const gardenPick = [];
  if (gardenAll.length) {
    const stride = Math.max(1, Math.floor(gardenAll.length / 16));
    for (let i = 0; i < gardenAll.length; i += stride) gardenPick.push(gardenAll[i]);
  }
  const garden = take(gardenPick, 16);
  const gardenModels = ['Tree3.gltf', 'Tree5.gltf', 'Tree4.gltf', 'Tree2.gltf'];

  // Frog Pond grove: the elms ringing the pond + the Hollow tree's grove.
  const pondAll = elmVisuals
    .filter(({ rec }) => Math.hypot(rec.x - 95, rec.z - 12) < 38 || Math.hypot(rec.x - 80, rec.z + 8) < 18)
    .sort((a, b) => Math.hypot(a.rec.x - 95, a.rec.z - 12) - Math.hypot(b.rec.x - 95, b.rec.z - 12));
  const pond = take(pondAll, 8);

  // The hand-placed grove clusters (NW Common, SW lawn, NE Common).
  const groveAll = elmVisuals
    .filter(({ rec }) => [[30, -60], [20, 60], [170, -60], [176, 70]]
      .some(([cx, cz]) => Math.hypot(rec.x - cx, rec.z - cz) < 16))
    .sort((a, b) => a.rec.x - b.rec.x);
  const groves = take(groveAll, 8);

  // Pathside elms: the trees a walking squirrel actually passes under -
  // placement guarantees they stand >= 3.4 m off a path, the near ones
  // are the most-read canopies in the park at ground level.
  const pathAll = elmVisuals
    .filter(({ rec }) => seedDistToPaths(rec.x, rec.z) < 7.5)
    .sort((a, b) => seedDistToPaths(a.rec.x, a.rec.z) - seedDistToPaths(b.rec.x, b.rec.z));
  const pathside = take(pathAll, 16);

  // Spawn lawn: whatever stands near the player's first view (24, 30).
  const spawnAll = elmVisuals
    .filter(({ rec }) => Math.hypot(rec.x - 24, rec.z - 30) < 32)
    .sort((a, b) => Math.hypot(a.rec.x - 24, a.rec.z - 30) - Math.hypot(b.rec.x - 24, b.rec.z - 30));
  const spawn = take(spawnAll, 6);

  const place = ({ group, rec, targetH }, file) => {
    let use = file;
    // Tree5 is a small squat tree; never blow it up to full elm height.
    if (use === 'Tree5.gltf' && targetH > 9.5) use = 'Tree3.gltf';
    const yaw = heroYaw(rec.x, rec.z);
    swaps.push(stageHeroTree(use, targetH, (hero, trunkR) => {
      if (!placeHeroCrown(rec, hero, yaw)) throw Error('hero crown has no leaf bounds');
      scene.add(hero);
      group.visible = false;
      trunkDetails(scene, rec, trunkR, yaw);
    }, true).then((mounted) => {
      if (!mounted) trunkDetails(scene, rec, rec.r, yaw);
    }));
  };
  const groveModels = ['Tree2.gltf', 'Tree4.gltf', 'Tree3.gltf'];
  mall.forEach((e, i) => place(e, mallModels[i % mallModels.length]));
  garden.forEach((e, i) => place(e, gardenModels[i % gardenModels.length]));
  pond.forEach((e, i) => place(e, groveModels[i % groveModels.length]));
  groves.forEach((e, i) => place(e, groveModels[(i + 1) % groveModels.length]));
  pathside.forEach((e, i) => place(e, mallModels[(i + 1) % mallModels.length]));
  spawn.forEach((e, i) => place(e, groveModels[(i + 2) % groveModels.length]));

  // Everyone else (v0.6.27 - the priority pass): the far scatter fill
  // was the last place procedural lollipops still read at human
  // height, so coverage is now TOTAL - every elm in elmVisuals gets a
  // hero. The priority picks above keep their exact models; the rest
  // rotate by build order (stable across loads), with Tree1 (8.5k
  // tris, the big GLB) kept rare out in the fill. A hero clone is 2
  // primitives replacing a ~11-mesh procedural tree, so this trades
  // draw calls for triangles; the measured spawn-view cost is in the
  // AGENT-GUIDE round notes. The Charles St snag is not in
  // elmVisuals (canopy.js builds it bare, on purpose) and the Mall
  // waypoint keeps its hand-tuned procedural crown - its blobs are
  // placed to the centimetre against the bridge admission numbers.
  const restModels = ['Tree2.gltf', 'Tree3.gltf', 'Tree4.gltf', 'Tree3.gltf',
    'Tree2.gltf', 'Tree4.gltf', 'Tree1.gltf', 'Tree3.gltf'];
  let ri = 0;
  for (const e of elmVisuals) {
    if (used.has(e.rec)) continue;
    used.add(e.rec);
    place(e, restModels[ri++ % restModels.length]);
  }
  // Limbs join the crowns the player actually sees, so they wait for every
  // fitted crown, then take their own turn in the paced queue.
  await Promise.all(swaps);
  await scheduleParkWork(() => buildCanopy(scene, routeTrees));
}

function placeHeroCrown(rec, group, yaw) {
  group.position.set(rec.x, rec.gy, rec.z);
  group.rotation.y = yaw;
  const leaves = [];
  group.traverse(o => { if (o.isMesh && o.material.name.endsWith('_Leaves')) leaves.push(o); });
  return fitCrown(rec, leaves, group);
}

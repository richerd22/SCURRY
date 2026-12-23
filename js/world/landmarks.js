// SCURRY - landmarks: the recognizable bones of the Common + Public Garden.
// All code-built stylized geometry. No loaded models (sourcing pass is v0.5).

import * as THREE from 'three';
import { S, MAP } from '../state.js';
import { groundHeight, terrainDisc, visibleGroundHeight } from './world.js';
import { registerSweepTarget } from './sweep-targets.js';
import { ETHER, etherColliders } from './ether-layout.js';
import { BREWER_FOUNTAIN, PARK_ST_HEADHOUSE, STATE_HOUSE } from './boston-landmark-layout.js';
import { toast } from '../ui/hud.js';
import { registerSeat } from '../systems/seating.js';
import { branchSurfaceHeight } from '../systems/collision.js';
import { SWAN_SEATS } from './swan-passengers.js';
import { GARDEN_ART } from './garden-art-facts.js';
import { DUCKLING_COUNT, DUCKLING_YAW, MOTHER_RADIUS, DUCKLING_RADIUS, ducklingPose } from './ducklings-layout.js';
import { GARDEN_BRIDGE,GARDEN_BRIDGE_PIER,GARDEN_DOCK,gardenBridgeRamp,gardenBridgeHeight } from './garden-lagoon-layout.js';
import { graniteTex, brickCourseTex, stateHouseFacade, glowTex, drumTex, arcadeTex, fluteTex, reliefTex, plankTex } from './textures.js';

const graniteT = graniteTex();
const stone = new THREE.MeshStandardMaterial({ map: graniteT, color: 0xd8d2c4, roughness: 0.9 });
const granite = new THREE.MeshStandardMaterial({ map: graniteT, roughness: 0.95 });
const facade = stateHouseFacade();
const brick = new THREE.MeshStandardMaterial({
  map: facade.map, emissiveMap: facade.emissiveMap, emissive: 0xffbe6e, emissiveIntensity: 0, roughness: 0.9,
});
const white = new THREE.MeshStandardMaterial({ color: 0xe9e6dd, roughness: 0.8 });
const gold = new THREE.MeshStandardMaterial({ color: 0xd8a921, roughness: 0.24, metalness: 0.9, envMapIntensity: 2.2 });
const bronze = new THREE.MeshStandardMaterial({ color: 0x6e5a33, roughness: 0.45, metalness: 0.7 });
const greenMetal = new THREE.MeshStandardMaterial({ color: 0x2e4a38, roughness: 0.5, metalness: 0.4 });
const darkWood = new THREE.MeshStandardMaterial({ color: 0x54402a, roughness: 1 });

function box(w, h, d, mat, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(rt, rb, h, mat, x, y, z, parent, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function solidBox(x, z, hw, hd, maxY = Infinity, minY = -Infinity) {
  S.solidBoxes.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, minY, maxY });
}

export function buildLandmarks(scene) {
  buildStateHouse(scene);
  buildMonument(scene);
  buildBandstand(scene);
  buildBrewerFountain(scene);
  buildParkStStation(scene);
  buildParkStreetChurch(scene);
  buildBridge(scene);
  buildSwanBoats(scene);
  buildDucklings(scene);
  buildWashington(scene);
  buildEtherMonument(scene);
  buildGamewellBoxes(scene);
}

// --- Massachusetts State House, NE hill edge, gold dome ---
const drumMat = new THREE.MeshStandardMaterial({ map: drumTex(), roughness: 0.75 });
const arcadeBrick = new THREE.MeshStandardMaterial({ map: brickCourseTex(), roughness: 0.92 });
const arcadeMat = new THREE.MeshStandardMaterial({ map: arcadeTex(), roughness: 0.9 });
// The Bulfinch front: five brick arches at the top of the steps, a balcony over
// them, and the white colonnade standing on the balcony. The arches are open,
// so a squirrel can walk behind the piers and along the doors.
const ARCH = { bays: 5, pitch: 3, half: 1.02, floor: 2, spring: 4, top: 5.8, z: 8.95, depth: .55, outer: 8.3 };
function buildPortico(g, x, z, gy) {
  const { bays, pitch, half, floor, spring, top, z: az, depth, outer } = ARCH;
  const centres = Array.from({ length: bays }, (_, i) => (i - (bays - 1) / 2) * pitch);
  const wall = new THREE.Shape();
  wall.moveTo(-outer, floor);
  for (const c of centres) {
    wall.lineTo(c - half, floor); wall.lineTo(c - half, spring);
    wall.absarc(c, spring, half, Math.PI, 0, true);
    wall.lineTo(c + half, floor);
  }
  wall.lineTo(outer, floor); wall.lineTo(outer, top); wall.lineTo(-outer, top); wall.closePath();
  const arcade = new THREE.Mesh(new THREE.ExtrudeGeometry(wall, { depth, bevelEnabled: false, curveSegments: 10 }), arcadeBrick);
  arcade.position.z = az; arcade.castShadow = arcade.receiveShadow = true; g.add(arcade);
  // Plain wall behind the arches; extruded so its bricks match in scale.
  const plain = new THREE.Shape();
  plain.moveTo(-outer, floor); plain.lineTo(outer, floor); plain.lineTo(outer, top); plain.lineTo(-outer, top); plain.closePath();
  const inner = new THREE.Mesh(new THREE.ExtrudeGeometry(plain, { depth: .06, bevelEnabled: false }), arcadeBrick);
  inner.position.z = 8; inner.receiveShadow = true; g.add(inner);
  box(15, 2, .06, granite, 0, 1, 9.53, g, false);             // riser under the arcade
  for (const c of centres) {
    const ring = new THREE.Shape();
    ring.absarc(0, 0, half + .24, 0, Math.PI, false); ring.absarc(0, 0, half, Math.PI, 0, true); ring.closePath();
    const trimRing = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: .07, bevelEnabled: false, curveSegments: 10 }), white);
    trimRing.position.set(c, spring, az + depth); g.add(trimRing);
    box(.3, .5, .14, white, c, spring + half + .2, az + depth + .05, g, false);       // keystone
    box(1.7, 2.75, .06, white, c, floor + 1.375, 8.07, g, false);                     // door case
    box(1.34, 2.5, .06, darkWood, c, floor + 1.25, 8.1, g, false);
    box(.04, 2.5, .03, bronze, c, floor + 1.25, 8.14, g, false);                      // where the leaves meet
    for (const side of [-1, 1]) box(.05, .3, .06, bronze, c + side * .12, floor + 1.1, 8.15, g, false);
  }
  box(outer * 2 + .5, .32, 2.1, white, 0, top + .16, 9.05, g); // balcony the columns stand on
  const feet = top + .32, head = 12.8;
  const posts = Array.from({ length: bays + 1 }, (_, i) => (i - bays / 2) * pitch);
  for (const px of posts) {
    box(1.12, .3, 1.12, white, px, feet + .15, 9.3, g);
    cyl(.4, .47, head - feet - .75, white, px, (feet + .3 + head - .45) / 2, 9.3, g, 14);
    box(1.08, .45, 1.08, white, px, head - .225, 9.3, g);
  }
  for (const c of centres) {                                  // balcony rail between the columns
    box(pitch - 1, .1, .14, white, c, feet + .85, 9.3, g, false);
    for (const dx of [-.72, -.24, .24, .72]) box(.1, .8, .1, white, c + dx, feet + .4, 9.3, g, false);
  }
  box(18.4, 1.2, 2.5, white, 0, 13.4, 9.05, g);               // lintel, resting on the capitals
  const edges = [-outer, ...centres.flatMap(c => [c - half, c + half]), outer];
  for (let i = 0; i < edges.length; i += 2)
    solidBox(x + (edges[i] + edges[i + 1]) / 2, z + az + depth / 2, (edges[i + 1] - edges[i]) / 2, depth / 2, gy + top, gy + floor - .1);
  solidBox(x, z + 9.05, outer + .2, 1.05, gy + 14.4, gy + spring + half);
}
function buildStateHouse(scene) {
  const g = new THREE.Group();
  const {x,z,halfWidth,halfDepth}=STATE_HOUSE, gy = groundHeight(x, z);
  box(56, 13, 16, brick, 0, 6.5, 0, g);                       // main block
  const trim = box(halfWidth*2, 2, 19, white, 0, 1, 0, g);    // base trim
  // foundation steps (v0.6.20): the terrace plateau falls away west and
  // the block floated up to 5.4 m over the slope at its SW corner. Each
  // 10 m band whose ground dips below the plateau gets a granite plinth
  // from 0.7 m under its lowest sampled ground up into the base trim.
  // Steps and their colliders stay inside the trim outline (18 deep vs 19).
  for (let bx = -30; bx < 30; bx += 10) {
    let mn = Infinity;
    for (let sx = bx; sx <= bx + 10; sx += 1.25)
      for (let sz = -9.5; sz <= 9.5; sz += 1.25)
        mn = Math.min(mn, groundHeight(x + sx, z + sz));
    if (mn < gy - 0.05) {
      const bot = mn - gy - 0.7, top = 1.0;
      box(10, top - bot, 18, granite, bx + 5, (top + bot) / 2, 0, g);
      solidBox(x + bx + 5, z, 5, 9, gy + top, gy + bot);
    }
  }
  box(56, 1.9, 0.25, arcadeMat, 0, 1.0, 9.56, g, false);      // ground-floor arcade on the plinth face
  // front steps (v0.6.27): a granite stair from the front lawn up to
  // the portico floor (the base-trim top, y=2). Every tread is a real
  // platformBox, so a squirrel can climb them and stand at the arcade
  // face. (The real front's long east/west wings do NOT fit this map -
  // the block's east end already reaches x=214 with the Tremont row
  // standing at 215.8 - so the composition stays centre-only.)
  for (let i = 0; i < 4; i++) {
    const top = 1.6 - i * 0.4, zf = 9.5 + i * 0.9;
    box(15, top, 0.9, granite, 0, top / 2, zf + 0.45, g);
    S.platformBoxes.push({ minX: x - 7.5, maxX: x + 7.5, minZ: z + zf, maxZ: z + zf + 0.9, y: gy + top });
    if (i === 3) for (const side of [-4.2, 4.2]) {
      registerSeat({ x: x + side, z: z + zf + .64, y: gy + top, rotY: 0,
        kind: 'step', venue: 'state-house-steps', width: .6, depth: .52 });
    }
  }
  const cornice = box(58, 1.6, 18, white, 0, 13.6, 0, g);
  for (const px of [-27.6, 27.6]) box(0.9, 11, 0.3, white, px, 7.2, 8.08, g, false); // corner pilasters
  // balustrade along the front cornice
  box(58, 0.38, 0.3, white, 0, 14.62, 8.2, g, false);
  for (let px = -27; px <= 27; px += 3.4) box(0.22, 0.55, 0.22, white, px, 14.35, 8.2, g, false);
  box(18, 5, 12, brick, 0, 15.5, 0, g);                       // drum block
  buildPortico(g, x, z, gy);
  { // triangular pediment over the portico - the Bulfinch signature
    const tri = new THREE.Shape();
    tri.moveTo(-9.8, 0); tri.lineTo(9.8, 0); tri.lineTo(0, 2.7); tri.closePath();
    const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 2.5, bevelEnabled: false }), white);
    ped.position.set(0, 14.05, 8.0);
    ped.castShadow = true; ped.receiveShadow = true;
    g.add(ped);
  }
  cyl(4.6, 5.2, 3.4, drumMat, 0, 19.5, 0, g, 20);             // dome drum, windowed
  cyl(5.35, 5.35, 0.45, white, 0, 21.3, 0, g, 20);            // drum cornice ring
  { // the dome: a lathe bell profile, not a hemisphere
    const prof = [[4.95, 0], [4.9, 0.5], [4.55, 1.6], [3.9, 2.7], [2.9, 3.6], [1.7, 4.25], [0.55, 4.6], [0.02, 4.7]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const dome = new THREE.Mesh(new THREE.LatheGeometry(prof, 22), gold);
    dome.position.set(0, 21.5, 0); dome.castShadow = true;
    g.add(dome);
  }
  // lantern: columned cupola, mini dome, gilded pinecone finial
  cyl(1.05, 1.2, 0.5, white, 0, 26.35, 0, g, 12);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    cyl(0.09, 0.09, 1.3, white, Math.cos(a) * 0.8, 27.25, Math.sin(a) * 0.8, g, 6);
  }
  cyl(1.12, 1.12, 0.3, white, 0, 28.05, 0, g, 12);
  const miniDome = new THREE.Mesh(new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold);
  miniDome.position.set(0, 28.2, 0); miniDome.castShadow = true;
  g.add(miniDome);
  const cone = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 7), gold);
  cone.position.set(0, 29.45, 0); cone.scale.set(1, 1.25, 1); cone.castShadow = true;
  g.add(cone);
  cyl(0.05, 0.05, 0.5, gold, 0, 29.95, 0, g, 6);
  // (windows live in the facade texture now - they glow at dusk via emissiveMap)
  g.position.set(x, gy, z);
  scene.add(g);
  // The front wall is the brick face. The trim in front of it is a walkable
  // ledge at portico level, open at the steps and solid to either side.
  const back = -halfDepth, face = 8.08;
  solidBox(x, z + (back + face) / 2, halfWidth-1, (face - back) / 2, gy + 14.4, gy - 1);
  for (const side of [-1, 1]) solidBox(x + side * 18.25, z + 9, 10.75, .5, gy + 1.95, gy - 1);
  S.platformBoxes.push({ minX: x - halfWidth, maxX: x + halfWidth, minZ: z + 8, maxZ: z + 9.5, y: gy + 2 });
  registerSweepTarget('park','State House arcade','roof',
    [x-6.6,gy+2,z+8.5],[x+6.6,gy+2,z+8.5],[trim]);
  // The main-block roof is walkable; tower geometry has its own collision.
  S.platformBoxes.push({ minX: x - 27.8, maxX: x + 27.8, minZ: z - 7.8, maxZ: z + 7.8, y: gy + 14.4 });
  S.solids.push({ x, z, r: 5.2, minY: gy + 14.4, maxY: gy + 21.55 });
  registerSweepTarget('park','State House cornice','roof',
    [x-26,gy+14.4,z-7],[x+21,gy+14.4,z-7],[cornice]);
  S.stateHouseMat = brick; // daycycle raises the window glow at dusk
}

// --- Soldiers and Sailors Monument on the central hill ---
const columnMat = new THREE.MeshStandardMaterial({ map: fluteTex(), roughness: 0.9 });
const reliefMat = new THREE.MeshStandardMaterial({ map: reliefTex(), roughness: 0.55, metalness: 0.55 });
// one composed corner figure for the monument's bottom tier: a flared
// draped robe, hips, torso, head, and two arms in a classical pose -
// the same composed-shape honesty as the Brewer Fountain figures
function monumentFigure() {
  const f = new THREE.Group();
  cyl(0.14, 0.30, 0.72, bronze, 0, 0.36, 0, f, 9);            // robe
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.19, 9, 7), bronze);
  hips.scale.set(1.05, 0.75, 1); hips.position.y = 0.74; hips.castShadow = true; f.add(hips);
  const torso = cyl(0.115, 0.165, 0.5, bronze, 0, 1.06, 0, f, 8);
  torso.rotation.x = 0.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 9, 7), bronze);
  head.position.set(0, 1.47, 0.01); head.castShadow = true; f.add(head);
  const armA = cyl(0.045, 0.055, 0.52, bronze, 0.24, 1.02, 0.06, f, 6); // bent across the body
  armA.rotation.z = 0.5; armA.rotation.x = -0.5;
  const armB = cyl(0.045, 0.055, 0.5, bronze, -0.23, 0.98, 0, f, 6);    // hanging
  armB.rotation.z = -0.25;
  return f;
}
function buildMonument(scene) {
  const g = new THREE.Group();
  const x = 60, z = -45, gy = groundHeight(x, z);
  box(11, 1.2, 11, granite, 0, 0.6, 0, g);
  box(8, .55, .90, granite, 0, .275, 5.95, g);
  S.platformBoxes.push({ minX: x - 4, maxX: x + 4, minZ: z + 5.5, maxZ: z + 6.4, y: gy + .55 });
  solidBox(x, z + 5.95, 4, .45, gy + .55, gy);
  for (const side of [-2.6, 2.6]) {
    registerSeat({ x: x + side, z: z + 6.13, y: gy + .55, rotY: 0,
      kind: 'step', venue: 'soldiers-and-sailors-steps', width: .6, depth: .52 });
  }
  box(8.5, 1.2, 8.5, stone, 0, 1.8, 0, g);
  box(6, 2.2, 6, granite, 0, 3.5, 0, g);
  // bronze relief panels on the pedestal faces
  for (const [px, pz, ry] of [[0, 3.03, 0], [0, -3.03, 0], [3.03, 0, 1], [-3.03, 0, 1]]) {
    box(ry ? 0.1 : 3.4, 1.5, ry ? 3.4 : 0.1, reliefMat, px, 3.5, pz, g, false);
  }
  // four corner figures on the bottom tier (War, Peace, and friends).
  // v0.6.27: composed figures - draped robe, torso, arms - replacing
  // the old cylinder-and-ball placeholders. Each faces its corner.
  for (const [fx, fz] of [[-4.9, -4.9], [4.9, -4.9], [-4.9, 4.9], [4.9, 4.9]]) {
    box(0.55, 0.5, 0.55, granite, fx, 1.45, fz, g);
    const fig = monumentFigure();
    fig.position.set(fx, 1.7, fz);
    fig.rotation.y = Math.atan2(fx, fz);
    g.add(fig);
    S.solids.push({ x: x + fx, z: z + fz, r: 0.45, minY: gy + 1.2, maxY: gy + 4 });
  }
  // the column: lathe-turned with entasis + fluting, capital on top
  cyl(1.7, 1.85, 0.5, stone, 0, 4.85, 0, g, 14);
  {
    const prof = [[1.52, 0], [1.47, 2], [1.38, 6], [1.30, 10], [1.22, 14], [1.16, 16.6]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const col = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), columnMat);
    col.position.set(0, 4.6, 0); col.castShadow = true; col.receiveShadow = true;
    g.add(col);
  }
  cyl(1.5, 1.18, 0.75, stone, 0, 21.55, 0, g, 14);
  box(3.1, 0.5, 3.1, stone, 0, 22.2, 0, g);
  // allegorical figure on top, flag staff in hand
  cyl(0.32, 0.42, 1.9, bronze, 0, 23.4, 0, g, 8);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), bronze);
  head.position.set(0, 24.6, 0); head.castShadow = true; g.add(head);
  // arms (v0.6.27): the right reaches up to the staff, the left hangs
  // with a drape over the shoulder - silhouette only at this height,
  // but the old figure was armless and read as a chess pawn
  const armR = cyl(0.055, 0.065, 0.85, bronze, 0.33, 23.95, 0.05, g, 6);
  armR.rotation.z = -0.95;
  const armL = cyl(0.055, 0.065, 0.8, bronze, -0.45, 23.85, 0, g, 6);
  armL.rotation.z = 0.18;
  const drape = box(0.3, 0.7, 0.1, bronze, -0.16, 23.85, 0.3, g, false);
  drape.rotation.x = 0.15;
  cyl(0.035, 0.035, 2.4, bronze, 0.62, 24.1, 0, g, 5);
  box(0.07, 1.05, 0.72, bronze, 0.62, 24.75, 0.38, g, false);
  g.position.set(x, gy, z);
  scene.add(g);
  S.solids.push({ x, z, r: 3.1, minY: gy, maxY: gy + 25 }); // pedestal + column core; the steps stay walkable
  // walkable steps
  S.platformBoxes.push({ minX: x - 5.5, maxX: x + 5.5, minZ: z - 5.5, maxZ: z + 5.5, y: gy + 1.2 });
  S.platformBoxes.push({ minX: x - 4.25, maxX: x + 4.25, minZ: z - 4.25, maxZ: z + 4.25, y: gy + 2.4 });
  addParkArtInteraction({
    x,z:z+6.45,r:2.8,label:'E - inspect Soldiers and Sailors Monument',
    message:'Soldiers and Sailors Monument (1877). Martin Milmore’s memorial to those who served in the Civil War.',
  },gy+.55);
}

// --- Parkman Bandstand (respawn roof lives here) ---
function buildBandstand(scene) {
  const g = new THREE.Group();
  const x = 140, z = 42, gy = groundHeight(x, z);
  const deck = cyl(7.5, 8, 1.1, stone, 0, 0.55, 0, g, 28);
  deck.receiveShadow = true;
  cyl(8.4, 8.7, 0.35, stone, 0, 0.17, 0, g, 28); // ground step ring
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + Math.PI / 8;
    const cx = Math.cos(a) * 6.4, cz = Math.sin(a) * 6.4;
    cyl(0.22, 0.22, 4.6, white, cx, 3.4, cz, g, 8);
    box(0.52, 0.26, 0.52, white, cx, 5.78, cz, g, false); // capitals
    box(0.46, 0.3, 0.46, white, cx, 1.25, cz, g, false);  // bases
    S.solids.push({ x:x+cx, z:z+cz, r:.22, minY:gy+1.1, maxY:gy+5.7 });
    solidBox(x+cx,z+cz,.23,.23,gy+1.4,gy+1.1);
    solidBox(x+cx,z+cz,.26,.26,gy+5.91,gy+5.65);
  }
  cyl(6.75, 6.75, 0.5, white, 0, 5.95, 0, g, 24); // entablature ring
  { // dentil course under the entablature (v0.6.27): a ring of small
    // blocks - the detail that makes a bandstand read as a bandstand
    // from across the lawn instead of a mushroom
    const n = 64;
    const dentils = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.24, 0.14), white, n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      d.position.set(Math.cos(a) * 6.62, 5.52, Math.sin(a) * 6.62);
      d.rotation.set(0, -a, 0);
      d.updateMatrix();
      dentils.setMatrixAt(i, d.matrix);
    }
    g.add(dentils);
  }
  { // the roof: a shallow dome, not a cone - apex kept at the old 9.1 line
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xc9c9bd, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(8.8, 24, 10, 0, Math.PI * 2, 0, 1.36), roofMat);
    dome.scale.y = 0.42;
    dome.position.y = 5.33;
    dome.castShadow = true;
    g.add(dome);
    registerSweepTarget('park','Bandstand dome','roof',
      [x-4,gy+9.1,z],[x+4,gy+9.1,z],[dome]);
    const geometry = dome.geometry;
    const positions = geometry.getAttribute('position'), indices = geometry.index.array;
    const vertices = Array.from({ length:positions.count }, (_, i) => ({
      x:x+positions.getX(i), y:gy+dome.position.y+dome.scale.y*positions.getY(i),
      z:z+positions.getZ(i),
    }));
    const roof = { isBandstandRoof:true, branchTop:[], minX:Infinity, maxX:-Infinity, minZ:Infinity, maxZ:-Infinity };
    for (let i = 0; i < indices.length; i += 3) {
      const tri = [vertices[indices[i]], vertices[indices[i+1]], vertices[indices[i+2]]];
      roof.branchTop.push(tri);
      for (const v of tri) {
        roof.minX = Math.min(roof.minX,v.x); roof.maxX = Math.max(roof.maxX,v.x);
        roof.minZ = Math.min(roof.minZ,v.z); roof.maxZ = Math.max(roof.maxZ,v.z);
      }
    }
    S.platformSegments.push(roof);
    S.respawnPoint = new THREE.Vector3(x+1, branchSurfaceHeight(roof,x+1,z), z);
  }
  cyl(0.1, 0.15, 0.9, gold, 0, 9.45, 0, g, 6);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 7), gold);
  finial.position.set(0, 10.05, 0); finial.castShadow = true;
  g.add(finial);
  g.position.set(x, gy, z);
  scene.add(g);
  S.platforms.push({ x, z, r: 8.4, y: gy + .345 }, { x, z, r: 7.5, y: gy + 1.1 });
  addParkArtInteraction({
    x,z,r:9,label:'E - inspect Parkman Bandstand',
    message:'Parkman Bandstand (1912). Named for George F. Parkman, whose bequest helped care for Boston’s parks.',
  },gy+.55);
}

// --- Brewer Fountain near Park St ---
// Rebuilt v0.6.12: was three stacked cylinders on the basin. The real
// Brewer is a two-tier bronze fountain with four seated figures around
// the pedestal (Neptune, Amphitrite, Acis, Galatea) rising out of the
// basin. Lathe-turned pedestal + bowls, composed-shape figures -
// stylized, but the silhouette is the fountain's own.
const bronzeDS = bronze.clone(); bronzeDS.side = THREE.DoubleSide;
const fountainWaterMat = new THREE.MeshStandardMaterial({ color: 0x3d7086, roughness: 0.15, metalness: 0.3 });
// Falling-water texture (v0.6.28): vertical streaks on a pale sheet.
// One texture, one material for both falls; daycycle scrolls its offset
// and the sheet reads as moving water. Seeded LCG - same streaks every
// boot, no layout randomness.
function fountainFlowTex() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#9fc4d2'; c.fillRect(0, 0, 128, 256);
  let seed = 1234567;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 52; i++) {
    const x = rnd() * 128, bright = rnd() > 0.4;
    c.strokeStyle = bright ? 'rgba(242,251,253,0.9)' : 'rgba(84,124,146,0.55)';
    c.lineWidth = 0.8 + rnd() * 2.2;
    c.beginPath();
    let px = x; c.moveTo(px, -8);
    for (let y = 0; y <= 264; y += 36) { px += (rnd() - 0.5) * 5; c.lineTo(px, y); }
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function fountainFigure() {
  const f = new THREE.Group();
  box(0.62, 0.75, 0.62, granite, 0, 0.72, 0, f);            // plinth out of the basin water
  box(0.5, 0.24, 0.5, bronze, 0, 1.2, -0.04, f);           // seat
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.21, 9, 7), bronze);
  hips.scale.set(1.1, 0.7, 1); hips.position.set(0, 1.4, 0); hips.castShadow = true; f.add(hips);
  const torso = cyl(0.13, 0.19, 0.55, bronze, 0, 1.76, -0.03, f, 8);
  torso.rotation.x = 0.08;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 9, 7), bronze);
  head.position.set(0, 2.16, -0.01); head.castShadow = true; f.add(head);
  const lap = box(0.36, 0.13, 0.52, bronze, 0, 1.36, 0.3, f);  // thighs, sloping down-forward
  lap.rotation.x = 0.5;
  box(0.34, 0.4, 0.12, bronze, 0, 1.02, 0.52, f);          // shins to the basin
  const arm = cyl(0.05, 0.06, 0.52, bronze, 0.27, 1.58, 0.08, f, 6);
  arm.rotation.z = 0.35; arm.rotation.x = -0.4;
  return f;
}
function buildBrewerFountain(scene) {
  const g = new THREE.Group();
  const { x,z } = BREWER_FOUNTAIN, gy = groundHeight(x,z);
  const basin = cyl(4.6, 5, 0.8, granite, 0, 0.4, 0, g, 40);
  // Tile the stone around the 30 m rim instead of smearing one tile along it.
  const basinUv = basin.geometry.attributes.uv;
  for (let i = 0; i < basinUv.count; i++) basinUv.setXY(i, basinUv.getX(i) * 12, basinUv.getY(i) * .35);
  const rim = new THREE.Mesh(new THREE.LatheGeometry([
    // Bottom to top on the outside, then inward: the coping faces the sky.
    new THREE.Vector2(4.68, .78), new THREE.Vector2(4.68, .90),
    new THREE.Vector2(4.63, .96), new THREE.Vector2(4.29, .96),
    new THREE.Vector2(4.24, .91), new THREE.Vector2(4.24, .78),
  ], 40), granite);
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);
  const rimPoint = (a) => ({ x: x + 4.46 * Math.sin(a), z: z + 4.46 * Math.cos(a) });
  for (let i = 0; i < 40; i++) {
    const a = rimPoint(i * Math.PI / 20), b = rimPoint((i + 1) * Math.PI / 20);
    S.platformSegments.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, r: .18, y: gy + .96 });
  }
  for (const rotY of [-.71, .78, -2.39, 2.36]) {
    registerSeat({ ...rimPoint(rotY), y: gy + .96, rotY, kind: 'rim', venue: 'brewer-fountain',
      front: .77, width: .7, depth: .34 });
  }
  const basinWater = new THREE.Mesh(new THREE.CircleGeometry(4.2, 20), fountainWaterMat);
  basinWater.rotation.x = -Math.PI / 2; basinWater.position.y = 0.75; g.add(basinWater);
  // lathe-turned central pedestal
  {
    const prof = [[0.62, 0.8], [0.55, 1.0], [0.42, 1.3], [0.38, 1.9], [0.46, 2.15], [0.5, 2.3]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const ped = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), bronzeDS);
    ped.castShadow = true; ped.receiveShadow = true; g.add(ped);
  }
  // four seated figures at the diagonals, facing out over the basin
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    const f = fountainFigure();
    f.position.set(Math.sin(a) * 1.5, 0, Math.cos(a) * 1.5);
    f.rotation.y = a;
    g.add(f);
  }
  // lower bowl + its water, column, upper bowl + its water
  {
    const bowl = [[0.3, 2.3], [1.2, 2.42], [2.05, 2.62], [2.3, 2.78], [2.34, 2.86]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const b = new THREE.Mesh(new THREE.LatheGeometry(bowl, 18), bronzeDS);
    b.castShadow = true; b.receiveShadow = true; g.add(b);
    const w = new THREE.Mesh(new THREE.CircleGeometry(2.02, 18), fountainWaterMat);
    w.rotation.x = -Math.PI / 2; w.position.y = 2.68; g.add(w);
    const bowl2 = [[0.18, 3.55], [0.7, 3.64], [1.05, 3.78], [1.14, 3.86]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const b2 = new THREE.Mesh(new THREE.LatheGeometry(bowl2, 16), bronzeDS);
    b2.castShadow = true; g.add(b2);
    const w2 = new THREE.Mesh(new THREE.CircleGeometry(0.92, 16), fountainWaterMat);
    w2.rotation.x = -Math.PI / 2; w2.position.y = 3.8; g.add(w2);
  }
  // falling water: translucent shells where each tier spills into the
  // bowl below, foam rings where the falls land, and a stone lip on the
  // basin rim. v0.6.28: the shells wear the scrolling flow texture
  // (S.fountainFlowTex, driven by daycycle) - animated water, still one
  // material and zero per-frame geometry work. (No finial drip: the
  // finial figure stands IN the upper bowl, so there is no honest fall
  // line above the top tier.)
  {
    const flowTex = fountainFlowTex();
    S.fountainFlowTex = flowTex;
    const streamMat = new THREE.MeshStandardMaterial({
      map: flowTex, transparent: true, opacity: 0.5, roughness: 0.08,
      metalness: 0, envMapIntensity: 2.0, side: THREE.DoubleSide, depthWrite: false,
    });
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe8f2f2, transparent: true, opacity: 0.4, roughness: 0.6, depthWrite: false,
    });
    // v0.6.31: daycycle breathes this one material's opacity (see
    // there) - the foam rings pulse like churn instead of sitting
    // as static decals under the animated falls.
    S.fountainFoamMat = foamMat;
    const fall = (r, yTop, yBot) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, yTop - yBot, 20, 1, true), streamMat);
      m.position.y = (yTop + yBot) / 2;
      g.add(m);
      const foam = new THREE.Mesh(new THREE.RingGeometry(r * 0.82, r * 1.22, 20), foamMat);
      foam.rotation.x = -Math.PI / 2;
      foam.position.y = yBot + 0.02;
      g.add(foam);
    };
    fall(1.16, 3.78, 2.70);   // upper bowl spills into the lower bowl
    fall(2.36, 2.78, 0.78);   // lower bowl spills into the basin
    const lip = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.1, 8, 28), granite);
    lip.rotation.x = Math.PI / 2; lip.position.y = 0.82; lip.castShadow = true; g.add(lip);
  }
  cyl(0.16, 0.21, 1.05, bronze, 0, 3.1, 0, g, 10);
  // finial: one standing figure, same composed-shape honesty as the four below
  cyl(0.09, 0.15, 0.52, bronze, 0, 4.12, 0, g, 8);
  const fh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 9, 7), bronze);
  fh.position.set(0, 4.48, 0); fh.castShadow = true; g.add(fh);
  g.position.set(x, gy, z);
  scene.add(g);
  S.solids.push({ x, z, r: 4.8, minY: gy, maxY: gy + .96 });
  S.solids.push({ x, z, r: 4.11, minY: gy + .96, maxY: gy + 3.5 });
  // The geometry, collision and historical E prompt all use the SAME anchor.
  S.interactables.push({
    x,z,y:gy,r:6.8,heightRange:1.6,
    label:()=>S.player.inHollow||S.player.inBurrow||S.player.inMBTA||
      S.player.inFenway||S.player.inGarden||S.player.inCityHall||
      S.player.inEsplanade||S.player.onSwanBoat?null:
      'E - inspect Brewer Fountain',
    action:()=>{
      const p=S.player.pos;
      if(Math.hypot(p.x-x,p.z-z)>6.9||Math.abs(p.y-gy)>1.6)return;
      toast('Brewer Fountain (1868). A little piece of Paris beside Park Street.',3);
    },
  });
}

// --- Park Street station headhouse ---
// Rebuilt v0.6.12: was a green metal box with a PARK ST sign. Now a
// glass-and-iron headhouse: stone base, iron corner posts + mullions,
// glazed walls, an arched glazed gable front and back under a shallow
// arched glass roof, and the T roundel mounted on the glass where it
// reads from across the street. The glass joins S.cityMats so the
// daycycle warms it after dark, like a lit station should.
const headhouseGlass = new THREE.MeshStandardMaterial({
  color: 0xbcd4d8, transparent: true, opacity: 0.38, roughness: 0.12, metalness: 0.1,
  envMapIntensity: 1.6, emissive: 0xffc98a, emissiveIntensity: 0, side: THREE.DoubleSide,
});
const greenMetalDS = greenMetal.clone(); greenMetalDS.side = THREE.DoubleSide;
function roundelTex() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#101012'; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#f4f1e8'; c.beginPath(); c.arc(128, 128, 102, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#101012'; c.font = 'bold 168px Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('T', 128, 138);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function plinthBottom(x, z, hw, hd) {
  const nx = Math.ceil(hw * 4), nz = Math.ceil(hd * 4);
  let bottom = Infinity;
  for (let i = 0; i <= nx; i++) {
    const sx = x - hw + 2 * hw * i / nx;
    for (let j = 0; j <= nz; j++) {
      const sz = z - hd + 2 * hd * j / nz;
      bottom = Math.min(bottom, groundHeight(sx, sz), visibleGroundHeight(sx, sz));
    }
  }
  return bottom - 0.1;
}

function buildParkStStation(scene) {
  const g = new THREE.Group();
  const { x,z } = PARK_ST_HEADHOUSE, gy = groundHeight(x,z);
  const hw = 3.6, hd = 2.6;
  const bottom = plinthBottom(x, z, hw, hd) - gy, top = 0.5;
  if (S.cityMats) S.cityMats.push(headhouseGlass);
  box(hw * 2, top - bottom, hd * 2, granite, 0, (top + bottom) / 2, 0, g);
  // the stairwell inside the glass (v0.6.28): was a plain dark mass -
  // now a landing + a short flight descending into a dark pit, an iron
  // handrail over the treads, and a warm ceiling light bar (joins
  // S.cityMats, so it burns after dark like a lit station). Through
  // the glass it reads as a station, not a box.
  box(4.9, 0.1, 3.2, new THREE.MeshBasicMaterial({ color: 0x060606 }), 0, 0.56, 0, g, false); // pit floor
  box(1.5, 1.05, 2.4, granite, -1.68, 1.02, 0, g);                    // landing at the back wall
  for (let i = 0; i < 4; i++) {
    const topY = 1.36 - i * 0.2;
    box(0.5, topY - 0.5, 2.4, granite, -0.68 + i * 0.5, 0.5 + (topY - 0.5) / 2, 0, g);
  }
  {
    for (const rz of [-1.14, 1.14]) {
      const rail = box(2.62, 0.06, 0.06, greenMetal, 0.65, 1.76, rz, g, false);
      rail.rotation.z = -0.309;
    }
    for (const [bx, by] of [[-0.3, 1.7], [0.65, 1.38], [1.6, 1.06]])
      for (const bz of [-1.14, 1.14])
        box(0.05, 0.75, 0.05, greenMetal, bx, by, bz, g, false);
  }
  const lightBar = new THREE.MeshStandardMaterial({
    color: 0x554a38, emissive: 0xffc98a, emissiveIntensity: 0, roughness: 0.6,
  });
  if (S.cityMats) S.cityMats.push(lightBar);
  box(3.4, 0.07, 0.32, lightBar, 0, 3.28, 0, g, false);
  // glazed walls + iron mullions
  for (const sz of [-2.3, 2.3]) {
    box(6.6, 2.2, 0.06, headhouseGlass, 0, 1.85, sz, g, false);
    for (const mx of [-2.2, 0, 2.2]) box(0.07, 2.2, 0.09, greenMetal, mx, 1.85, sz * 1.01, g, false);
    box(6.6, 0.09, 0.09, greenMetal, 0, 1.85, sz * 1.01, g, false);
    box(7.0, 0.22, 0.22, greenMetal, 0, 3.4, sz, g);
  }
  for (const sx of [-3.3, 3.3]) {
    box(0.06, 2.2, 4.2, headhouseGlass, sx, 1.85, 0, g, false);
    box(0.22, 0.22, 4.8, greenMetal, sx, 3.4, 0, g);
  }
  for (const px of [-3.3, 3.3]) for (const pz of [-2.3, 2.3])
    box(0.18, 2.9, 0.18, greenMetal, px, 2.0, pz, g);
  // arched gable panels (glass in an iron border) front + back
  const archShape = new THREE.Shape();
  archShape.moveTo(-3.3, 0); archShape.lineTo(-3.3, 0.3);
  archShape.absellipse(0, 0.3, 3.3, 0.75, Math.PI, 0, true);
  archShape.lineTo(3.3, 0); archShape.lineTo(-3.3, 0);
  const archHole = new THREE.Path();
  archHole.moveTo(-3.02, 0.07); archHole.lineTo(-3.02, 0.32);
  archHole.absellipse(0, 0.32, 3.02, 0.64, Math.PI, 0, true);
  archHole.lineTo(3.02, 0.07); archHole.lineTo(-3.02, 0.07);
  const archFrameShape = new THREE.Shape(archShape.getPoints(24));
  archFrameShape.holes.push(archHole);
  const archGeo = new THREE.ShapeGeometry(archShape, 20);
  const archFrameGeo = new THREE.ShapeGeometry(archFrameShape, 20);
  for (const sz of [-2.32, 2.32]) {
    const glass = new THREE.Mesh(archGeo, headhouseGlass);
    glass.position.set(0, 3.44, sz); g.add(glass);
    const frame = new THREE.Mesh(archFrameGeo, greenMetalDS);
    frame.position.set(0, 3.44, sz * 1.01); g.add(frame);
    for (const [mx, mh] of [[-2.2, 0.62], [0, 0.78], [2.2, 0.62]])
      box(0.07, mh, 0.08, greenMetal, mx, 3.44 + mh / 2, sz, g, false);
  }
  // shallow arched glass roof + iron ribs (arc radius 6.6, half-angle 0.558)
  const radius=6.6,halfArc=.558,roofSegments=16,roofBase=-2.1;
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(radius,radius,5,roofSegments,1,true,Math.PI-halfArc,2*halfArc), headhouseGlass);
  roof.rotation.x = Math.PI / 2; roof.position.set(0,roofBase,0);
  g.add(roof);
  for (const rz of [-2.4, 0, 2.4]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(6.6, 0.05, 6, 24, 1.116), greenMetal);
    rib.rotation.z = Math.PI / 2 - 0.558;
    rib.position.set(0, -2.1, rz);
    g.add(rib);
  }
  // the roundel, both street faces
  const rTex = roundelTex();
  for (const sz of [1, -1]) {
    const r = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24),
      new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.5 }));
    r.position.set(0, 3.82, sz * 2.44);
    if (sz < 0) r.rotation.y = Math.PI;
    g.add(r);
  }
  // sign
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = '#17301f'; c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#f2ead2'; c.font = 'bold 34px monospace'; c.textAlign = 'center';
  c.fillText('PARK ST', 128, 44);
  const signTex = new THREE.CanvasTexture(cv); signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 2.95, 2.44); g.add(sign);
  const sign2 = sign.clone(); sign2.rotation.y = Math.PI; sign2.position.z = -2.44; g.add(sign2);
  // the open stair beside it (v0.6.28): was a flat black slab. Now a
  // real entrance: granite cheek curbs, four treads descending into
  // the dark, and an iron railing around the open sides (the south
  // end stays open - that's where the steps start).
  box(3.4, 0.25, 4.4, new THREE.MeshBasicMaterial({ color: 0x060606 }), 5.6, 0.13, 0, g, false);
  for (let i = 0; i < 4; i++)
    box(2.4, 0.2, 0.48, granite, 5.6, 0.5 - i * 0.17, 1.68 - i * 0.48, g);
  for (const cx of [3.9, 7.3]) box(0.25, 0.3, 4.4, granite, cx, 0.15, 0, g);
  for (const cx of [3.9, 7.3]) {
    for (let i = 0; i < 5; i++) cyl(0.03, 0.03, 0.85, greenMetal, cx, 0.72, -2.2 + i * 1.1, g, 6);
    box(0.05, 0.05, 4.5, greenMetal, cx, 1.16, 0, g, false);
    box(0.04, 0.04, 4.5, greenMetal, cx, 0.78, 0, g, false);
  }
  box(3.45, 0.05, 0.05, greenMetal, 5.6, 1.16, -2.2, g, false);
  g.position.set(x, gy, z);
  scene.add(g);
  solidBox(x, z, hw, hd, gy + 3.65, gy + bottom);
  const roofPoint=i=>{
    const angle=halfArc*(2*i/roofSegments-1);
    return [x+radius*Math.sin(angle),gy+roofBase+radius*Math.cos(angle),z+.45];
  };
  registerSweepTarget('park','Park Street headhouse','roof',
    roofPoint(2),roofPoint(roofSegments-2),[roof]);
  for (let i=0;i<roofSegments;i++) {
    const [minX,y0]=roofPoint(i),[maxX,y1]=roofPoint(i+1);
    S.platformBoxes.push({minX,maxX,minZ:z-2.5,maxZ:z+2.5,y0,y1});
  }
}

// --- Park Street Church, the Common's NE corner ---
// Built v0.6.19: the white steeple at Park + Tremont is one of the most
// recognizable silhouettes on the Common's edge, and the corner had
// nothing. Composed the way the real one reads from the park: red-brick
// nave under a slate gable, brick tower at the corner end, white belfry
// stage, tall white spire, gold ball. Local -z is the tower end; the
// group is rotated so the tower faces the corner (west). It stands
// across Tremont from the fence; the real-world-inspired T headhouse
// and Brewer plaza now lie on the Common's east/northeast side.
const churchBrick = new THREE.MeshStandardMaterial({ color: 0x74452f, roughness: 0.95 });
const churchSlate = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.7, metalness: 0.15 });
const churchGlass = new THREE.MeshStandardMaterial({ color: 0x232b36, roughness: 0.3, metalness: 0.2 });
function buildParkStreetChurch(scene) {
  const g = new THREE.Group();
  // nave: brick box + extruded gable roof (brick gable caps, slate slopes)
  box(10.5, 8.5, 20, churchBrick, 0, 3.75, 2.5, g);
  {
    const tri = new THREE.Shape();
    tri.moveTo(-5.9, 0); tri.lineTo(5.9, 0); tri.lineTo(0, 3.5); tri.closePath();
    const roof = new THREE.Mesh(
      new THREE.ExtrudeGeometry(tri, { depth: 20.4, bevelEnabled: false }),
      [churchBrick, churchSlate]);
    roof.position.set(0, 8.0, -7.7);
    roof.castShadow = true; roof.receiveShadow = true;
    g.add(roof);
  }
  box(11.1, 0.5, 20.6, white, 0, 7.85, 2.5, g, false); // nave cornice line
  // tall nave windows, both long sides: stone frame + dark glass
  for (const sx of [-1, 1]) {
    for (const wz of [-4.5, 0.5, 5.5, 10.5]) {
      box(0.07, 4.9, 2.0, white, sx * 5.27, 4.4, wz, g, false);
      box(0.1, 4.6, 1.7, churchGlass, sx * 5.3, 4.4, wz, g, false);
    }
  }
  // tower at the corner end (local -z); deep enough to meet the nave flush
  box(5.4, 13, 6.0, churchBrick, 0, 6.0, -10.5, g);
  box(6.0, 0.5, 6.3, white, 0, 12.6, -10.5, g, false); // tower cornice
  box(1.8, 3.4, 0.12, darkWood, 0, 1.2, -13.54, g, false); // door, corner face
  box(2.1, 3.7, 0.07, white, 0, 1.25, -13.51, g, false);
  // rose window on the tower face, over the door
  {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.28, 1.56, 24), white);
    ring.position.set(0, 9.8, -13.57); ring.rotation.y = Math.PI; g.add(ring);
    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.28, 24), churchGlass);
    rose.position.set(0, 9.8, -13.56); rose.rotation.y = Math.PI; g.add(rose);
  }
  // white belfry stage with arched dark openings on all four faces
  box(4.6, 4.2, 4.6, white, 0, 14.85, -10.5, g);
  for (const [ox, oz, ry] of [[0, -12.83, 0], [0, -8.17, 0], [-2.33, -10.5, 1], [2.33, -10.5, 1]]) {
    const m = box(ry ? 0.1 : 1.6, 2.8, ry ? 1.6 : 0.1, churchGlass, ox, 15.0, oz, g, false);
    m.castShadow = false;
  }
  for (const px of [-2.15, 2.15]) for (const pz of [-12.65, -8.35])
    box(0.34, 4.2, 0.34, white, px, 14.85, pz, g, false); // belfry corner posts
  box(5.2, 0.4, 5.2, white, 0, 17.15, -10.5, g, false); // belfry cornice
  // the spire: tall white octagon cone + gold ball + vane rod
  {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.95, 13, 8), white);
    spire.position.set(0, 17.35 + 6.5, -10.5);
    spire.castShadow = true; spire.receiveShadow = true;
    g.add(spire);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), gold);
    ball.position.set(0, 30.75, -10.5); g.add(ball);
    cyl(0.035, 0.035, 1.7, gold, 0, 31.6, -10.5, g, 6);
  }
  const x = 219, z = -110, gy = groundHeight(x, z);
  g.position.set(x, gy - 0.4, z);
  g.rotation.y = Math.PI / 2; // local -z (tower) -> world -x (the corner)
  scene.add(g);
}

// --- Public Garden lagoon bridge (completed 1867; stylized geometry) ---
function buildBridge(scene) {
  // The real Swan Boats pass BENEATH this bridge. An actual quartic
  // arch, tagged visible upper and lower triangles, and 48 identical
  // walk-surface collider strips replace the previously impossible
  // flat 65cm underside. No shader-only deformation or ghost ramp.
  const b=GARDEN_BRIDGE,c=b.x,h=b.halfLength,n=48,w=b.halfWidth;
  const deckMat=new THREE.MeshStandardMaterial({
    color:0xd9d4c8,roughness:.85,side:THREE.DoubleSide});
  const cableMat=new THREE.MeshStandardMaterial({
    color:0x3c4147,metalness:.75,roughness:.45});
  const railMat=white;
  function sheet(yOffset,material,flag){
    const vertices=[],indices=[];
    for(let i=0;i<n;i++){
      const a=c-h+i*(2*h/n),d=a+2*h/n;
      const base=vertices.length/3;
      vertices.push(
        a,gardenBridgeHeight(a)+yOffset,-w,
        a,gardenBridgeHeight(a)+yOffset, w,
        d,gardenBridgeHeight(d)+yOffset,-w,
        d,gardenBridgeHeight(d)+yOffset, w
      );
      indices.push(base,base+1,base+2,base+1,base+3,base+2);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);
    mesh.receiveShadow=true;mesh.castShadow=yOffset===0;
    mesh.userData[flag]=true;
    scene.add(mesh);
    return mesh;
  }
  sheet(0,deckMat,'scurryGardenBridgeSurface');
  sheet(-b.deckThickness,deckMat,'scurryGardenBridgeUnderside');
  // Curved stone fascia exactly shares its top/bottom edge vertices
  // with the two continuous surfaces, on both long outside faces.
  const sidePositions=[],sideIndices=[];
  for(const zSide of [-w,w])for(let i=0;i<n;i++){
    const a=c-h+i*(2*h/n),d=a+2*h/n,k=sidePositions.length/3;
    const y0=gardenBridgeHeight(a),y1=gardenBridgeHeight(d);
    sidePositions.push(a,y0,zSide,a,y0-b.deckThickness,zSide,
      d,y1,zSide,d,y1-b.deckThickness,zSide);
    sideIndices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  const sideGeo=new THREE.BufferGeometry();
  sideGeo.setAttribute('position',new THREE.Float32BufferAttribute(sidePositions,3));
  sideGeo.setIndex(sideIndices);sideGeo.computeVertexNormals();
  const sideMesh=new THREE.Mesh(sideGeo,deckMat);
  sideMesh.castShadow=true;scene.add(sideMesh);
  // Stone abutments at the real east/west dry shore landings.
  for(const side of [-1,1]){
    const ax=c+side*(h+.2);
    box(2.1,.86,6.2,granite,ax,.21,0,scene);
    for(const zSide of [-2.84,2.84]){
      box(.42,1.5,.42,granite,ax,gardenBridgeHeight(ax)+.7,zSide,scene);
      const ball=new THREE.Mesh(new THREE.SphereGeometry(.24,10,8),granite);
      ball.position.set(ax,gardenBridgeHeight(ax)+1.61,zSide);
      ball.castShadow=true;scene.add(ball);
    }
  }
  // Both visible rails follow each 1m walking-height strip. Each has
  // a correspondingly graded contact wall and jump-only top support.
  const railInstances=new THREE.InstancedMesh(
    new THREE.BoxGeometry(.05,.83,.05),railMat,2*(n+1));
  const PI=GARDEN_BRIDGE_PIER, railTop=.972;
  const m=new THREE.Object3D();let railIndex=0;
  for(const zSide of [-2.6,2.6]){
    for(const heightAboveDeck of [.5,.92]){
      const points=[];
      for(let i=0;i<=n;i++){
        const x=c-h+i*(2*h/n);
        points.push(new THREE.Vector3(x,gardenBridgeHeight(x)+heightAboveDeck,zSide));
      }
      const tube=new THREE.Mesh(new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points),n*2,.052,6,false),railMat);
      tube.castShadow=true;scene.add(tube);
      if (heightAboveDeck === .92) {
        const clearance=PI.width*Math.SQRT2/2+.26;
        const leftPier=c-PI.offset,rightPier=c+PI.offset;
        const runs=[[c-h+.08,leftPier-clearance],[leftPier+clearance,rightPier-clearance],
          [rightPier+clearance,c+h-.08]];
        for(const [i,[a,d]] of runs.entries()){
          registerSweepTarget('park',`Garden bridge rail ${zSide} section ${i+1}`,'rail',
            [a,gardenBridgeHeight(a)+railTop,zSide],[d,gardenBridgeHeight(d)+railTop,zSide],[tube]);
        }
      }
    }
    for(let i=0;i<=n;i++){
      const x=c-h+i*(2*h/n);
      m.position.set(x,gardenBridgeHeight(x)+.45,zSide);
      m.updateMatrix();railInstances.setMatrixAt(railIndex++,m.matrix);
    }
    for(let i=0;i<n;i++){
      const a=c-h+i*(2*h/n),d=a+2*h/n;
      const y0=gardenBridgeHeight(a),y1=gardenBridgeHeight(d);
      S.walls.push({x0:a,z0:zSide,x1:d,z1:zSide,r:.05,
        minY:Math.min(y0,y1),maxY:Math.max(y0,y1)+railTop,
        maxY0:y0+railTop,maxY1:y1+railTop,joinStart:i>0,joinEnd:i<n-1,
        isGardenBridgeRail:true});
      S.platformSegments.push({x0:a,z0:zSide,x1:d,z1:zSide,
        r:.18,y0:y0+railTop,y1:y1+railTop,jumpOnly:true});
    }
  }
  railInstances.count=railIndex;
  railInstances.instanceMatrix.needsUpdate=true;
  railInstances.castShadow=true;scene.add(railInstances);
  // Historic Victorian bridge infill: 192 curved-deck-following X bars,
  // one additional instanced draw call instead of 192 independent meshes.
  // Every bar remains ENTIRELY within an existing continuous physical
  // S.walls rail segment (the normal squirrel collision wall). No
  // overhead ghost crossbars cutting through the actual walkway.
  const lattice=new THREE.InstancedMesh(
    new THREE.BoxGeometry(.046,1,.046),railMat,4*n);
  const dummy=new THREE.Object3D(),up=new THREE.Vector3(0,1,0);
  const a3=new THREE.Vector3(),b3=new THREE.Vector3();
  const dir3=new THREE.Vector3(),mid3=new THREE.Vector3();
  let li=0;
  for(const zSide of [-2.6,2.6])for(let i=0;i<n;i++){
    const a=c-h+i*(2*h/n),d=a+2*h/n;
    const y0=gardenBridgeHeight(a),y1=gardenBridgeHeight(d);
    for(const flip of [false,true]){
      a3.set(a,y0+(flip?.83:.12),zSide);
      b3.set(d,y1+(flip?.12:.83),zSide);
      dir3.subVectors(b3,a3);
      mid3.copy(a3).add(b3).multiplyScalar(.5);
      dummy.position.copy(mid3);
      dummy.quaternion.setFromUnitVectors(up,dir3.clone().normalize());
      dummy.scale.set(1,dir3.length(),1);
      dummy.updateMatrix();lattice.setMatrixAt(li++,dummy.matrix);
    }
  }
  lattice.count=li;
  lattice.instanceMatrix.needsUpdate=true;
  lattice.frustumCulled=false;
  lattice.userData.scurryGardenBridgeLattice=true;
  scene.add(lattice);
  // Photo-proportion pass: four granite piers really grow from the lake
  // bed through the deck, rather than tall white poles floating on it.
  // Their visible rectangular corners are backed by full-height indexed
  // squirrel solids; existing bridge rails remain the passage limits.
  for(const offset of [-PI.offset,PI.offset]){
    const x=c+offset,base=gardenBridgeHeight(x),top=base+PI.topAboveDeck;
    for(const zSide of [-PI.z,PI.z]){
      const pier=box(PI.width,top-PI.submergedBase,PI.width,
        granite,x,(top+PI.submergedBase)/2,zSide,scene);
      pier.userData.scurryGardenBridgePier=true;
      S.solids.push({x,z:zSide,r:PI.width*Math.SQRT2/2+.02,
        minY:PI.submergedBase,maxY:top,isGardenBridgePier:true});
      // The genuine photo silhouette is a tall STONE pier with a
      // separate slender iron globe-lamp spindle. Both surfaces are
      // actual Y-bounded solids (no untouchable lamppost art).
      const stemTop=base+PI.lampAboveDeck-.2;
      const stemLength=stemTop-top;
      if(!(stemLength>.5))throw Error('lamp stem submerged in granite');
      const stem=cyl(.06,.085,stemLength,cableMat,
        x,(top+stemTop)/2,zSide,scene,8);
      stem.userData.scurryGardenBridgeLampStem=true;
      S.solids.push({x,z:zSide,r:.09,minY:top,maxY:stemTop,
        isGardenBridgeLampStem:true});
    }
  }
  function cableY(x){
    const u=Math.min(1,Math.abs(x-c)/PI.offset);
    const centre=gardenBridgeHeight(c)+PI.cableAboveCrest;
    const tower=gardenBridgeHeight(c+PI.offset)+PI.cableAbovePierDeck;
    return centre+(tower-centre)*u*u;
  }
  for(const zSide of [-2.6,2.6]){
    const pts=[
      new THREE.Vector3(c-h-1,2.25,zSide),
      new THREE.Vector3(c-PI.offset,cableY(c-PI.offset),zSide),
    ];
    for(let i=1;i<32;i++){
      const x=c-PI.offset+i*(2*PI.offset)/32;
      pts.push(new THREE.Vector3(x,cableY(x),zSide));
    }
    pts.push(new THREE.Vector3(c+PI.offset,cableY(c+PI.offset),zSide),
      new THREE.Vector3(c+h+1,2.25,zSide));
    const tube=new THREE.Mesh(new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts),96,.045,6),cableMat);
    tube.castShadow=true;scene.add(tube);
    for(let dx=-15;dx<=15;dx+=3){
      const x=c+dx,low=gardenBridgeHeight(x)+.92,top=cableY(x);
      const len=top-low;
      if(len<.03)continue;
      const rod=new THREE.Mesh(new THREE.CylinderGeometry(.02,.02,1,5),cableMat);
      rod.scale.y=len;rod.position.set(x,low+len/2,zSide);
      scene.add(rod);
    }
  }
  const lampTex=glowTex();
  for(const offset of [-PI.offset,PI.offset])for(const zSide of [-PI.z,PI.z]){
    const x=c+offset,y=gardenBridgeHeight(x)+PI.lampAboveDeck;
    const bulbMat=new THREE.MeshStandardMaterial({
      color:0xd8d4c4,emissive:0xffb45e,emissiveIntensity:0});
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(.2,8,6),bulbMat);
    bulb.position.set(x,y,zSide);scene.add(bulb);
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({
      map:lampTex,color:0xffbe78,transparent:true,opacity:0,depthWrite:false}));
    sprite.scale.set(3.6,3.6,1);sprite.position.set(x,y,zSide);
    scene.add(sprite);
    S.lamps.push({sprite,bulbMat,light:null,x,z:zSide});
  }
  // Every arched visible triangle has precisely matching y0/y1 boxes.
  for(let i=0;i<n;i++){
    const x0=c-h+i*(2*h/n),x1=x0+2*h/n;
    S.platformBoxes.push({minX:x0,maxX:x1,minZ:-w,maxZ:w,
      y0:gardenBridgeHeight(x0),y1:gardenBridgeHeight(x1),
      isGardenBridgeSurface:true});
  }
  // Original short approaches still meet the dry western/eastern bank
  // at 28cm and the arch at 1.15m with no height seam.
  for(const side of [-1,1]){
    const ramp=gardenBridgeRamp(side);
    const {minX,maxX,minZ,maxZ,y0,y1}=ramp;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([
      minX,y0,minZ,minX,y0,maxZ,maxX,y1,minZ,maxX,y1,maxZ
    ],3));
    geo.setIndex([0,1,2,1,3,2]);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,deckMat);
    mesh.receiveShadow=true;mesh.userData.scurryGardenBridgeSurface=true;
    scene.add(mesh);
    S.platformBoxes.push({...ramp,isGardenBridgeSurface:true});
    for(const zSide of [minZ-.22,maxZ+.22]){
      const lip=new THREE.Mesh(new THREE.BoxGeometry(maxX-minX,.18,.22),granite);
      lip.position.set((minX+maxX)/2,(y0+y1)/2-.16,zSide);
      lip.rotation.z=Math.atan2(y1-y0,maxX-minX);
      lip.castShadow=true;scene.add(lip);
    }
  }
}

// --- swan boats on the lagoon ---
// Rebuilt v0.6.11: the old boats were a slab hull, three bench backs and
// a neck of stacked cylinders. Now: an extruded plan-view hull with a
// raked bow, open red passenger bench rows, and the
// full mute swan at the stern - S-curve neck (one swept tube), folded
// wings, black knob + mask, orange beak. The boats DRIFT: each runs a
// slow ellipse on its own lobe of the lagoon (daycycle owns the motion
// via userData.drift), never crossing the bridge or the goose deck.
const swanBlack = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55 });
const swanBeak = new THREE.MeshStandardMaterial({ color: 0xe07b28, roughness: 0.55 });
// Real Swan Boats have OPEN red benches and a green hull, not a canopy.
const benchRed = new THREE.MeshStandardMaterial({color:0xa93529,roughness:.84});
function buildSwanBoats(scene) {
  const boatMat = new THREE.MeshStandardMaterial({color:0x275a40,roughness:.62});
  const bootMat = new THREE.MeshStandardMaterial({color:0x182f28,roughness:.76});
  const deckMat = new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.9 });

  // plan-view hull outline (shape y = -world z: bow at shape +y)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 4.8);
  hullShape.quadraticCurveTo(0.95, 4.5, 1.58, 3.3);
  hullShape.lineTo(1.75, -3.5);
  hullShape.quadraticCurveTo(1.76, -4.25, 1.45, -4.45);
  hullShape.lineTo(-1.45, -4.45);
  hullShape.quadraticCurveTo(-1.76, -4.25, -1.75, -3.5);
  hullShape.lineTo(-1.58, 3.3);
  hullShape.quadraticCurveTo(-0.95, 4.5, 0, 4.8);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.72, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);

  function swan(g) {
    const s = new THREE.Group();
    // body + breast + folded wings + upswept tail
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 11), white);
    body.scale.set(1.02, 0.78, 1.42); body.position.set(0, 0.42, 0.1); body.castShadow = true; s.add(body);
    const breast = new THREE.Mesh(new THREE.SphereGeometry(0.34, 11, 9), white);
    breast.scale.set(0.9, 1.05, 0.9); breast.position.set(0, 0.62, -0.55); breast.castShadow = true; s.add(breast);
    for (const sx of [-1, 1]) {
      // wings carried RAISED and arched (v0.6.28): the boats' swan
      // copies the mute swan's display pose - swept up off the back,
      // not folded flat. That raised shell is the silhouette you can
      // read from across the Garden.
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.5, 11, 9), white);
      wing.scale.set(0.3, 0.78, 1.2);
      wing.position.set(sx * 0.5, 0.82, 0.16);
      wing.rotation.z = -sx * 0.3; wing.rotation.x = -0.52;
      wing.castShadow = true; s.add(wing);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 8), white);
    tail.position.set(0, 0.78, 0.98); tail.rotation.x = 0.93; tail.castShadow = true; s.add(tail);
    // the S-neck: one swept tube, base at the breast, crown curving back
    const neckPts = [
      new THREE.Vector3(0, 0.62, -0.52), new THREE.Vector3(0, 1.15, -0.72),
      new THREE.Vector3(0, 1.7, -0.62), new THREE.Vector3(0, 2.18, -0.7),
      new THREE.Vector3(0, 2.46, -0.9),
    ];
    const neck = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neckPts), 20, 0.155, 9), white);
    neck.castShadow = true; s.add(neck);
    // head + mute-swan face: black mask + knob, orange beak tipped down
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 11, 9), white);
    head.scale.set(0.78, 0.82, 1.35); head.position.set(0, 2.5, -0.98); head.castShadow = true; s.add(head);
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 7), swanBlack);
    mask.scale.set(0.95, 0.75, 0.7); mask.position.set(0, 2.51, -1.1); s.add(mask);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), swanBlack);
    knob.position.set(0, 2.61, -1.04); s.add(knob);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.4, 8), swanBeak);
    beak.rotation.x = -Math.PI / 2 + 0.3; beak.position.set(0, 2.44, -1.22); s.add(beak);
    s.position.set(0, 0.86, 4.32);
    // Photo-based relative correction: keep the recognizable full-width
    // carved white swan, but reduce its formerly over-tall S-neck/figure
    // relative to the five open passenger bench rows. This ALSO lowers
    // the actual underbridge mesh and must pass the full physical sweep.
    s.scale.y=.55;
    g.add(s);
  }

  function boat(drift) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(hullGeo, boatMat);
    hull.castShadow = true; hull.receiveShadow = true;
    hull.userData.scurrySwanHull=true;g.add(hull);
    const rail = new THREE.Mesh(hullGeo, darkWood);
    rail.scale.set(1.045, 1, 1.03); rail.position.y = 0.7; rail.scale.y = 0.16; g.add(rail);
    // waterline band (v0.6.31): the real boats sit on a dark-painted
    // bottom; the flat white hull side used to run straight into the
    // water. A squashed dark copy of the hull at the base - same
    // trick as the rail cap above it, mirrored to the bottom.
    const boot = new THREE.Mesh(hullGeo, bootMat);
    boot.scale.set(1.03, 0.3, 1.02); boot.position.y = 0.01; g.add(boot);
    const deck = new THREE.Mesh(new THREE.ShapeGeometry(hullShape), deckMat);
    deck.geometry.rotateX(-Math.PI / 2);
    deck.scale.set(0.94, 1, 0.97); deck.position.y = 0.73; deck.receiveShadow = true; g.add(deck);
    // bench rows facing the bow (-z): seat + leaning back + side stringers
    for (let i = 0; i < 5; i++) {
      const bz = -2.4 + i * 1.1;
      const seat=box(2.9,.09,.5,benchRed,0,1.0,bz,g);
      seat.userData.scurrySwanSeat=true;
      const back=box(2.9,.55,.09,benchRed,0,1.3,bz+.29,g);
      back.rotation.x=-.12;back.userData.scurrySwanSeatBack=true;
      for(const sx of [-1.35,1.35])
        box(.08,.27,.5,darkWood,sx,.86,bz,g,false);
    }
    // Actual open side rails, no invented white canopy or canvas.
    for(const sx of [-1.51,1.51]){
      box(.055,.055,6.4,darkWood,sx,1.45,-.14,g,false);
      for(const pz of [-2.7,-1.6,-.5,.6,1.7,2.6])
        box(.07,.6,.07,darkWood,sx,1.13,pz,g,false);
    }
    // Actual operator literature: five rows hold ~20 guests. Four
    // distinct people per bench remain TWO shared instanced draw calls,
    // not 120 independent meshes across this three-boat game fleet.
    const shape=new THREE.SphereGeometry(1,8,6);
    const torsos=new THREE.InstancedMesh(shape,new THREE.MeshStandardMaterial({
      color:0xffffff,roughness:1}),SWAN_SEATS.length);
    const heads=new THREE.InstancedMesh(shape,new THREE.MeshStandardMaterial({
      color:0xffffff,roughness:.95}),SWAN_SEATS.length);
    const colors=[0x456d81,0x907153,0x7d4a4a,0x69745c,0xb18a5e,
      0x54706d,0x686178,0x953f34,0x426287,0x7c716a];
    const skins=[0xd7ae88,0x8c5e42,0xf0c7a2,0xbd9275,0x754a35];
    const matrix=new THREE.Object3D();
    SWAN_SEATS.forEach((s,i)=>{
      matrix.position.set(s.x,1.40,s.z);matrix.scale.set(.22,.33,.16);
      matrix.updateMatrix();torsos.setMatrixAt(i,matrix.matrix);
      torsos.setColorAt(i,new THREE.Color(colors[i%colors.length]));
      matrix.position.set(s.x,1.85,s.z);matrix.scale.set(.135,.155,.13);
      matrix.updateMatrix();heads.setMatrixAt(i,matrix.matrix);
      const skinIndex=(((i+Math.floor(drift.ph*10))%skins.length)+skins.length)%skins.length;
      heads.setColorAt(i,new THREE.Color(skins[skinIndex]));
    });
    torsos.userData.scurrySwanPassengerTorso=true;
    heads.userData.scurrySwanPassengerHead=true;
    torsos.instanceMatrix.needsUpdate=true;heads.instanceMatrix.needsUpdate=true;
    if(torsos.instanceColor)torsos.instanceColor.needsUpdate=true;
    if(heads.instanceColor)heads.instanceColor.needsUpdate=true;
    torsos.castShadow=false;heads.castShadow=false;
    g.add(torsos,heads);
    // Pedal operator behind the seats. This actor turns toward a peeking
    // squirrel during a glance; detection now has a visible source.
    const operator=new THREE.Group();
    operator.position.set(0,0,2.95);
    const crewCloth=new THREE.MeshStandardMaterial({color:0x274d42,roughness:1});
    box(.52,.54,.31,crewCloth,0,1.43,0,operator,false);
    const crewFace=new THREE.Mesh(new THREE.SphereGeometry(.145,10,8),
      new THREE.MeshStandardMaterial({color:0xb88b69,roughness:1}));
    crewFace.position.set(0,1.84,-.08);operator.add(crewFace);
    box(.34,.08,.28,darkWood,0,2.0,-.07,operator,false);
    // A tiny real pedalling rig in front of the operator's shoes. The
    // historic pedal wheel is hidden under the swan; do not fabricate an
    // external wheel. Two shoes cycle opposite one another, anchored
    // to actual visible geometries via daycycle's shared pure crank rule.
    const axle=cyl(.045,.045,.45,greenMetal,0,.87,-.22,operator,8);
    axle.rotation.z=Math.PI/2;
    const pedalFeet=[];
    for(const side of [0,1]){
      const foot=box(.20,.13,.36,darkWood,side?+.18:-.18,
        side?.82:1.06,-.22,operator);
      foot.userData.scurrySwanPedalFoot=true;
      pedalFeet.push(foot);
    }
    operator.userData.pedalFeet=pedalFeet;
    g.add(operator);g.userData.operator=operator;
    // stern deck the swan rides on
    box(3.3, 0.14, 1.7, deckMat, 0, 0.8, 3.85, g);
    swan(g);
    g.userData.bobPhase = Math.random() * 6;
    g.userData.drift = drift;
    const p0 = driftPoint(drift, 0);
    g.position.set(p0.x, 0.05, p0.z);
    g.rotation.y = (drift.yaw !== undefined) ? drift.yaw : p0.yaw;
    scene.add(g);
    (S.boats = S.boats || []).push(g);
    return g;
  }
  function driftPoint(d, t) {
    const th = d.ph + t * d.w;
    const x = d.cx + d.rx * Math.cos(th), z = d.cz + d.rz * Math.sin(th);
    const vx = -d.rx * Math.sin(th) * d.w, vz = d.rz * Math.cos(th) * d.w;
    return { x, z, yaw: Math.atan2(-vx, -vz) };
  }
  // The passenger craft now makes both lobes and circles the island.
  // The two other boats keep their full hulls in the southern outer
  // alcoves, >10m from its entire route and from each other, even at
  // every combination of drift phases (no invisible collision skip).
  boat({cx:-150,cz:15,rx:1,rz:2,w:(Math.PI*2)/170,ph:.6});
  boat({cx:-114,cz:14,rx:1,rz:2,w:-(Math.PI*2)/190,ph:3.4});
  // third boat MOORED at the dock (v0.6.28): the fleet at rest on the
  // south shore west of the bridge - open benches, waiting on passengers.
  // A drift with zero radii + a fixed yaw (daycycle honours d.yaw);
  // the bob + roll still apply, so she rides the water at her lines.
  // Full hull is inset from the south bank; bow and stern stay inside
  // the visible water, with the near edge 35cm from the dock planks.
  boat({cx:GARDEN_DOCK.boatX,cz:GARDEN_DOCK.boatZ,
    rx:0,rz:0,w:0,ph:0,yaw:-Math.PI/2});
  // the dock: plank deck on posts from the south shore out to her side
  {
    const g = new THREE.Group();
    const deckM = new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.9 });
    box(9.5, 0.18, 3.6, deckM, 0, 0.36, 0, g);
    for(const px of [-4.4,-1.5,1.5,4.4])for(const pz of [-1.5,1.5]){
      cyl(.09,.09,1.15,darkWood,px,-.12,pz,g,6);
      S.solids.push({x:GARDEN_DOCK.x+px,z:GARDEN_DOCK.z+pz,
        r:.12,minY:-.695,maxY:.46,isSwanDockSolid:true});
    }
    for(const px of [-3.6,3.6]){
      cyl(.11,.13,.34,darkWood,px,.6,-1.45,g,8);
      S.solids.push({x:GARDEN_DOCK.x+px,z:GARDEN_DOCK.z-1.45,
        r:.14,minY:.43,maxY:.77,isSwanDockSolid:true});
    }
    // dock dressing (v0.6.31): a coiled mooring line by the bollard
    // + a crate at the back corner - the dock was clean geometry,
    // and working docks have stuff on them.
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 7, 18),
      new THREE.MeshStandardMaterial({ color: 0x9a8a68, roughness: 1 }));
    coil.rotation.x = Math.PI / 2; coil.position.set(3.4, 0.52, -1.05); g.add(coil);
    S.solids.push({x:GARDEN_DOCK.x+3.4,z:GARDEN_DOCK.z-1.05,
      r:.4,minY:.45,maxY:.6,isSwanDockSolid:true});
    box(0.62, 0.5, 0.62, darkWood, -3.9, 0.7, 1.15, g);
    // An actual rectangular wooden crate; unlike an ornamental prop,
    // its complete visible corners are protected by its round collider.
    S.solids.push({x:GARDEN_DOCK.x-3.9,z:GARDEN_DOCK.z+1.15,
      r:.44,minY:.45,maxY:.95,isSwanDockSolid:true});
    // dock sign, park-board green like the station sign
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const c = cv.getContext('2d');
    c.fillStyle = '#17301f'; c.fillRect(0, 0, 256, 64);
    c.fillStyle = '#f2ead2'; c.font = 'bold 30px monospace'; c.textAlign = 'center';
    c.fillText('SWAN BOATS', 128, 42);
    const sTex = new THREE.CanvasTexture(cv); sTex.colorSpace = THREE.SRGBColorSpace;
    for(const px of [-.95,.95]){
      box(.07,1.6,.07,darkWood,px,.8,0,g,false);
      S.solids.push({x:GARDEN_DOCK.x+px,z:GARDEN_DOCK.z,
        r:.07,minY:.44,maxY:1.6,isSwanDockSolid:true});
    }
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.58),
      new THREE.MeshBasicMaterial({ map: sTex }));
    board.position.set(0, 1.62, 0.02); g.add(board);
    const board2 = board.clone(); board2.rotation.y = Math.PI; board2.position.z = -0.02; g.add(board2);
    g.position.set(GARDEN_DOCK.x,0,GARDEN_DOCK.z);
    scene.add(g);
    // the deck is standable (shore squirrels board here): one
    // platformBox at deck-top height. surfaceAt's step tolerance
    // keeps waders below from snapping up through it.
    S.platformBoxes.push({minX:GARDEN_DOCK.x-4.75,maxX:GARDEN_DOCK.x+4.75,
      minZ:GARDEN_DOCK.z-1.8,maxZ:GARDEN_DOCK.z+1.8,y:GARDEN_DOCK.deckY});
  }
}

// Shared lightweight E action: validate realm, horizontal and vertical
// reach at execution time. Reading plaques on a rooftop cannot trigger it.
function addParkArtInteraction(fact,groundY) {
  S.interactables.push({
    x:fact.x,z:fact.z,y:groundY,r:fact.r,heightRange:1.65,
    label:()=>{
      const p=S.player;
      return p.inHollow||p.inBurrow||p.inMBTA||p.inFenway||
        p.inGarden||p.inCityHall||p.inEsplanade||p.onSwanBoat?null:fact.label;
    },
    action:()=>{
      const p=S.player;
      if(p.inHollow||p.inBurrow||p.inMBTA||p.inFenway||
         p.inGarden||p.inCityHall||p.inEsplanade||p.onSwanBoat)return;
      if(Math.hypot(p.pos.x-fact.x,p.pos.z-fact.z)>fact.r+.05||
        Math.abs(p.pos.y-groundY)>1.65)return;
      toast(fact.message,3.5);
    }
  });
}

// --- Make Way for Ducklings, Garden path near the Charles St gate ---
// Polished v0.6.13: necks (mother's tall, ducklings' stubby), flattened
// bills instead of round cones, tail wedges, chunky duckling heads, and
// the line straightened into a proper single file on a gentle arc,
// each duck yawed along the file like it's actually following her.
function buildDucklings(scene) {
  const g = new THREE.Group();
  function duck(s, headScale = 1, neckH = 0.3) {
    const d = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5 * s, 10, 8), bronze);
    body.scale.set(1, 0.85, 1.3); body.position.y = 0.42 * s; body.castShadow = true; d.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, 0.34 * s, 7), bronze);
    tail.position.set(0, 0.56 * s, -0.58 * s); tail.rotation.x = -0.7; tail.castShadow = true; d.add(tail);
    const neck = cyl(0.12 * s, 0.17 * s, neckH * s, bronze, 0, (0.62 + neckH / 2) * s, 0.4 * s, d, 7);
    neck.rotation.x = 0.22;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s * headScale, 9, 7), bronze);
    head.position.set(0, (0.68 + neckH) * s, 0.52 * s); head.castShadow = true; d.add(head);
    const bill = new THREE.Mesh(new THREE.ConeGeometry(0.1 * s, 0.3 * s, 7), bronze);
    bill.rotation.x = Math.PI / 2; bill.scale.set(1.35, 1, 0.45);
    bill.position.set(0, (0.66 + neckH) * s, 0.78 * s); d.add(bill);
    return d;
  }
  const mother = duck(1.15, 1, 0.42); g.add(mother);
  for (let i = 0; i < DUCKLING_COUNT; i++) {
    const d = duck(0.52, 1.3, 0.18),p=ducklingPose(i);
    d.position.set(p.localX,0,p.localZ);
    d.rotation.y=p.yaw;
    g.add(d);
  }
  // Beacon/Charles corner of the Garden (not the south lagoon shore).
  const {x,z}=GARDEN_ART.ducklings,gy=groundHeight(x,z);
  g.position.set(x, gy, z);
  g.rotation.y=DUCKLING_YAW;
  scene.add(g);
  // The entire parade is about 5.2m long; make the cobbles match the
  // actual eight small bronzes and keep the ground top level legible.
  const cobble=terrainDisc(x-1.9,z-2.1,4.1,granite,.03);
  cobble.rotation.y=DUCKLING_YAW;
  scene.add(cobble);
  S.solids.push({x,z,r:MOTHER_RADIUS,minY:gy-.1,maxY:gy+1.5});
  for(let i=0;i<DUCKLING_COUNT;i++){
    const p=ducklingPose(i,x,z);
    S.solids.push({x:p.x,z:p.z,r:DUCKLING_RADIUS,minY:gy-.1,maxY:gy+.65});
  }
  addParkArtInteraction(GARDEN_ART.ducklings,gy);
}

// --- George Washington statue, Garden south mall ---
// Rebuilt v0.6.10: the old horse was boxes with its legs buried inside
// the pedestal. Now a composed equestrian silhouette - barrel/chest/
// rump spheres, two-segment legs (one foreleg raised, as the General's
// horse stands), arched neck, tapered muzzle, and a rider with thighs,
// reins arm and a tricorn. All bronze, all procedural.
function buildWashington(scene) {
  const g = new THREE.Group();
  // Arlington Street entrance opposite Commonwealth Avenue Mall.
  const {x,z}=GARDEN_ART.washington,gy=groundHeight(x,z);
  box(4.4, 2.2, 3.2, granite, 0, 1.1, 0, g);
  box(3.6, 0.7, 2.6, stone, 0, 2.55, 0, g);
  const TOP = 2.9; // pedestal cap surface; hooves stand here
  const horse = new THREE.Group();
  const sph = (r, sx, sy, sz, px, py, pz, parent) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), bronze);
    m.scale.set(sx, sy, sz); m.position.set(px, py, pz);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  // barrel + chest + rump: three overlapping spheres read as one body
  sph(1, 0.58, 0.60, 1.28, 0, TOP + 1.80, 0, horse);
  sph(0.54, 1, 1, 1, 0, TOP + 1.88, 0.92, horse);   // chest
  sph(0.57, 1, 1, 1, 0, TOP + 1.92, -0.92, horse);  // rump
  // neck: tapered, leaning up-forward off the chest, plus a mane strip
  const neck = cyl(0.21, 0.33, 1.25, bronze, 0, TOP + 2.62, 1.42, horse, 9);
  neck.rotation.x = 0.55;
  const mane = box(0.09, 1.05, 0.30, bronze, 0, TOP + 2.72, 1.16, horse, false);
  mane.rotation.x = 0.55;
  // head: skull + tapered muzzle angled down, two ear cones
  sph(0.30, 0.92, 1.0, 1.35, 0, TOP + 3.22, 1.86, horse);
  const muzzle = cyl(0.10, 0.155, 0.52, bronze, 0, TOP + 3.02, 2.18, horse, 8);
  muzzle.rotation.x = 1.05;
  for (const ex of [-0.11, 0.11]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 6), bronze);
    ear.position.set(ex, TOP + 3.52, 1.70); ear.rotation.x = -0.25; ear.castShadow = true;
    horse.add(ear);
  }
  // legs: two segments each. Front-left is raised (bent, hoof off the
  // stone) - the pose the real statue holds.
  function leg(lx, lz, raised) {
    if (raised) {
      const up = cyl(0.105, 0.135, 0.85, bronze, lx, TOP + 1.42, lz + 0.22, horse, 7);
      up.rotation.x = -0.85;
      const lo = cyl(0.075, 0.095, 0.72, bronze, lx, TOP + 1.02, lz + 0.52, horse, 7);
      lo.rotation.x = 0.75;
      box(0.15, 0.08, 0.24, bronze, lx, TOP + 0.70, lz + 0.42, horse, false);
    } else {
      cyl(0.11, 0.14, 0.88, bronze, lx, TOP + 1.28, lz, horse, 7);
      cyl(0.075, 0.10, 0.82, bronze, lx, TOP + 0.44, lz + 0.03, horse, 7);
      box(0.16, 0.09, 0.24, bronze, lx, TOP + 0.045, lz + 0.04, horse, false);
    }
  }
  leg(-0.30, 0.82, true);    // front-left raised
  leg(0.30, 0.82, false);    // front-right
  leg(-0.30, -0.85, false);  // hind-left
  leg(0.30, -0.85, false);   // hind-right
  // tail: two tapering segments flowing off the rump
  const tail1 = cyl(0.07, 0.13, 0.75, bronze, 0, TOP + 1.95, -1.52, horse, 7);
  tail1.rotation.x = -0.45;
  const tail2 = cyl(0.045, 0.07, 0.65, bronze, 0, TOP + 1.45, -1.72, horse, 7);
  tail2.rotation.x = -0.18;
  // saddle + draped blanket
  box(1.12, 0.34, 1.18, bronze, 0, TOP + 2.18, -0.05, horse, false);
  box(0.92, 0.13, 0.98, bronze, 0, TOP + 2.38, -0.05, horse, false);
  // the General: thighs down the horse's sides, torso, reins arm, tricorn
  for (const s of [-1, 1]) {
    const thigh = cyl(0.095, 0.115, 0.78, bronze, s * 0.44, TOP + 2.02, 0.12, horse, 7);
    thigh.rotation.z = s * -0.30; thigh.rotation.x = 0.35;
  }
  const torso = cyl(0.20, 0.27, 0.98, bronze, 0, TOP + 2.95, -0.10, horse, 9);
  torso.rotation.x = 0.07;
  const coat = cyl(0.36, 0.30, 0.42, bronze, 0, TOP + 2.48, -0.30, horse, 9);
  coat.rotation.x = -0.25;
  const armR = cyl(0.07, 0.085, 0.72, bronze, 0.34, TOP + 2.90, 0.28, horse, 6);
  armR.rotation.x = 0.85; armR.rotation.z = -0.35;
  const armL = cyl(0.07, 0.085, 0.70, bronze, -0.34, TOP + 2.82, -0.18, horse, 6);
  armL.rotation.z = 0.38;
  sph(0.20, 1, 1.08, 1, 0, TOP + 3.62, -0.06, horse); // head
  cyl(0.31, 0.31, 0.05, bronze, 0, TOP + 3.76, -0.06, horse, 12); // tricorn brim
  sph(0.19, 1, 0.62, 1, 0, TOP + 3.80, -0.06, horse);             // tricorn crown
  g.add(horse);
  g.position.set(x, gy, z);
  scene.add(g);
  solidBox(x, z, 2.4, 1.8, gy + 2.9, gy - 0.2);
  // Two stepped pedestal caps instead of an infinite blocker through the sky.
  S.platformBoxes.push({ minX: x - 2.2, maxX: x + 2.2, minZ: z - 1.6, maxZ: z + 1.6, y: gy + 2.2 });
  S.platformBoxes.push({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 1.3, maxZ: z + 1.3, y: gy + 2.9 });
  S.solids.push({ x, z, r: 0.95, minY: gy + 2.9, maxY: gy + 7.0 });
  addParkArtInteraction(GARDEN_ART.washington,gy);
}


// Northwest Garden — 1868 Ether Monument fountain.
// This is illustrative, authored geometry. The visible basin and pedestal
// register finite player collision; no external model or image used.
function buildEtherMonument(scene) {
  const {x,z,side}=ETHER,gy=groundHeight(x,z),g=new THREE.Group();
  const rose=new THREE.MeshStandardMaterial({color:0x986e63,roughness:.75});
  const carved=new THREE.MeshStandardMaterial({color:0xb6afa2,roughness:1});
  const marble=new THREE.MeshStandardMaterial({color:0xcdc6b7,roughness:.9});
  const water=new THREE.MeshStandardMaterial({color:0x508398,roughness:.2,metalness:.25,
    transparent:true,opacity:.7,side:THREE.DoubleSide});
  for(const s of [-1,1]){
    box(.48,.36,side,granite,s*(side/2-.24),.18,0,g);
    box(side-.96,.36,.48,granite,0,.18,s*(side/2-.24),g);
  }
  const waterPlane=new THREE.Mesh(new THREE.PlaneGeometry(side-.9,side-.9),water);
  waterPlane.rotation.x=-Math.PI/2;waterPlane.position.y=.11;g.add(waterPlane);
  box(3.65,.55,3.65,granite,0,.45,0,g);
  box(3.5,.2,3.5,stone,0,.81,0,g);
  box(3.1,2.5,3.1,granite,0,2.08,0,g);
  box(3.4,.4,3.4,stone,0,3.47,0,g);
  for(let i=0;i<4;i++){
    const face=new THREE.Group();face.rotation.y=i*Math.PI/2;
    face.position.y=2.1;
    const arch=new THREE.Mesh(new THREE.TorusGeometry(.7,.06,7,16,Math.PI),carved);
    arch.rotation.z=Math.PI;arch.position.set(0,.3,1.59);face.add(arch);
    box(1.3,1.25,.055,carved,0,-.35,1.6,face,false);
    const cameo=new THREE.Mesh(new THREE.SphereGeometry(.35,9,7),marble);
    cameo.scale.set(.7,1,.18);cameo.position.set(0,-.35,1.67);face.add(cameo);
    for(const k of [-1,1])cyl(.115,.14,2.0,rose,k*1.15,-.16,1.6,face,8);
    g.add(face);
  }
  for(const sx of [-.76,.76])for(const sz of [-.76,.76]){
    cyl(.2,.22,5.1,rose,sx,6.35,sz,g,10);
    cyl(.3,.32,.26,stone,sx,9.05,sz,g,10);
  }
  box(2.85,.65,2.85,granite,0,9.19,0,g);
  box(3.1,.18,3.1,stone,0,9.6,0,g);
  const sph=(sx,sy,sz,px,py,pz)=>{
    const m=new THREE.Mesh(new THREE.SphereGeometry(1,10,8),marble);
    m.scale.set(sx,sy,sz);m.position.set(px,py,pz);
    m.castShadow=true;g.add(m);return m;
  };
  // Good Samaritan supporting a reclining man: distinct kneeling/bent poses.
  sph(.43,.68,.4,-.37,10.55,.05);
  sph(.24,.26,.23,-.43,11.29,-.05);
  const patient=sph(.3,.3,.75,.32,10.18,.15);patient.rotation.z=.4;
  sph(.19,.2,.21,.38,10.4,-.4);
  const arm=cyl(.10,.13,.9,marble,-.01,10.55,.1,g,7);arm.rotation.z=.8;
  for(const zz of [-.29,.36]){
    const knee=cyl(.14,.16,.7,marble,-.36,10.01,zz,g,7);knee.rotation.x=.9;
  }
  g.position.set(x,gy,z);scene.add(g);
  const collision=etherColliders(gy);
  S.solidBoxes.push(...collision.walls,collision.center);
  S.interactables.push({
    x,z,y:gy,r:5.2,
    // Look at the near face of the basin: its low walls ring the centre.
    sightAt:p=>({x:Math.max(x-side/2,Math.min(x+side/2,p.x)),z:Math.max(z-side/2,Math.min(z+side/2,p.z))}),
    label:()=>!S.player.inHollow&&!S.player.inBurrow&&!S.player.inFenway&&
      !S.player.inGarden&&!S.player.inCityHall&&!S.player.inEsplanade&&
      !S.player.onSwanBoat?'E - inspect Ether Monument':null,
    action:()=>{
      if(Math.hypot(S.player.pos.x-x,S.player.pos.z-z)>5.3)return;
      toast('Ether Monument (1868): Boston honors the relief of human suffering.',3.3);
    }
  });
}

// --- Gamewell alarm boxes: little red sentinels (Alarm Club canon) ---
function buildGamewellBoxes(scene) {
  const red = new THREE.MeshStandardMaterial({ color: 0xa8232a, roughness: 0.5 });
  const spots = [[-30, -66], [58, -14], [150, -14], [100, 88], [-70, -66], [-168, 46]];
  for (const [x, z] of spots) {
    const gy = groundHeight(x, z);
    const g = new THREE.Group();
    cyl(0.09, 0.11, 2.2, granite, 0, 1.1, 0, g, 7);
    box(0.55, 0.8, 0.4, red, 0, 2.4, 0, g);
    box(0.6, 0.12, 0.45, gold, 0, 2.86, 0, g);
    g.position.set(x, gy, z);
    scene.add(g);
    S.solids.push({ x, z, r: 0.35, minY: gy - 0.1, maxY: gy + 1.2 });
  }
}

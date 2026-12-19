// Fenway Park: the diamond, covered grandstand and climbable Green Monster.

import * as THREE from 'three';
import { registerSweepTarget } from '../world/sweep-targets.js';
import { S } from '../state.js';
import { buildBallpark } from './fenway-craft.js';
import { probeDestination, readMarker } from './destination-craft.js';
import { sfx } from './audio.js';
import { toast } from '../ui/hud.js';
import { TUN, spawnCapAt } from './burrows.js';
import { spawnFood } from './food.js';

// ---------------------------------------------------------------- layout
export const FEN = new THREE.Vector3(6000, 0, 6000);
const HOME_L = { x: -35, z: 10 };
const HOLE_L = { x: -46, z: 17.3 };      // the burrow mouth, behind home
const AXIS = { x: 0.972, z: -0.236 };     // home -> deep centre, normalized

// The playing field, Fenway-local. Padded ~2.5 m inside the walls and
// ~17 m behind home (foul ground + the hole). Simple polygon, walked
// in order: behind home, up the third-base side, along the Monster,
// through centre, down to Pesky's corner, home again.
const FIELD = [
  [-52, 30], [-58, 2], [-60, -44], [-40, -53], [10, -55], [55, -51],
  [88, -36], [104, -8], [100, 20], [76, 26], [30, 33], [-25, 34],
];
const FIELD_C = { x: 22, z: -10 }; // rough centroid, for clamp nudges
const FIELD_OVERLAY_LIFT = 0.045;

// The climb uses a field-side scramble and a sloped upper ledge.
const MONSTER = { x0: -30.9, x1: 5.5, faceZ: -53.3, topY: 7.3, backY: 8.9, backZ: -57.6 };
const STRIP = [[-30.9, -49.3], [5.5, -49.3], [5.5, -53.3], [-30.9, -53.3]];
const TOP = [[-30.9, -53.3], [5.5, -53.3], [5.5, -57.6], [-30.9, -57.6]];
const TOP_C = { x: -12.7, z: -55.45 };
const GRID = { minX: -62, maxX: 106, minZ: -57, maxZ: 36 };

// ------------------------------------------------------------- tiny utils
function makeSign(text, w = 2.0) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 72;
  const c = cv.getContext('2d');
  c.fillStyle = '#4a3420'; c.fillRect(0, 0, 512, 72);
  c.fillStyle = '#f2e2b8'; c.font = 'bold 30px monospace'; c.textAlign = 'center';
  c.fillText(text, 256, 47);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w * 72 / 512),
    new THREE.MeshBasicMaterial({ map: tex }));
}

function insidePoly(x, z, poly) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}

function nearestOnPoly(x, z, poly) {
  let bd = 1e18, bx = x, bz = z;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], az = poly[j][1], bx2 = poly[i][0], bz2 = poly[i][1];
    const dx = bx2 - ax, dz = bz2 - az;
    const L2 = dx * dx + dz * dz;
    let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, pz = az + dz * t;
    const d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d < bd) { bd = d; bx = px; bz = pz; }
  }
  return [bx, bz];
}

function fenGround(lx, lz) {
  if (insidePoly(lx, lz, TOP)) {
    return MONSTER.topY + (MONSTER.backY - MONSTER.topY) * ((MONSTER.faceZ - lz) / (MONSTER.faceZ - MONSTER.backZ));
  }
  if (insidePoly(lx, lz, STRIP)) {
    const t = (STRIP[0][1] - lz) / (STRIP[0][1] - MONSTER.faceZ);
    const s = t * t * (3 - 2 * t);
    return Math.max(FIELD_OVERLAY_LIFT,MONSTER.topY * s);
  }
  return insidePoly(lx, lz, FIELD) ? FIELD_OVERLAY_LIFT : 0;
}

// nearest point on any of the three walkable zones, for the clamp
function nearestFenPoint(lx, lz) {
  let bd = 1e18, bx = lx, bz = lz, bc = FIELD_C;
  for (const [poly, c] of [[FIELD, FIELD_C], [STRIP, { x: -12.7, z: -51.3 }], [TOP, TOP_C]]) {
    const [px, pz] = nearestOnPoly(lx, lz, poly);
    const d = (px - lx) * (px - lx) + (pz - lz) * (pz - lz);
    if (d < bd) { bd = d; bx = px; bz = pz; bc = c; }
  }
  return [bx, bz, bc];
}

// ------------------------------------------------------------ field paint
// Authored field paint, drawn in local metres and clipped to the walkable field.

function fieldTexture() {
  const W = 2048, H = 1136;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const px = (x) => (x - GRID.minX) / (GRID.maxX - GRID.minX) * W;
  const pz = (z) => (z - GRID.minZ) / (GRID.maxZ - GRID.minZ) * H;
  const PM = W / (GRID.maxX - GRID.minX); // pixels per metre
  const path = () => {
    c.beginPath();
    FIELD.forEach(([x, z], i) => { if (i === 0) c.moveTo(px(x), pz(z)); else c.lineTo(px(x), pz(z)); });
    c.closePath();
  };
  path(); c.save(); c.clip();
  // mow stripes: bands perpendicular to the home->centre axis
  c.translate(px(HOME_L.x), pz(HOME_L.z));
  c.rotate(Math.atan2(AXIS.z, AXIS.x));
  for (let i = -14; i < 14; i++) {
    c.fillStyle = i % 2 ? '#41763a' : '#4a8140';
    c.fillRect(-500, i * 3.8 * PM, 3400, 3.8 * PM);
  }
  c.restore();
  path(); c.save(); c.clip();
  // warning track: a dirt stroke on the boundary - the outer half is
  // clipped by the second clip pass below, the inner half stays
  c.strokeStyle = '#8a5a38'; c.lineWidth = 4.4 * PM; c.lineJoin = 'round';
  c.stroke();
  c.strokeStyle = 'rgba(60,35,18,0.55)'; c.lineWidth = 0.5 * PM; c.stroke();
  c.restore();
  path(); c.save(); c.clip();
  // the skin infield
  const dirt = '#9c6a40';
  const base = (ang) => {
    const dx = AXIS.x * Math.cos(ang) - AXIS.z * Math.sin(ang);
    const dz = AXIS.x * Math.sin(ang) + AXIS.z * Math.cos(ang);
    return [HOME_L.x + dx * 27.43, HOME_L.z + dz * 27.43];
  };
  const b1 = base(Math.PI / 4), b3 = base(-Math.PI / 4);
  const b2 = [HOME_L.x + AXIS.x * 38.8, HOME_L.z + AXIS.z * 38.8];
  const mound = [HOME_L.x + AXIS.x * 18.44, HOME_L.z + AXIS.z * 18.44];
  c.fillStyle = dirt;
  c.beginPath(); c.arc(px(HOME_L.x), pz(HOME_L.z), 9.5 * PM, 0, 7); c.fill();
  c.strokeStyle = dirt; c.lineWidth = 2.1 * PM; c.lineCap = 'round';
  for (const [a, b] of [[[HOME_L.x, HOME_L.z], b1], [b1, b2], [b2, b3], [b3, [HOME_L.x, HOME_L.z]]]) {
    c.beginPath(); c.moveTo(px(a[0]), pz(a[1])); c.lineTo(px(b[0]), pz(b[1])); c.stroke();
  }
  for (const b of [b1, b2, b3]) { c.beginPath(); c.arc(px(b[0]), pz(b[1]), 3.1 * PM, 0, 7); c.fill(); }
  c.beginPath(); c.arc(px(mound[0]), pz(mound[1]), 2.7 * PM, 0, 7); c.fill();
  // foul lines, home through the corners
  c.strokeStyle = '#f4f1e6'; c.lineWidth = 0.22 * PM;
  for (const b of [b1, b3]) {
    const dx = b[0] - HOME_L.x, dz = b[1] - HOME_L.z, L = Math.hypot(dx, dz);
    c.beginPath();
    c.moveTo(px(HOME_L.x), pz(HOME_L.z));
    c.lineTo(px(HOME_L.x + dx / L * 150), pz(HOME_L.z + dz / L * 150));
    c.stroke();
  }
  // the bases themselves
  c.fillStyle = '#f8f6ee';
  for (const b of [b1, b2, b3]) c.fillRect(px(b[0]) - 3, pz(b[1]) - 3, 6, 6);
  c.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------------ night
// Lamp-bank emissive and field lighting share the day-cycle lamp factor.

let lightsMats = [];
let towerGlowMat = null;
const towerLights = [];
const poolMats = [];

function radialGlowTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.38)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv);
  return tex;
}

function buildNightRig(scene, park) {
  const glowTex = radialGlowTex();
  const lampHeads = [];
  const matSet = new Set();
  park.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (o.material.name === 'Fenway_Lights') {
      matSet.add(o.material);
      const b = new THREE.Box3().setFromObject(o);
      lampHeads.push(b.getCenter(new THREE.Vector3()));
    }
  });
  lightsMats = [...matSet];
  for (const m of lightsMats) {
    m.emissive = new THREE.Color(0xfff0c8);
    m.emissiveIntensity = 0;
    // the emissive follows the lamp-bank texture, so the individual
    // lamp cells burn and the housing stays dark - a bank, not a slab
    if (m.map) m.emissiveMap = m.map;
  }
  towerGlowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffdf9e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  for (const c of lampHeads) {
    const sp = new THREE.Sprite(towerGlowMat);
    sp.position.copy(c);
    sp.scale.set(20, 8.5, 1);
    scene.add(sp);
  }
  // three real lights: the two front towers + one behind home plate,
  // so the infield (where a squirrel enters) is lit from both ends
  for (const [lx, ly, lz, dist] of [[-25, 31, -55, 190], [19, 31, -54, 190], [0, 32, 58, 230]]) {
    const L = new THREE.PointLight(0xffe2b0, 0, dist, 2);
    L.position.set(FEN.x + lx, ly, FEN.z + lz);
    scene.add(L);
    towerLights.push(L);
  }
  // light pools on the grass: soft additive ellipses, the cheap part
  // that actually sells "lit field" at 25 cm
  for (const [lx, lz, w, d] of [[10, -8, 110, 85], [-28, 2, 75, 60], [56, 6, 75, 60]]) {
    const m = new THREE.MeshBasicMaterial({
      map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(FEN.x + lx, 0.1, FEN.z + lz);
    pool.renderOrder = 2;
    scene.add(pool);
    poolMats.push(m);
  }
}

function updateFenwayNight() {
  const lamp = S.lampFactor || 0;
  for (const m of lightsMats) m.emissiveIntensity = lamp * 2.2;
  if (towerGlowMat) towerGlowMat.opacity = lamp * 0.45;
  for (const L of towerLights) L.intensity = lamp * 1100;
  for (const m of poolMats) m.opacity = lamp * 0.34;
}

// ------------------------------------------------------------- Fenway sky
// The dome was already shared with the Common; the stars and clouds were
// not - they lived over the park only. Fenway gets its own small set:
// stars on the shared S.starMat (daycycle fades it for both skies at
// once), clouds on the shared S.cloudMat, drifted locally here because
// daycycle's wrap logic would teleport them back to the Common.
const fenClouds = [];
let fenSkyBuilt = false;
function buildFenwaySky(scene) {
  if (fenSkyBuilt || !S.starMat || !S.cloudMat) return;
  fenSkyBuilt = true;
  const starPos = [];
  let seed = 9182;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 380; i++) {
    const a = rnd() * Math.PI * 2, e = 0.08 + rnd() * 1.35, r = 850;
    starPos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, S.starMat);
  stars.position.copy(FEN);
  scene.add(stars);
  for (let i = 0; i < 7; i++) {
    const sp = new THREE.Sprite(S.cloudMat);
    const a = rnd() * Math.PI * 2, r = 240 + rnd() * 380;
    sp.position.set(FEN.x + Math.cos(a) * r, 95 + rnd() * 85, FEN.z + Math.sin(a) * r);
    const sc = 150 + rnd() * 190;
    sp.scale.set(sc, sc * 0.36, 1);
    scene.add(sp);
    fenClouds.push({ sp, speed: 0.7 + rnd() * 0.9 });
  }
}

function updateFenwaySky(dt) {
  if (!fenSkyBuilt) buildFenwaySky(S.scene);
  for (const c of fenClouds) {
    c.sp.position.x += c.speed * dt;
    if (c.sp.position.x > FEN.x + 430) c.sp.position.x = FEN.x - 430;
  }
}

// ------------------------------------------------------------------ build
let discovered = false;

export function buildFenway(scene) {
  // Give the controller the destination's true ground BEFORE motion occurs.
  Object.assign(S.realmGround, { fenway: (x, z) => fenGround(x - FEN.x, z - FEN.z) });
  if (typeof S.player.inFenway !== 'boolean') S.player.inFenway = false;
  const g = new THREE.Group();
  g.position.copy(FEN);

  // second sky dome: the park's is centred on the Common and the far
  // plane eats it from out here. Same material, same sky.
  if (S.skyMat) {
    const sky2 = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), S.skyMat);
    sky2.userData.isSky = true;
    g.add(sky2);
  }
  // a surround apron so the island's edge has something to sit on.
  // v0.6.25: enlarged to carry the BPDA neighborhood (fenwayhood.js) -
  // the fitted buildings span x -542..381, z -434..488 around home, so
  // the plate is 1150 x 1000 centred a touch south; still well inside
  // the 900 m sky dome.
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(1150, 1000),
    new THREE.MeshStandardMaterial({ color: 0x59544a, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.12;
  apron.position.z = 27;
  g.add(apron);

  // the hole home: a dirt mound ring + black mouth, burrow-style
  const mound = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.26, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x5a4026, roughness: 1 }));
  mound.rotation.x = Math.PI / 2; mound.position.set(HOLE_L.x, 0.1, HOLE_L.z);
  mound.scale.set(1, 1, 0.55); g.add(mound);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.56, 16),
    new THREE.MeshBasicMaterial({ color: 0x070403 }));
  mouth.rotation.x = -Math.PI / 2; mouth.position.set(HOLE_L.x, 0.16, HOLE_L.z);
  g.add(mouth);
  const holeSign = makeSign('THE LONG RUN', 1.7);
  holeSign.position.set(HOLE_L.x - 1.6, 0.85, HOLE_L.z + 0.4);
  holeSign.rotation.y = Math.PI / 2.6;
  g.add(holeSign);

  scene.add(g);

  probeDestination(FEN);
  buildBallpark(g,FIELD,MONSTER,FIELD_OVERLAY_LIFT);
  g.updateMatrixWorld(true);
  const overlay = buildOverlay(scene);
  registerSweepTarget('fenway','Fenway diamond and outfield','realm',
    [FEN.x+HOME_L.x,0,FEN.z+HOME_L.z],[FEN.x+87,0,FEN.z-19],[overlay]);
  buildNightRig(scene,g);
  readMarker(g,fenGround,'inFenway',{x:-39,z:13,yaw:-1.36,title:'Home Plate',
    subtitle:'FENWAY PARK  /  THE DIAMOND',ink:'#234538',
    text:'Home plate to the pitcher’s rubber is 60 feet, 6 inches. The Green Monster guards left field.'});
  readMarker(g,fenGround,'inFenway',{x:-16,z:-55.9,yaw:1.55,title:'The Monster',
    subtitle:'LEFT FIELD  /  UPPER LEDGE',ink:'#234538',
    text:'The Green Monster is Fenway’s answer to a short left field. From the back rail, look for the CITGO triangle.'});
  for (const [x,z,id] of [[96,10,20],[-49,24,21],[60,-40,22],[-12,-55.5,23]]) {
    probeDestination(FEN,x,z);
    spawnCapAt(FEN.x+x,FEN.z+z,fenGround(x,z)+.04,id);
  }
  for (const [kind,x,z] of [['pretzel',88,16],['pretzel',-20,-38],['peanut',40,20]]) {
    probeDestination(FEN,x,z);
    spawnFood(kind,FEN.x+x,FEN.z+z,{y:fenGround(x,z)+.05});
  }

  // the burrow-side door: a dark mouth on the market's east wall.
  // Built here (not in burrows.js) so the tunnels stay untouched;
  // TUN coords, added straight to the scene.
  const door = new THREE.Group();
  const mouthW = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16),
    new THREE.MeshBasicMaterial({ color: 0x050302 }));
  mouthW.position.set(TUN.x + 51.96, 0.62, TUN.z);
  mouthW.rotation.y = -Math.PI / 2;
  door.add(mouthW);
  const s1 = makeSign('WESTBOUND', 1.9);
  s1.position.set(TUN.x + 51.94, 1.62, TUN.z);
  s1.rotation.y = -Math.PI / 2;
  door.add(s1);
  const s2 = makeSign('GREEN AT THE END OF IT', 2.2);
  s2.position.set(TUN.x + 51.94, 1.28, TUN.z + 2.6);
  s2.rotation.y = -Math.PI / 2;
  door.add(s2);
  scene.add(door);
}

function buildOverlay(scene) {
  const G = GRID;
  const geo = new THREE.PlaneGeometry(G.maxX-G.minX,G.maxZ-G.minZ);
  geo.rotateX(-Math.PI/2);
  geo.translate(0,FIELD_OVERLAY_LIFT,0);

  const mat = new THREE.MeshStandardMaterial({
    map: fieldTexture(), transparent: true, alphaTest: 0.4, roughness: 1,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(FEN.x + (G.minX + G.maxX) / 2, 0, FEN.z + (G.minZ + G.maxZ) / 2);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ------------------------------------------------------------------ init
function enterFenway() {
  const P = S.player;
  P.pos.set(FEN.x + HOLE_L.x + 2.6,
    fenGround(HOLE_L.x + 2.6, HOLE_L.z - 1.2), FEN.z + HOLE_L.z - 1.2);
  P.vel.set(0, 0, 0);
  P.yaw = -1.33; P.pitch = 0; // facing the field axis: home, grass, wall
  P.climbing = null; P.climbRegrab = 0; P.grounded = true;
  P.inHollow = false; P.inBurrow = false; P.inFenway = true;
  if (sfx.dig) sfx.dig();
  if (!discovered) {
    discovered = true;
    toast('FENWAY PARK. the long run ends at a ballpark. obviously.', 4.5);
  } else {
    toast('the yard again. mind the wall - it is not sorry.', 2.6);
  }
}

function exitFenway() {
  const P = S.player;
  P.pos.set(TUN.x + 48.5, 0, TUN.z + 2.2);
  P.vel.set(0, 0, 0);
  P.yaw = Math.PI / 2; P.pitch = 0;
  P.climbing = null; P.grounded = true;
  P.inFenway = false; P.inBurrow = true;
  if (sfx.dig) sfx.dig();
  toast('back underground. dirt, roots, retail.', 2.4);
}

export function initFenway() {
  if (typeof S.player.inFenway !== 'boolean') S.player.inFenway = false;
  // down the long run: the market's east wall, deep end of the burrows
  S.interactables.push({
    x: TUN.x + 50.4, z: TUN.z + 0, y: 0, r: 2.3,
    label: () => S.player.inBurrow ? 'E - take the long west run' : null,
    action: () => enterFenway(),
  });
  // and back: the hole behind home plate
  S.interactables.push({
    x: FEN.x + HOLE_L.x, z: FEN.z + HOLE_L.z, y: 0, r: 1.9,
    label: () => S.player.inFenway ? 'E - dive back to the burrows' : null,
    action: () => exitFenway(),
  });
}

// ---------------------------------------------------------------- update
let monsterToast = false;
let debugFree = false; // shot-mode aerial pose: park the clamp (see debugEnterFenway 'hood')
export function updateFenway(dt) {
  const P = S.player;
  updateFenwaySky(dt);
  updateFenwayNight();
  if (!P.inFenway) return;
  if (debugFree && S.debugShot) return; // the aerial verification pose floats outside the field on purpose
  const lx = P.pos.x - FEN.x, lz = P.pos.z - FEN.z;
  if (Math.abs(lx) > 500 || Math.abs(lz) > 500) {
    // paranoia clamp, same spirit as the burrows hub deposit
    P.pos.set(FEN.x + HOLE_L.x + 2.6,
    fenGround(HOLE_L.x + 2.6, HOLE_L.z - 1.2), FEN.z + HOLE_L.z - 1.2);
    P.vel.set(0, 0, 0);
    toast('the grounds crew deposits you behind home plate. no questions.', 3);
    return;
  }
  if (!insidePoly(lx, lz, FIELD) && !insidePoly(lx, lz, STRIP) && !insidePoly(lx, lz, TOP)) {
    const [bx, bz, bc] = nearestFenPoint(lx, lz);
    // settle a whisker inside the line, not on it
    const dx = bc.x - bx, dz = bc.z - bz, dl = Math.hypot(dx, dz) || 1;
    P.pos.x = FEN.x + bx + dx / dl * 0.3;
    P.pos.z = FEN.z + bz + dz / dl * 0.3;
  }
  // the ballfield is the ground here (groundHeight() is the
  // Common's, and it says 0) - stand on the sampled surface instead,
  // or on the Monster, if that is where the squirrel has got to
  const gy = fenGround(P.pos.x - FEN.x, P.pos.z - FEN.z);
  if (P.pos.y < gy) {
    P.pos.y = gy;
    if (P.vel && P.vel.y < 0) P.vel.y = 0;
    P.grounded = true;
  }
  if (!monsterToast && insidePoly(P.pos.x - FEN.x, P.pos.z - FEN.z, TOP)) {
    monsterToast = true;
    toast('the Monster, climbed. obviously. the whole yard is a postcard from up here.', 4.5);
  }
}

// ------------------------------------------------------------ debug poses
// which: 'plate' | 'monster' | 'wall' | 'top' | 'citgo' | 'hood'
export function debugEnterFenway(which) {
  const P = S.player;
  P.inHollow = false; P.inBurrow = false; P.inFenway = true;
  P.climbing = null; P.vel.set(0, 0, 0); P.grounded = true;
  discovered = true;
  debugFree = which === 'hood';
  if (which === 'citgo') {
    // ON the Monster, turned around: the CITGO sign over left field
    // (panel centre surveyed at local (116.6, 18.25, -278.5)). The
    // stand point is the wall's back rim (z -57.2, the ledge's high
    // edge): from the ledge's middle the wall's own cap sits at a
    // squirrel's eye height and hides the sign, from the rim the
    // sightline is clear - raycast-verified against the live scene.
    P.pos.set(FEN.x - 12, fenGround(-12, -57.2) + 0.1, FEN.z - 57.2);
    P.yaw = Math.atan2(-(116.6 - -12), -(-278.5 - -57.2));
    P.pitch = 0.04;
  } else if (which === 'hood') {
    // outside the park entirely: aerial over the Pike corridor, the
    // neighborhood around the yard (debugFree parks the field clamp)
    P.pos.set(FEN.x + 150, 30, FEN.z - 150);
    P.yaw = Math.atan2(-(0 - 150), -(-10 - -150));
    P.pitch = -0.13;
  } else if (which === 'monster') {
    P.pos.set(FEN.x + 55, 0.5, FEN.z - 18);
    P.yaw = 0.15; P.pitch = 0.12; // open centre field, facing the wall
  } else if (which === 'wall') {
    P.pos.set(FEN.x + 2, 0.5, FEN.z - 38);
    P.yaw = 0; P.pitch = 0.42; // at the Monster's feet, looking up
  } else if (which === 'top') {
    P.pos.set(FEN.x - 12, fenGround(-12, -55.5) + 0.1, FEN.z - 55.5);
    P.yaw = Math.atan2(-(HOME_L.x - -12), -(HOME_L.z - -55.5));
    P.pitch = -0.04; // ON the Monster, the whole yard laid out below
  } else { // 'plate'
    P.pos.set(FEN.x + HOLE_L.x + 2.6, 0.4, FEN.z + HOLE_L.z - 1.2);
    P.yaw = -1.33; P.pitch = 0.02;
  }
}

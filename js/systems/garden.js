// TD Garden: parquet, layered lower bowl and overhead scoreboard, authored in metres.

import * as THREE from 'three';
import { registerSweepTarget } from '../world/sweep-targets.js';
import { S } from '../state.js';
import { buildArena } from './arena-craft.js';
import { probeDestination, readMarker } from './destination-craft.js';
import { sfx } from './audio.js';
import { toast } from '../ui/hud.js';
import { TUN, spawnCapAt } from './burrows.js';
import { spawnFood } from './food.js';
import { crossesGroundWall, layeredGroundHeight } from './collision.js';

// ---------------------------------------------------------------- layout
export const GDN = new THREE.Vector3(-6000, 0, 6000);
const HOLE_L = { x: 3.2, z: 0 };        // the burrow mouth, just east of the logo
const COURT_C = { x: 0, z: 0.85 };      // centre court / jumbotron axis

const HEIGHT_CAP = 19;

// The 24-sided footprint keeps squirrels inside the arena.
const CLAMP = [];
const CLAMP_C = { x: -0.95, z: 0.9 };
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  CLAMP.push([CLAMP_C.x + Math.cos(a) * 58.5, CLAMP_C.z + Math.sin(a) * 49.5]);
}

// Ground lookup is installed together with the arena on first access.
let modelGround = () => 0;
let modelWall = () => false;

export function crossesGardenWall(x,y,z,nx,nz) {
  return modelWall(x-GDN.x,y,z-GDN.z,nx-GDN.x,nz-GDN.z);
}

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

function gridGround(lx, lz, ceiling = 1.3) {
  return modelGround(lx, lz, ceiling);
}

// ------------------------------------------------------------------ build
let discovered = false;

export function buildGarden(scene) {
  // Give the controller the destination's true ground BEFORE motion occurs.
  Object.assign(S.realmGround, { garden: (x, z, ceiling) => gridGround(x - GDN.x, z - GDN.z, ceiling) });
  if (typeof S.player.inGarden !== 'boolean') S.player.inGarden = false;
  const g = new THREE.Group();
  g.position.copy(GDN);

  // second sky dome, same as Fenway's: the park's is centred on the
  // Common. This one is a backstop for gaps in the arena roof.
  if (S.skyMat) {
    const sky2 = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), S.skyMat);
    sky2.userData.isSky = true;
    g.add(sky2);
  }
  // a surround apron so the island's edge has something to sit on
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(420, 360),
    new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.12;
  g.add(apron);

  // the hole home: a dirt mound ring + black mouth on the parquet,
  // burrow-style. Yes, through the floor. The rats regret nothing.
  const mound = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.26, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x5a4026, roughness: 1 }));
  mound.rotation.x = Math.PI / 2; mound.position.set(HOLE_L.x, 0.1, HOLE_L.z);
  mound.scale.set(1, 1, 0.55); g.add(mound);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.56, 16),
    new THREE.MeshBasicMaterial({ color: 0x070403 }));
  mouth.rotation.x = -Math.PI / 2; mouth.position.set(HOLE_L.x, 0.16, HOLE_L.z);
  g.add(mouth);
  const holeSign = makeSign('CENTRE COURT', 1.7);
  holeSign.position.set(HOLE_L.x + 0.4, 0.85, HOLE_L.z - 1.7);
  holeSign.rotation.y = -Math.PI / 2.4;
  g.add(holeSign);

  scene.add(g);
  arenaRoot=g;

  // Constant, distance-capped arena lighting.
  for (const [lx, ly, lz] of [[-19, 15.5, -10.5], [19, 15.5, -10.5], [-19, 15.5, 10.5], [19, 15.5, 10.5], [0, 17.5, 0]]) {
    const L = new THREE.PointLight(0xfff2dd, 420, 170, 2);
    L.position.set(GDN.x + lx, ly, GDN.z + lz);
    scene.add(L);
  }


  // the burrow-side door: a dark mouth on the market's WEST wall
  // (the stall owns the north wall, Fenway owns the east). TUN coords,
  // added straight to the scene, built here so burrows.js is untouched.
  const door = new THREE.Group();
  const mouthW = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16),
    new THREE.MeshBasicMaterial({ color: 0x050302 }));
  mouthW.position.set(TUN.x + 38.04, 0.62, TUN.z + 3.8);
  mouthW.rotation.y = Math.PI / 2;
  door.add(mouthW);
  const s1 = makeSign('NORTHBOUND', 1.9);
  s1.position.set(TUN.x + 38.06, 1.62, TUN.z + 3.8);
  s1.rotation.y = Math.PI / 2;
  door.add(s1);
  const s2 = makeSign('THE OTHER GARDEN', 2.2);
  s2.position.set(TUN.x + 38.06, 1.28, TUN.z + 1.15);
  s2.rotation.y = Math.PI / 2;
  door.add(s2);
  scene.add(door);
}


let arenaRoot, arenaBuilt=false;
function buildArenaOnce() {
  if(arenaBuilt)return;
  const g=arenaRoot;
  probeDestination(GDN);
  const arena = buildArena(g);
  sampleHeights(arena);
  registerSweepTarget('garden','TD Garden parquet','realm',
    [GDN.x-13,0,GDN.z+COURT_C.z],[GDN.x+13,0,GDN.z+COURT_C.z],[arena]);
  registerSweepTarget('garden','TD Garden east backboard','realm',
    [GDN.x+13,0,GDN.z],[GDN.x+15,0,GDN.z],[arena]);
  registerSweepTarget('garden','TD Garden northeast lower-bowl ramp','realm',
    [GDN.x+12.75,7.394,GDN.z-32],[GDN.x+12.75,8.198,GDN.z-34],[arena]);
  readMarker(g,gridGround,'inGarden',{x:1.5,z:3.9,yaw:1.8,title:'Parquet',
    subtitle:'BOSTON  /  COURTSIDE',ink:'#154930',
    text:'Alternating grain makes the famous parquet pattern. Look up: the banners hang above it.'});
  readMarker(g,(x,z)=>gridGround(x,z,HEIGHT_CAP),'inGarden',{
    x:12.75,z:-32.8,yaw:.4,title:'Lower Bowl',subtitle:'NORTHEAST AISLE',ink:'#154930',
    text:'This aisle climbs beside the seats. Follow the brass rail to look back down on the court.'});
  for (const [x,z,id] of [[0,.85,30],[13.5,0,31],[-13.5,0,32],[-30,-24,33],[12.75,-34,34]]) {
    probeDestination(GDN,x,z);
    spawnCapAt(GDN.x+x,GDN.z+z,gridGround(x,z,HEIGHT_CAP)+.04,id);
  }
  for (const [kind,x,z] of [['popcorn',6.5,3.4],['popcorn',-2.5,-5.5],['peanut',11,-6.2]]) {
    probeDestination(GDN,x,z);
    spawnFood(kind,GDN.x+x,GDN.z+z,{y:gridGround(x,z)+.05});
  }
  arenaBuilt=true;
}

// The rendered support meshes also supply the layered floor and wall queries.
function sampleHeights(park) {
  park.updateWorldMatrix(true,true);
  const CELL = 4;
  const bx0 = -16, bx1 = 15, bz0 = -14, bz1 = 13;
  const nbX = bx1 - bx0 + 1, nbZ = bz1 - bz0 + 1;
  const buckets = new Array(nbX * nbZ);
  const wallBuckets = new Array(nbX * nbZ);
  const tris = []; // flat world-space verts, 9 per tri
  const _v = new THREE.Vector3();
  park.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry;
    const pos = geo.attributes.position;
    const idx = geo.index;
    const n = idx ? idx.count : pos.count;
    const get = (i) => {
      _v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
      return [_v.x - GDN.x, _v.y, _v.z - GDN.z];
    };
    for (let i = 0; i + 2 < n; i += 3) {
      const a = get(i), b = get(i + 1), c = get(i + 2);
      if (a[1] > HEIGHT_CAP && b[1] > HEIGHT_CAP && c[1] > HEIGHT_CAP) continue; // roof & rig
      const abx=b[0]-a[0], aby=b[1]-a[1], abz=b[2]-a[2];
      const acx=c[0]-a[0], acy=c[1]-a[1], acz=c[2]-a[2];
      const nx=aby*acz-abz*acy, ny=abz*acx-abx*acz, nz=abx*acy-aby*acx;
      const limit = .2*Math.hypot(nx,ny,nz);
      const target = Math.abs(ny) <= limit ? wallBuckets :
        ny > limit && !o.userData.wallOnly ? buckets : null;
      if (!target) continue;
      const ti = tris.length;
      tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      const mnx = Math.min(a[0], b[0], c[0]), mxx = Math.max(a[0], b[0], c[0]);
      const mnz = Math.min(a[2], b[2], c[2]), mxz = Math.max(a[2], b[2], c[2]);
      const ix0 = Math.max(bx0, Math.floor(mnx / CELL)), ix1 = Math.min(bx1, Math.floor(mxx / CELL));
      const iz0 = Math.max(bz0, Math.floor(mnz / CELL)), iz1 = Math.min(bz1, Math.floor(mxz / CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const k = (iz - bz0) * nbX + (ix - bx0);
          (target[k] || (target[k] = [])).push(ti);
        }
      }
    }
  });
  const T = new Float32Array(tris);
  modelGround = (lx,lz,ceiling) => {
      const ix = Math.floor(lx / CELL), iz = Math.floor(lz / CELL);
      if (ix < bx0 || ix > bx1 || iz < bz0 || iz > bz1) return 0;
      const k = (iz - bz0) * nbX + (ix - bx0);
      return buckets[k] ? layeredGroundHeight(T,buckets[k],lx,lz,ceiling,HEIGHT_CAP) : 0;
  };
  modelWall = (x,y,z,nx,nz) => {
    for (let iz = Math.max(bz0,Math.floor(Math.min(z,nz)/CELL)); iz <= Math.min(bz1,Math.floor(Math.max(z,nz)/CELL)); iz++) {
      for (let ix = Math.max(bx0,Math.floor(Math.min(x,nx)/CELL)); ix <= Math.min(bx1,Math.floor(Math.max(x,nx)/CELL)); ix++) {
        const bucket = wallBuckets[(iz-bz0)*nbX+ix-bx0];
        if (!bucket) continue;
        for (const offset of [.04,.16,.25]) {
          if (crossesGroundWall(T,bucket,x,y+offset,z,nx-x,0,nz-z)) return true;
        }
      }
    }
    return false;
  };
}

// ------------------------------------------------------------------ init
function enterGarden() {
  buildArenaOnce();
  const P = S.player;
  P.pos.set(GDN.x + HOLE_L.x + 2.2,
    gridGround(HOLE_L.x + 2.2, HOLE_L.z - 1.0), GDN.z + HOLE_L.z - 1.0);
  P.vel.set(0, 0, 0);
  // face centre court: the logo, the far basket, the big screen
  P.yaw = Math.atan2(-(COURT_C.x - (HOLE_L.x + 2.2)), -(COURT_C.z - (HOLE_L.z - 1.0)));
  P.pitch = 0.06;
  P.climbing = null; P.climbRegrab = 0; P.grounded = true;
  P.inHollow = false; P.inBurrow = false; P.inFenway = false; P.inGarden = true;
  if (sfx.dig) sfx.dig();
  if (!discovered) {
    discovered = true;
    toast('TD GARDEN. the other garden. the expensive one.', 4.5);
  } else {
    toast('the garden again. still no game. still counts.', 2.6);
  }
}

function exitGarden() {
  const P = S.player;
  P.pos.set(TUN.x + 40.3, 0, TUN.z + 3.8);
  P.vel.set(0, 0, 0);
  P.yaw = -Math.PI / 2; P.pitch = 0; // facing into the market
  P.climbing = null; P.grounded = true;
  P.inGarden = false; P.inBurrow = true;
  if (sfx.dig) sfx.dig();
  toast('back underground. the cheap seats were free after all.', 2.4);
}

export function initGarden() {
  if (typeof S.player.inGarden !== 'boolean') S.player.inGarden = false;
  // down the north run: the market's west wall, south stretch
  S.interactables.push({
    x: TUN.x + 39.7, z: TUN.z + 3.8, y: 0, r: 2.3,
    label: () => S.player.inBurrow ? 'E - take the north run' : null,
    action: () => enterGarden(),
  });
  // and back: the hole at centre court
  S.interactables.push({
    x: GDN.x + HOLE_L.x, z: GDN.z + HOLE_L.z, y: 0, r: 1.9,
    label: () => S.player.inGarden ? 'E - dive back to the burrows' : null,
    action: () => exitGarden(),
  });
}

// ---------------------------------------------------------------- update
export function updateGarden(dt) {
  const P = S.player;
  if (!P.inGarden) return;
  const lx = P.pos.x - GDN.x, lz = P.pos.z - GDN.z;
  if (Math.abs(lx) > 500 || Math.abs(lz) > 500) {
    // paranoia clamp, same spirit as Fenway's grounds crew
    P.pos.set(GDN.x + HOLE_L.x + 2.2,
    gridGround(HOLE_L.x + 2.2, HOLE_L.z - 1.0), GDN.z + HOLE_L.z - 1.0);
    P.vel.set(0, 0, 0);
    toast('an usher deposits you at centre court. no questions.', 3);
    return;
  }
  if (!insidePoly(lx, lz, CLAMP)) {
    const [bx, bz] = nearestOnPoly(lx, lz, CLAMP);
    // settle a whisker inside the line, not on it
    const dx = CLAMP_C.x - bx, dz = CLAMP_C.z - bz, dl = Math.hypot(dx, dz) || 1;
    P.pos.x = GDN.x + bx + dx / dl * 0.3;
    P.pos.z = GDN.z + bz + dz / dl * 0.3;
  }
}

// ------------------------------------------------------------ debug poses
// which: 'court' | 'bowl' | 'jumbo'
export function debugEnterGarden(which) {
  buildArenaOnce();
  const P = S.player;
  P.inHollow = false; P.inBurrow = false; P.inFenway = false; P.inGarden = true;
  P.climbing = null; P.vel.set(0, 0, 0); P.grounded = true;
  discovered = true;
  if (which === 'bowl') {
    // Lower bowl service aisle.
    const x = -34.2, z = -24;
    P.pos.set(GDN.x + x, gridGround(x,z,HEIGHT_CAP), GDN.z + z);
    P.yaw = Math.atan2(x,z);
    P.pitch = -0.10;
  } else if (which === 'jumbo') {
    // back at the free-throw line, tilted up: the screens are vertical
    // faces - from directly underneath you only get the housing's dark
    // underside (verified; it's a ceiling, not a screen)
    P.pos.set(GDN.x + 11.5, 0.4, GDN.z + 0);
    P.yaw = Math.atan2(-(0 - 11.5), -(0.85 - 0));
    P.pitch = 0.62; // the jumbotron's near face, glowing over centre court
  } else { // 'court'
    P.pos.set(GDN.x + 7.5, 0.4, GDN.z + 2.5);
    P.yaw = Math.atan2(-(0 - 7.5), -(0.85 - 2.5));
    P.pitch = 0.1; // the parquet, the far basket, the screen overhead
  }
}

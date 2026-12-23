// SCURRY - props: benches, lamps, trash cans, picnic blankets, the pretzel cart.
// Benches register sitter spots; blankets register stealable food + owner gaze;
// lamps register glow sprites the daycycle fades in at dusk.

import * as THREE from 'three';
import { S } from '../state.js';
import { visibleGroundHeight } from './world.js';
import { buildPostLampPools } from './post-lamps.js';
import { plankTex, glowTex, picnicClothTex, wickerTex } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stageParkModel } from '../systems/models.js';
import { registerSeat } from '../systems/seating.js';
import { seatPoint, seatSegment, seatSupport } from '../systems/seating-rules.js';

const iron = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6, metalness: 0.5 });
const slat = new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 1 });
const canMat = new THREE.MeshStandardMaterial({ color: 0x2c4632, roughness: 0.7, metalness: 0.3 });

const BENCHES = [
  // [x, z, rotY] - facing paths / views
  [52, -25, -0.55], [70, -14, 0.45], [104, -22, 0.2], [120, 2, 2.6], [88, 26, -2.8],
  [30, 46, 0.9], [150, 30, -1.4], [176, -24, 1.8], [10, -50, 0.3], [-14, -44, -0.8],
  [193, 20, -1.57], [40, 88, 0.1], [150, 88, -0.2], [86, -50, -1.4],
  // Garden benches along the lagoon walks
  [-96, -20, 1.9], [-96, 22, 1.4], [-168, -22, -1.8], [-168, 20, -1.2],
  [-120, -59, 3.1], [-146, 59, 0.2], [-83, -55, 2.6], [-180, 44, -0.9],
];

export function buildProps(scene) {
  buildBenches(scene);
  buildChairs(scene);
  buildLamps(scene);
  buildTrashCans(scene);
  buildBlankets(scene);
  swapBenches();
  buildPretzelCart(scene);
}

const benchGroups = [];
function groundBenchFeet(mesh, baseY) {
  const geometry = mesh.geometry.clone();
  const vertices = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i < vertices.count; i++) {
    mesh.localToWorld(point.fromBufferAttribute(vertices, i));
    if (Math.abs(point.y - baseY) > 1e-5) continue;
    point.y = visibleGroundHeight(point.x, point.z) - .015;
    mesh.worldToLocal(point);
    vertices.setY(i, point.y);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  mesh.geometry = geometry;
}

function buildBenches(scene) {
  const seatGeo = new THREE.BoxGeometry(2.42, 0.09, 0.60);
  const backGeo = new THREE.BoxGeometry(2.46, 0.635, 0.08);
  const legGeo = new THREE.BoxGeometry(0.12, 0.5, 0.55);
  const venues = new Set([0, 4, 6, 15, 19]);
  for (const [i, [x, z, rotY]] of BENCHES.entries()) {
    const gy = visibleGroundHeight(x, z);
    const g = new THREE.Group();
    g.name = 'park-bench';
    const parts = [];
    const seat = new THREE.Mesh(seatGeo, slat); seat.position.set(0, 0.5, 0.017); seat.castShadow = true; g.add(seat); parts.push(seat);
    const back = new THREE.Mesh(backGeo, slat); back.position.set(0, 0.8625, -0.41); g.add(back); parts.push(back);
    g.position.set(x, gy, z);
    g.rotation.y = rotY;
    scene.add(g);
    for (const sx of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(legGeo, iron); leg.position.set(sx, 0.25, 0); g.add(leg); parts.push(leg);
      groundBenchFeet(leg, gy);
    }
    benchGroups.push({ g, parts });
    const center = { x, z, rotY };
    const slot = registerSeat({ ...seatPoint(center, .017), y: gy + .545, rotY, kind: 'bench', width: 2.42, depth: .60,
      venue: venues.has(i) ? 'bench-' + i : null });
    addFurnitureSurface(slot, gy + .455);
    const rail = registerSeat({ ...seatPoint(center, -.41), y: gy + 1.18, rotY, kind: 'backrest',
      width: 2.46, depth: .08, parentSeatId: slot.id });
    addFurnitureSurface(rail, gy + .545);
  }
}

// CC0 Bench (Quaternius) replaces the procedural slat benches where it loads
// cleanly. The shipped Bench.glb is baked Y-up in metres, origin at ground
// centre, seat slats topping out at 0.1444/0.1468 local. A uniform scale of
// 0.545/0.1456 lands the seat plane on its registered height, gy+0.545,
// at the cost of footprint: 2.49 m long,
// 1.18 m tall, 0.91 m deep vs the procedural 2.1/1.10/~0.58 (a long park
// bench, not a distortion; proportions stay the model's own). The model's
// backrest stands on its local +Z while ours is on -Z, so the visual turns
// PI inside the group; group transforms and seat supports are untouched.
const BENCH_MODEL_SCALE = 0.545 / 0.1456;
function swapBenches() {
  for (const { g } of benchGroups) {
    stageParkModel('assets/models/Bench.glb', (tpl) => {
      const m = tpl.scene.clone(true);
      m.scale.setScalar(BENCH_MODEL_SCALE);
      m.rotation.y = Math.PI;
      return m;
    }, (m) => {
      for (const child of [...g.children]) g.remove(child);
      g.add(m);
      m.traverse((o) => {
        if (!o.isMesh) return;
        groundBenchFeet(o, g.position.y);
        o.castShadow = true;
      });
    });
  }
}

function addFurnitureSurface(slot, bottom) {
  S.platformSegments.push(seatSupport(slot, slot.width, slot.depth));
  S.walls.push({ ...seatSegment(slot, slot.width, slot.depth), minY: bottom, maxY: slot.y,
    seatId: slot.parentSeatId ?? slot.id });
}

function buildChairs(scene) {
  const clusters = [
    { venue: 'frog-pond', x: 84.7, z: -3.45, rotY: .47 },
    { venue: 'garden-chairs', x: -84, z: 38, rotY: -1.25 },
  ];
  const poses = clusters.flatMap(({ venue, x, z, rotY }) =>
    [-1.45, 0, 1.45].map((side, i) => {
      const point = seatPoint({ x, z, rotY }, i === 1 ? .28 : 0, side);
      return { ...point, rotY: rotY + (1 - i) * .23, venue, gy: visibleGroundHeight(point.x, point.z) };
    }));
  const green = new THREE.MeshStandardMaterial({ color: 0x477555, roughness: .67, metalness: .28 });
  const dummy = new THREE.Object3D();
  for (const [w, h, d, positions] of [
    [.53, .055, .49, [[0, .4475, 0]]],
    [.035, .52, .035, [[-.22, .22, .20], [.22, .22, .20], [-.22, .22, -.22], [.22, .22, -.22]]],
    [.035, .46, .045, [[-.22, .69, -.22], [.22, .69, -.22]]],
    [.48, .09, .045, [[0, .70, -.22], [0, .835, -.22]]],
  ]) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), green, poses.length * positions.length);
    let i = 0;
    for (const chair of poses) for (const [side, y, forward] of positions) {
      const { x, z } = seatPoint(chair, forward, side);
      dummy.position.set(x, chair.gy + y, z);
      dummy.rotation.y = chair.rotY;
      dummy.updateMatrix();
      mesh.setMatrixAt(i++, dummy.matrix);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  for (const { x, z, rotY, gy, venue } of poses) {
    const slot = registerSeat({ x, z, rotY, y: gy + .475, kind: 'chair', venue, width: .53, depth: .49 });
    addFurnitureSurface(slot, gy + .42);
    const rail = registerSeat({ ...seatPoint(slot, -.22), rotY, y: gy + .88, kind: 'backrest',
      width: .48, depth: .045, parentSeatId: slot.id });
    addFurnitureSurface(rail, gy + .475);
    for (const side of [-.22, .22]) for (const front of [-.22, .20]) {
      S.solids.push({ ...seatPoint(slot, front, side), r: .025, minY: gy, maxY: slot.y });
    }
  }
}

// Boston Common / Public Garden lamps are black cast-iron posts with a
// four-sided lantern head and a ladder bar under it (the old gas-lamp
// pattern). One merged iron geometry + one glass box per lamp: two draws.
// Heights in metres; the roof tops out at the crows' 3.3 m perch.
const LANTERN_Y = 2.92;
function lampIronGeometry() {
  const parts = [];
  const add = (g, x, y, z, ry = 0) => {
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    parts.push(g);
  };
  add(new THREE.CylinderGeometry(0.17, 0.21, 0.22, 8), 0, 0.11, 0);   // plinth
  add(new THREE.CylinderGeometry(0.12, 0.17, 0.12, 8), 0, 0.28, 0);   // plinth cap
  add(new THREE.CylinderGeometry(0.055, 0.075, 2.26, 8), 0, 1.47, 0); // fluted shaft
  for (const y of [0.4, 1.05, 2.55]) add(new THREE.TorusGeometry(0.075, 0.018, 5, 10).rotateX(Math.PI / 2), 0, y, 0);
  add(new THREE.BoxGeometry(0.62, 0.035, 0.035), 0, 2.46, 0);          // ladder bar
  for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.03, 6, 4), sx * 0.31, 2.46, 0);
  add(new THREE.CylinderGeometry(0.17, 0.07, 0.12, 4), 0, 2.66, 0, Math.PI / 4); // lantern bowl
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    add(new THREE.BoxGeometry(0.022, 0.42, 0.022), x * 0.13, LANTERN_Y, z * 0.13); // glass frame
  add(new THREE.BoxGeometry(0.3, 0.025, 0.3), 0, 3.13, 0);              // roof band
  add(new THREE.ConeGeometry(0.22, 0.15, 4), 0, 3.22, 0, Math.PI / 4);  // pyramid roof
  add(new THREE.SphereGeometry(0.03, 6, 4), 0, 3.31, 0);               // finial
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}
function buildLamps(scene) {
  const ironGeo = lampIronGeometry();
  const glassGeo = new THREE.BoxGeometry(0.24, 0.4, 0.24);
  const lampSpots = [];
  // along the promenade + spines + garden loop
  for (let x = -28; x <= 192; x += 24) lampSpots.push([x, -24]);
  for (let x = -20; x <= 180; x += 26) lampSpots.push([x, 88]);
  for (let z = -80; z <= 80; z += 26) { lampSpots.push([106, z]); lampSpots.push([-96, z + 8]); lampSpots.push([-168, z]); }
  for (let z = -70; z <= 70; z += 24) lampSpots.push([54, z]);
  lampSpots.push([-132, -67], [-132, 67], [-31, -40], [-31, 40], [140, 28], [126, 54]);
  // The Garden loop post would stand inside the lagoon bench.
  for (const spot of lampSpots) if (spot[0] === -96 && spot[1] === -20) spot[0] = -91;
  buildPostLampPools(lampSpots);
  const glowTexture = glowTex();
  let lampIndex = 0;
  for (const [x, z] of lampSpots) {
    const gy = visibleGroundHeight(x, z);
    const g = new THREE.Group();
    const post = new THREE.Mesh(ironGeo, iron); post.castShadow = true; g.add(post);
    // frosted glass panes: the daycycle drives their emissive glow at dusk
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc0, roughness: 0.35, emissive: 0xffb45e, emissiveIntensity: 0 });
    const bulb = new THREE.Mesh(glassGeo, bulbMat); bulb.position.y = LANTERN_Y; g.add(bulb);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xffbe78, transparent: true, opacity: 0, depthWrite: false }));
    sprite.scale.set(3.2, 3.2, 1);
    sprite.position.y = LANTERN_Y;
    g.add(sprite);
    // The baked pools light every path; a few real lights pick out nearby objects.
    let light = null;
    if (lampIndex++ % 8 === 0) {
      light = new THREE.PointLight(0xffb45e, 0, 17, 1.6);
      light.position.y = LANTERN_Y;
      g.add(light);
    }
    g.position.set(x, gy, z);
    g.rotation.y = Math.atan2(x, z) % (Math.PI / 2);
    scene.add(g);
    S.lamps.push({ sprite, bulbMat, light, x, z, group: g });
    S.solids.push({ x, z, r: 0.3, minY: gy - 0.1, maxY: gy + 3.3 });
  }
}

function buildTrashCans(scene) {
  const canGeo = new THREE.CylinderGeometry(0.39, 0.35, 0.86, 16);
  const ringGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.055, 20);
  const lidGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.06, 20);
  const openingGeo = new THREE.CircleGeometry(0.23, 16);
  const ribGeo = new THREE.BoxGeometry(0.038, 0.79, 0.038);
  const spots = [[46, -20], [108, -24], [156, -20], [64, 44], [116, 46], [-16, -52], [136, 36], [-92, -16], [-168, -43], [-172, 16], [24, -84], [184, 60]];
  for (const [x, z] of spots) {
    const gy = visibleGroundHeight(x, z);
    const group = new THREE.Group();
    const can = new THREE.Mesh(canGeo, canMat);
    can.position.y = 0.43;
    can.castShadow = true;
    group.add(can);
    for (const y of [0.045, 0.86]) {
      const ring = new THREE.Mesh(ringGeo, iron);
      ring.position.y = y;
      group.add(ring);
    }
    const lid = new THREE.Mesh(lidGeo, canMat);
    lid.position.y = 0.925;
    group.add(lid);
    const opening = new THREE.Mesh(openingGeo, iron);
    opening.rotation.x = -Math.PI / 2;
    opening.position.y = 0.956;
    group.add(opening);
    const ribs = new THREE.InstancedMesh(ribGeo, iron, 16);
    const rib = new THREE.Object3D();
    for (let i = 0; i < ribs.count; i++) {
      const angle = i * Math.PI / 8;
      rib.position.set(Math.sin(angle) * 0.372, 0.45, Math.cos(angle) * 0.372);
      rib.rotation.y = angle;
      rib.updateMatrix();
      ribs.setMatrixAt(i, rib.matrix);
    }
    group.add(ribs);
    group.position.set(x, gy, z);
    scene.add(group);
    S.solids.push({ x, z, r: 0.5, minY: gy - 0.1, maxY: gy + 0.955 });
    S.platforms.push({ x, z, r: 0.4, y: gy + 0.955 });
    (S.trashCans = S.trashCans || []).push(new THREE.Vector3(x, gy, z));
  }
}

const BLANKETS = [
  // [x, z, color] on the open lawns
  [22, 56, 0xb84a4a], [36, 30, 0x4a6eb8], [-2, 66, 0xd9c84a],
  [168, 8, 0x7ab84a], [188, -45, 0xb87ab8], [-108, 69, 0xd97f3b],
];

function picnicBasket() {
  const group = new THREE.Group();
  const map = wickerTex();
  const wicker = new THREE.MeshStandardMaterial({ map, roughness: .92 });
  const binding = new THREE.MeshStandardMaterial({ color: 0xaa6c33, roughness: .83 });
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(.28, .225, .255, 24), wicker);
  shell.scale.z = .72;
  shell.position.y = .1275;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(.264, .288, .044, 24), wicker);
  lid.scale.z = .72;
  lid.position.y = .278;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.278, .014, 6, 24), binding);
  rim.rotation.x = Math.PI / 2;
  rim.scale.y = .72;
  rim.position.y = .255;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.185, .021, 7, 20, Math.PI), wicker);
  handle.position.y = .268;
  handle.scale.y = .88;
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(.052, .075, .026),
    new THREE.MeshStandardMaterial({ color: 0xc58f4d, roughness: .35, metalness: .5 }));
  clasp.position.set(0, .245, -.204);
  group.add(shell, lid, rim, handle, clasp);
  for (const mesh of group.children) mesh.castShadow = mesh.receiveShadow = true;
  return group;
}

function buildBlankets(scene) {
  const clothMap = picnicClothTex();
  const basketTemplate = picnicBasket();
  const clothHeight = (x, z) => visibleGroundHeight(x, z) + 0.02;
  BLANKETS.forEach(([x, z, color], i) => {
    const gy = visibleGroundHeight(x, z);
    const g = new THREE.Group();
    const size = 2.6, rotY = i * 0.7;
    // Drape the cloth over the rendered lawn instead of floating a flat card.
    const fabric = new THREE.PlaneGeometry(size, size, 16, 16);
    fabric.rotateX(-Math.PI / 2);
    fabric.rotateY(rotY);
    const pos = fabric.attributes.position;
    for (let j = 0; j < pos.count; j++)
      pos.setY(j, clothHeight(x + pos.getX(j), z + pos.getZ(j)) - gy);
    fabric.computeVertexNormals();
    const cloth = new THREE.Mesh(fabric,
      new THREE.MeshStandardMaterial({ color, map: clothMap, roughness: 1 }));
    cloth.name = 'picnic-cloth';
    cloth.receiveShadow = true;
    g.add(cloth);
    const support = { ...seatSupport({ x, z, y: clothHeight(x, z), rotY }, size, size), heightAt: clothHeight };
    S.platformSegments.push(support);
    const basket = basketTemplate.clone();
    basket.name = 'picnic-basket';
    basket.position.set(.36, clothHeight(x + .36, z - .86) - gy, -.86);
    basket.rotation.y = -1.15;
    g.add(basket);
    g.position.set(x, gy, z);
    scene.add(g);
    const seats = [-1, 1].map(side => {
      const dx = side * .98, dz = side < 0 ? -.59 : .59;
      return registerSeat({ x: x + dx, y: clothHeight(x + dx, z + dz), z: z + dz,
        rotY: Math.atan2(-dx, -dz), kind: 'blanket', width: .55, depth: .55 });
    });
    S.blankets.push({
      x, z, gy, index: i, mesh:g, seats, support,
      lookingAway: false, gazeTimer: 2 + Math.random() * 4,
      foodTaken: false, clothHeight,
    });
  });
}

function buildPretzelCart(scene) {
  const x = 128, z = 56, gy = visibleGroundHeight(x, z);
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xc8c2b2, roughness: 0.5, metalness: 0.4 }));
  body.position.y = 0.95; body.castShadow = true; g.add(body);
  for (const [wx, wz] of [[-0.8, 0.55], [0.8, 0.55], [-0.8, -0.55], [0.8, -0.55]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0x333333 }));
    wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.28, wz); g.add(wheel);
  }
  // glass case with pretzel twists (torus knots read as pretzels at this scale)
  const caseM = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.9),
    new THREE.MeshStandardMaterial({ color: 0xbfd4da, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45 }));
  caseM.position.y = 1.8; g.add(caseM);
  const pretzelMat = new THREE.MeshStandardMaterial({ color: 0xa06a28, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.TorusKnotGeometry(0.13, 0.05, 32, 6), pretzelMat);
    p.position.set(-0.5 + i * 0.5, 1.8, 0); p.castShadow = true; g.add(p);
  }
  // umbrella
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), iron);
  pole.position.y = 2.2; g.add(pole);
  const umb = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.6, 10),
    new THREE.MeshStandardMaterial({ color: 0xb84a3a, roughness: 0.9 }));
  umb.position.y = 3.3; umb.castShadow = true; g.add(umb);
  // sign
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = '#f2ead2'; c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#8a3a28'; c.font = 'bold 30px monospace'; c.textAlign = 'center';
  c.fillText('PRETZELS', 128, 42);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(0, 1.35, 0.63); g.add(sign);
  g.position.set(x, gy, z);
  g.rotation.y = -0.5;
  g.name = 'pretzel-cart';
  scene.add(g);
  S.solidBoxes.push({ minX: x - 1.2, maxX: x + 1.2, minZ: z - 0.8, maxZ: z + 0.8, minY: gy - 0.1, maxY: gy + 1.55 });
  S.platformBoxes.push({ minX: x - 1.0, maxX: x + 1.0, minZ: z - 0.55, maxZ: z + 0.55, y: gy + 1.55 });
  S.pretzelCart = new THREE.Vector3(x, gy, z);
}

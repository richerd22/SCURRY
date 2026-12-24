// The Public Garden Swan Boat, built from code to photographed proportions.
// Every fixed part shares one vertex-coloured mesh, and the whole fleet shares
// its geometry, so a boat costs a handful of draw calls. docs/GARDEN-PHOTO-RATIOS.md
// lists the photographs and measured ratios; they are ratios, not a survey.
// Local axes: bow at -z, stern at +z, waterline near y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SWAN_SEATS, SWAN_DECK_Y, SWAN_SEAT_Y, SWAN_OPERATOR } from './swan-passengers.js';

const GREEN = 0x1f6a4c, RED = 0xb5342a, SEAT_RED = 0xa93529, SLAT = 0x9a6a3c,
  PLANK = [0x6d5a47, 0x776350, 0x645241], WHITE = 0xf3f2ec, FEATHER = 0xe2e2dc,
  BRASS = 0xc9a34a, BLACK = 0x17181a, POLE = 0xb79c6b, NAVY = 0x2b3a66;

function tinted(geometry, hex) {
  const g = geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = g.attributes.position.count, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

// Collects tinted parts; named parts keep their index range so QA can find
// each bench and the swan inside the merged, actually rendered mesh.
function builder() {
  const parts = [], names = [];
  const add = (g, hex, name) => { parts.push(tinted(g, hex)); names.push(name); return g; };
  return {
    add,
    box(w, h, d, hex, x, y, z, name, rx = 0) {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx) g.rotateX(rx);
      return add(g.translate(x, y, z), hex, name);
    },
    rod(a, b, r, hex, name, sides = 5) {
      const from = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(from), len = dir.length();
      const g = new THREE.CylinderGeometry(r, r, len, sides);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
      return add(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex, name);
    },
    ball(r, sx, sy, sz, hex, x, y, z, name, rx = 0, rz = 0, w = 12, h = 9) {
      const g = new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz);
      if (rx) g.rotateX(rx);
      if (rz) g.rotateZ(rz);
      return add(g.translate(x, y, z), hex, name);
    },
    merge() {
      const ranges = {};
      let start = 0;
      parts.forEach((g, i) => {
        const count = g.index.count;
        if (names[i]) (ranges[names[i]] ||= []).push({ start, count });
        start += count;
      });
      const g = mergeGeometries(parts);
      g.userData.parts = ranges;
      parts.forEach(p => p.dispose());
      return g;
    },
  };
}

// One of the two pontoons: a long canoe whose ends sweep up to a point.
const TIP = 4.5, BEAM = .62, PONTOON_X = .98;
const beamAt = t => BEAM * Math.max(.03, 1 - Math.abs(t) ** 5);
const sheerAt = t => .27 + .34 * Math.abs(t) ** 6;
const keelAt = t => -.2 + .62 * Math.abs(t) ** 6;
function loft(cx, section) {
  const N = 26, pos = [], idx = [];
  let ring = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N * 2 - 1, pts = section(t);
    ring = pts.length;
    for (const [x, y] of pts) pos.push(cx + x, y, t * TIP);
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < ring; k++) {
    const a = i * ring + k, b = i * ring + (k + 1) % ring, c = a + ring, d = b + ring;
    idx.push(a, b, c, b, d, c);
  }
  // blunt end caps, so no camera angle looks into the hull
  for (let k = 1; k < ring - 1; k++) {
    idx.push(0, k + 1, k);
    idx.push(N * ring, N * ring + k, N * ring + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function flag(b, x, y, z) {
  // hangs from its pole: canton at the top, five stripes below it
  for (let i = 0; i < 5; i++) b.box(.012, .3, .055, i % 2 ? WHITE : RED, x, y - .21, z + .035 + i * .055);
  b.box(.016, .13, .15, NAVY, x, y - .115, z + .085);
}

function buildSwan(b) {
  // Faces the bow with its breast against the last bench. The operator sits
  // behind the neck, in the hollow between the two raised wings.
  const y = SWAN_DECK_Y, z = 3.05;
  b.ball(.5, 1.24, 1.08, 1.5, WHITE, 0, y + .54, z + .06, 'swan', .1, 0, 16, 12);
  b.ball(.46, 1.1, 1.2, .95, WHITE, 0, y + .62, z - .34, 'swan', 0, 0, 14, 10);
  for (const sx of [-1, 1]) {
    b.ball(.5, .3, .9, 1.56, WHITE, sx * .54, y + .7, z + .22, 'swan', -.2, -sx * .16);
    b.ball(.5, .2, .6, 1.24, FEATHER, sx * .65, y + .62, z + .34, 'swan', -.26, -sx * .16);
    b.ball(.3, .28, .55, 1.3, WHITE, sx * .42, y + .86, z + .84, 'swan', -.42, -sx * .1);
  }
  const curve = new THREE.CatmullRomCurve3([
    [0, y + .72, z - .5], [0, y + .98, z - .74], [0, y + 1.22, z - .66], [0, y + 1.43, z - .5],
    [0, y + 1.565, z - .58], [0, y + 1.5, z - .78],
  ].map(p => new THREE.Vector3(...p)));
  const rings = 22, sides = 9;
  const neck = new THREE.TubeGeometry(curve, rings, 1, sides), p = neck.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, centre = curve.getPointAt(t), r = .24 - .145 * Math.min(1, t * 1.7);
    for (let k = 0; k <= sides; k++) {
      const j = i * (sides + 1) + k;
      v.fromBufferAttribute(p, j).sub(centre).multiplyScalar(r).add(centre);
      p.setXYZ(j, v.x, v.y, v.z);
    }
  }
  b.add(neck, WHITE, 'swan');
  b.ball(.125, .84, .86, 1.3, WHITE, 0, y + 1.49, z - .83, 'swan', .25);
  b.ball(.075, .9, .8, .8, BLACK, 0, y + 1.47, z - .95, 'swan');
  const beak = new THREE.ConeGeometry(.06, .27, 7);
  beak.rotateX(-Math.PI / 2 - .5);
  b.add(beak.translate(0, y + 1.41, z - 1.07), RED, 'swan');
}

let shared = null;
function fleetGeometry() {
  if (shared) return shared;
  const b = builder();
  for (const cx of [-PONTOON_X, PONTOON_X]) {
    b.add(loft(cx, t => {
      const w = beamAt(t), top = sheerAt(t), keel = keelAt(t);
      return [[-w, top], [-w * .94, (top + keel) / 2], [-w * .6, keel], [w * .6, keel], [w * .94, (top + keel) / 2], [w, top]];
    }), GREEN, 'hull');
    b.add(loft(cx, t => {
      const w = beamAt(t) + .03, top = sheerAt(t);
      return [[-w, top + .05], [-w, top - .035], [w, top - .035], [w, top + .05]];
    }), RED, 'trim');
    // the bent-wood bumpers that carry on past each pontoon tip
    for (const s of [-1, 1]) for (const k of [-1, 1]) b.rod([cx + k * .05, .6, s * 4.4], [cx, .75, s * 4.78], .018, POLE);
  }
  for (let i = 0; i < 15; i++) b.box(3.02, .06, .43, PLANK[i % 3], 0, SWAN_DECK_Y - .03, -3.42 + i * .44, 'deck');
  b.box(2.5, .06, .8, RED, 0, SWAN_DECK_Y - .03, 3.55, 'deck');
  for (const sx of [-1, 1]) b.box(.07, .1, 6.6, RED, sx * 1.53, SWAN_DECK_Y - .02, -.34, 'trim');
  for (let row = 0; row < 5; row++) {
    const z = SWAN_SEATS[row * 4].z;
    b.box(2.86, .05, .46, SEAT_RED, 0, SWAN_SEAT_Y - .025, z, 'seat');
    for (let k = 0; k < 3; k++) b.box(2.86, .1, .035, SLAT, 0, SWAN_SEAT_Y + .17 + k * .14, z + .27 + k * .025, 'back', .17);
    for (const x of [-1.4, 0, 1.4]) {
      b.box(.045, SWAN_SEAT_Y - SWAN_DECK_Y, .045, SEAT_RED, x, (SWAN_SEAT_Y + SWAN_DECK_Y) / 2, z - .2);
      b.box(.045, SWAN_SEAT_Y - SWAN_DECK_Y + .52, .045, SEAT_RED, x, (SWAN_SEAT_Y + SWAN_DECK_Y + .52) / 2, z + .27, null, .1);
    }
    for (const x of [-1.4, 1.4]) b.box(.045, .045, .46, SEAT_RED, x, SWAN_SEAT_Y + .2, z);
  }
  // bow notice frame, brass posts and the two flags
  for (const x of [-1.1, 1.1]) b.box(.07, .8, .07, RED, x, SWAN_DECK_Y + .4, -3.36);
  b.box(2.27, .08, .07, RED, 0, SWAN_DECK_Y + .8, -3.36);
  b.box(.62, .13, .03, WHITE, 0, SWAN_DECK_Y + .69, -3.36);
  for (const [x, z] of [[-1.3, -3.1], [1.3, 2.52]]) {
    b.rod([x, SWAN_DECK_Y, z], [x, SWAN_DECK_Y + 1.74, z], .026, BRASS);
    b.ball(.045, 1, 1, 1, BRASS, x, SWAN_DECK_Y + 1.76, z, null, 0, 0, 7, 5);
  }
  for (const z of [-3.62, 4.1]) {
    b.rod([1.05, SWAN_DECK_Y - .12, z], [1.05, SWAN_DECK_Y + 1.15, z], .022, RED);
    flag(b, 1.05, SWAN_DECK_Y + 1.14, z);
  }
  buildSwan(b);
  // operator's seat post, kept with the hull so the turning body stays light
  b.box(.42, .07, .34, SLAT, 0, SWAN_OPERATOR.y + 1.13, SWAN_OPERATOR.z + .02);
  b.box(.09, SWAN_OPERATOR.y + 1.1 - SWAN_DECK_Y, .09, SEAT_RED, 0, (SWAN_OPERATOR.y + 1.1 + SWAN_DECK_Y) / 2, SWAN_OPERATOR.z + .04);

  // a seated rider: shoulders and lap take the clothing tint, shins stay dark
  const r = builder();
  r.ball(1, .215, .31, .15, 0xffffff, 0, .3, .05, null, 0, 0, 8, 6);
  r.box(.3, .15, .4, 0xb9b9c4, 0, .09, -.14);
  r.box(.26, .34, .12, 0x6a6a74, 0, -.17, -.29);

  const o = builder();
  o.box(.44, .52, .27, 0xe8e6dd, 0, 1.45, .02);
  for (const sx of [-1, 1]) {
    o.box(.11, .13, .44, 0xb88b69, sx * .25, 1.42, -.2, null, .25);
    o.box(.15, .15, .42, 0x26314a, sx * .13, 1.22, -.16, null, -.2);
  }
  o.ball(.135, 1, 1.1, 1, 0xb88b69, 0, 1.84, -.03, null, 0, 0, 10, 8);
  o.ball(.145, 1, .62, 1.05, 0x22355c, 0, 1.92, -.02, null, 0, 0, 10, 6);
  o.box(.2, .025, .15, 0x22355c, 0, 1.9, -.19);
  shared = {
    body: b.merge(), rider: r.merge(), operator: o.merge(),
    head: new THREE.SphereGeometry(1, 8, 6),
    foot: tinted(new THREE.BoxGeometry(.13, .1, .28), 0x2a2420),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .68 }),
    cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    skin: new THREE.MeshStandardMaterial({ roughness: .95 }),
  };
  return shared;
}

// Drawn as an instance of one, so every painted part of a boat runs the same
// shader as its riders and a phone compiles that once.
const UNDYED = new THREE.Color(1, 1, 1), HOME = new THREE.Matrix4();
function painted(geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  mesh.setMatrixAt(0, HOME); mesh.setColorAt(0, UNDYED);
  return mesh;
}

const CLOTHES = [0x456d81, 0x907153, 0x7d4a4a, 0x69745c, 0xb18a5e, 0x54706d, 0x686178, 0x953f34, 0x426287, 0x7c716a];
const SKINS = [0xd7ae88, 0x8c5e42, 0xf0c7a2, 0xbd9275, 0x754a35];

export function createSwanBoat(variant = 0) {
  const f = fleetGeometry(), g = new THREE.Group();
  const body = painted(f.body, f.paint);
  body.castShadow = body.receiveShadow = true;
  body.userData.scurrySwanBody = true;
  const riders = new THREE.InstancedMesh(f.rider, f.cloth, SWAN_SEATS.length);
  const heads = new THREE.InstancedMesh(f.head, f.skin, SWAN_SEATS.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  SWAN_SEATS.forEach((seat, i) => {
    const k = i * 7 + variant * 3, tall = .94 + (k * 5 % 7) * .02;
    o.position.set(seat.x, SWAN_SEAT_Y, seat.z); o.scale.set(1, tall, 1); o.updateMatrix();
    riders.setMatrixAt(i, o.matrix); riders.setColorAt(i, c.set(CLOTHES[k % CLOTHES.length]));
    o.position.y = SWAN_SEAT_Y + .74 * tall; o.position.z = seat.z + .02;
    o.scale.set(.125, .15, .13); o.updateMatrix();
    heads.setMatrixAt(i, o.matrix); heads.setColorAt(i, c.set(SKINS[(k + (k >> 2)) % SKINS.length]));
  });
  riders.userData.scurrySwanPassengerTorso = true;
  heads.userData.scurrySwanPassengerHead = true;
  // swan-ride.js turns this group when the operator looks round
  const operator = new THREE.Group();
  operator.position.set(0, SWAN_OPERATOR.y, SWAN_OPERATOR.z);
  operator.add(painted(f.operator, f.cloth));
  operator.userData.pedalFeet = [-.13, .13].map(x => {
    const foot = painted(f.foot, f.cloth);
    foot.position.set(x, .94, -.22);
    foot.userData.scurrySwanPedalFoot = true;
    operator.add(foot);
    return foot;
  });
  g.add(body, riders, heads, operator);
  g.userData.operator = operator;
  return g;
}

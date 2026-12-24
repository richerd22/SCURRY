// Bronze figures for the monuments, modelled in code from lofted sections:
// limbs are swept tubes, robes and torsos are stacked ellipses with folds.
// Every figure is one merged geometry, about 1.75 m tall, feet at y = 0,
// facing +z. Callers scale, place and merge them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (p) => new THREE.Vector3(p[0], p[1], p[2]);

function skin(rings, seg) {
  const pos = [], idx = [];
  for (const ring of rings) for (const p of ring) pos.push(p.x, p.y, p.z);
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) {
    const a = r * seg + i, b = r * seg + (i + 1) % seg;
    idx.push(a, b, a + seg, b, b + seg, a + seg);
  }
  for (const end of [0, rings.length - 1]) {
    const centre = rings[end].reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(seg);
    const c = pos.length / 3;
    pos.push(centre.x, centre.y, centre.z);
    for (let i = 0; i < seg; i++) {
      const a = end * seg + i, b = end * seg + (i + 1) % seg;
      if (end) idx.push(a, b, c); else idx.push(b, a, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// path: [x, y, z, radius] stations; flat squashes the section sideways
function tube(path, seg = 7, flat = 1) {
  const at = path.map(V), side = new THREE.Vector3(), over = new THREE.Vector3();
  return skin(at.map((p, i) => {
    const t = at[Math.min(at.length - 1, i + 1)].clone().sub(at[Math.max(0, i - 1)]).normalize();
    side.crossVectors(Math.abs(t.z) < .8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), t).normalize();
    over.crossVectors(t, side);
    return Array.from({ length: seg }, (_, k) => {
      const a = k / seg * Math.PI * 2;
      return p.clone().addScaledVector(side, Math.cos(a) * path[i][3])
        .addScaledVector(over, Math.sin(a) * path[i][3] * flat);
    });
  }), seg);
}

// path: [x, y, z, half width, half depth] stations bending only up/down and
// fore/aft, so a horse's sections stay square to its spine and legs
function spine(path, seg = 12) {
  const at = path.map(V), side = new THREE.Vector3(1, 0, 0), over = new THREE.Vector3();
  return skin(at.map((p, i) => {
    const t = at[Math.min(at.length - 1, i + 1)].clone().sub(at[Math.max(0, i - 1)]).setX(0).normalize();
    over.crossVectors(t, side);
    return Array.from({ length: seg }, (_, k) => {
      const a = k / seg * Math.PI * 2;
      return p.clone().addScaledVector(side, Math.cos(a) * path[i][3]).addScaledVector(over, Math.sin(a) * path[i][4]);
    });
  }), seg);
}

// rows: [y, half width, half depth, centre z, fold depth]
function loft(rows, seg = 12, folds = 0) {
  return skin(rows.map(([y, rx, rz, cz = 0, fold = 0]) =>
    Array.from({ length: seg }, (_, k) => {
      const a = -k / seg * Math.PI * 2, r = 1 + fold * Math.cos(a * folds);
      return new THREE.Vector3(Math.cos(a) * rx * r, y, cz + Math.sin(a) * rz * r);
    })), seg);
}

function blob(x, y, z, rx, ry, rz, w = 9, h = 7) {
  const geo = new THREE.SphereGeometry(1, w, h);
  geo.deleteAttribute('uv');
  return geo.scale(rx, ry, rz).translate(x, y, z);
}
function block(w, h, d, x, y, z, rx = 0, rz = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.deleteAttribute('uv');
  return geo.rotateX(rx).rotateZ(rz).translate(x, y, z);
}

function head(y, z, style, tilt = 0) {
  const parts = [
    tube([[0, y - .24, z - .015, .062], [0, y - .1, z, .052]], 7),
    blob(0, y, z, .078, .112, .096), blob(0, y - .05, z + .025, .058, .062, .07, 7, 5),
    tube([[0, y + .025, z + .088, .009], [0, y - .02, z + .112, .017], [0, y - .032, z + .092, .012]], 5),
    tube([[-.05, y + .032, z + .083, .011], [0, y + .03, z + .096, .012], [.05, y + .032, z + .083, .011]], 5),
  ];
  if (style === 'bun') parts.push(blob(0, y + .035, z - .02, .093, .105, .1), blob(0, y + .01, z - .125, .05, .05, .045, 7, 5));
  if (style === 'curls') parts.push(blob(0, y + .045, z - .02, .098, .098, .103));
  if (style === 'beard') parts.push(blob(0, y + .045, z - .025, .1, .1, .103), blob(0, y - .1, z + .055, .062, .095, .05, 7, 5));
  if (style === 'crown') {
    parts.push(blob(0, y + .035, z - .025, .094, .105, .1), blob(0, y + .01, z - .13, .05, .05, .045, 7, 5));
    for (let i = 0; i < 13; i++) { // the thirteen stars, as points of a diadem
      const a = i / 13 * Math.PI * 2;
      parts.push(block(.018, .07, .018, Math.sin(a) * .09, y + .125, z - .01 + Math.cos(a) * .096));
    }
  }
  if (style === 'kepi') parts.push(loft([[y + .035, .1, .112, z - .005], [y + .12, .09, .098, z + .005], [y + .135, .07, .078, z + .02]], 10),
    block(.13, .012, .075, 0, y + .042, z + .125, .3));
  if (style === 'sailor') parts.push(loft([[y + .05, .092, .102, z - .01], [y + .09, .1, .11, z - .01], [y + .115, .135, .145, z - .01], [y + .14, .115, .125, z - .01]], 12));
  const out = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
  if (tilt) out.translate(0, -y + .1, -z).rotateX(tilt).translate(0, y - .1, z);
  return [out];
}

// from the shoulder, through [elbow, wrist], ending in a hand
function arm(sideSign, y, joints, sleeve = 1) {
  const [e, w] = joints, s = [sideSign * .185, y, -.01];
  const d = V(w).sub(V(e)).normalize();
  return [
    // the shoulder starts inside the chest, so the two read as one body
    tube([[sideSign * .07, y + .035, -.01, .05], [sideSign * .14, y + .022, -.01, .066 * sleeve], [...s, .064 * sleeve], [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2, (s[2] + e[2]) / 2, .056 * sleeve], [...e, .046 * sleeve],
      [(e[0] + w[0]) / 2, (e[1] + w[1]) / 2, (e[2] + w[2]) / 2, .043 * sleeve], [...w, .03]], 7),
    blob(w[0] + d.x * .05, w[1] + d.y * .05, w[2] + d.z * .05, .036, .042, .036, 6, 5),
  ];
}
const leg = (x, stations) => stations.length && [
  tube(stations.map(([dx, y, z, r]) => [x + dx, y, z, r]), 8),
  tube([[x, .05, -.05, .05], [x, .045, .06, .048], [x + Math.sign(x) * .015, .03, .17, .03]], 7, .8),
];
const TORSO = [[.93, .165, .125], [1.03, .145, .11], [1.16, .165, .125, .01], [1.3, .188, .13, .012], [1.4, .18, .108], [1.455, .13, .085, -.008], [1.5, .07, .062, -.01]];
const ROBE = [[0, .28, .26, .02, .13], [.12, .24, .22, .02, .15], [.5, .205, .18, .02, .12], [.8, .195, .155, .01, .07], [.95, .17, .135, 0, .03], [1.03, .145, .115]];
const sash = (dir = 1) => tube([[dir * .16, 1.46, -.05, .05], [dir * .12, 1.42, .09, .05], [0, 1.24, .14, .06], [-dir * .13, 1.03, .12, .065],
  [-dir * .2, .82, .05, .06], [-dir * .21, .45, .02, .045]], 7, .7);

const FIGURES = {
  // a robed woman holding out an olive branch
  peace: () => [loft(ROBE, 40, 10), loft(TORSO, 12), sash(-1), ...head(1.64, .015, 'bun'),
    ...arm(1, 1.42, [[.32, 1.2, .1], [.36, 1.4, .3]]), ...arm(-1, 1.42, [[-.27, 1.16, .02], [-.16, 1.02, .19]]),
    tube([[.36, 1.38, .33, .009], [.38, 1.55, .37, .009], [.36, 1.72, .36, .006]], 5),
    ...[0, 1, 2, 3, 4, 5].map(i => blob(.37 + (i % 2 ? .045 : -.045), 1.5 + i * .037, .365, .04, .014, .02, 6, 4))],
  // bell-bottomed trousers, neckerchief, cutlass grounded at his side
  sailor: () => [...leg(-.1, [[0, .04, 0, .105], [0, .2, 0, .085], [0, .5, .02, .078], [0, .8, .01, .098], [.03, .95, 0, .11]]),
    ...leg(.12, [[0, .04, .05, .105], [0, .2, .05, .085], [0, .5, .05, .078], [-.01, .8, .02, .098], [-.04, .95, 0, .11]]),
    loft([[.84, .18, .135], ...TORSO.slice(1)], 12), block(.27, .2, .03, 0, 1.36, -.125, -.1), tube([[-.09, 1.45, .08, .02], [0, 1.31, .15, .03], [0, 1.16, .15, .014]], 6),
    tube([[.09, 1.45, .08, .02], [0, 1.31, .15, .03]], 6), ...head(1.64, .015, 'sailor'),
    ...arm(1, 1.42, [[.3, 1.17, .03], [.29, .93, .19]], 1.12), ...arm(-1, 1.42, [[-.33, 1.2, -.02], [-.2, 1.0, .05]], 1.12),
    tube([[.29, .95, .22, .02], [.29, .84, .22, .014]], 6), blob(.29, .86, .24, .045, .035, .05, 7, 5), tube([[.29, .84, .22, .02], [.31, .4, .22, .02], [.33, .03, .19, .01]], 5, .3)],
  // the Muse writes in an open tablet, looking up
  history: () => [loft(ROBE, 36, 9), loft(TORSO, 12), sash(1), ...head(1.64, .015, 'bun', -.28),
    ...arm(-1, 1.42, [[-.27, 1.17, .05], [-.13, 1.13, .26]]), ...arm(1, 1.42, [[.3, 1.18, .06], [.12, 1.24, .27]]),
    block(.26, .34, .025, -.06, 1.2, .33, -1.1), block(.29, .37, .012, -.06, 1.187, .325, -1.1), tube([[.1, 1.23, .33, .007], [.13, 1.36, .28, .008]], 5)],
  // greatcoat and cape, both hands on a grounded rifle
  soldier: () => [...leg(-.1, [[0, .04, 0, .07], [0, .3, -.01, .075], [0, .6, .01, .085]]), ...leg(.1, [[0, .04, .06, .07], [0, .3, .04, .075], [0, .6, .02, .085]]),
    loft([[.42, .27, .23, .01, .05], [.7, .225, .185, .01, .03], [.95, .17, .14], [1.03, .158, .125], ...TORSO.slice(2)], 32, 8),
    loft([[1.08, .275, .19, -.01, .03], [1.28, .25, .165, -.01, .02], [1.44, .17, .115, -.01], [1.49, .09, .08]], 28, 7), loft([[.995, .172, .14], [1.05, .168, .136]], 12),
    ...head(1.64, .015, 'kepi'), ...arm(1, 1.4, [[.29, 1.17, .13], [.07, 1.13, .27]], 1.12), ...arm(-1, 1.4, [[-.29, 1.13, .12], [-.03, 1.03, .28]], 1.12),
    tube([[.03, .02, .3, .034], [.03, .3, .3, .026], [.03, .75, .3, .022], [.02, 1.5, .28, .013]], 6)],
  // America: diadem of thirteen stars, flag in her left hand, sword and wreath in her right
  america: () => [loft(ROBE, 40, 10), loft(TORSO, 12), sash(1), ...head(1.64, .015, 'crown'),
    ...arm(1, 1.42, [[.33, 1.24, .03], [.36, 1.42, .16]]), ...arm(-1, 1.42, [[-.3, 1.16, .02], [-.27, .95, .17]]),
    tube([[.36, .02, .2, .016], [.36, 2.32, .2, .014]], 6), blob(.36, 2.34, .2, .035, .045, .035, 7, 5),
    // the flag hangs in heavy folds down the staff
    loft([[1.02, .06, .05, .13, .25], [1.4, .1, .085, .11, .28], [1.9, .085, .1, .13, .25], [2.27, .02, .05, .18]], 24, 6).translate(.4, 0, 0),
    tube([[-.27, .98, .2, .018], [-.27, .86, .2, .014]], 6), block(.13, .022, .03, -.27, .87, .2), tube([[-.27, .86, .2, .02], [-.27, .04, .2, .008]], 5, .4),
    (() => { const g = new THREE.TorusGeometry(.085, .02, 5, 12); g.deleteAttribute('uv'); return g.translate(-.27, .8, .235); })()],
};

// Seated at the fountain: bare shoulders, a heavy cloth over the lap.
function seated(style, attribute) {
  const y = .52, man = style === 'beard' || style === 'curls', up = (g) => g.translate(0, y - .9, -.02);
  return [
    ...[loft(TORSO.map(([ty, rx, rz, cz]) => man ? [ty, rx * 1.1, rz * 1.12, cz] : [ty, rx, rz, cz]), 12), ...head(1.64, .015, style),
      ...arm(1, 1.42, attribute === 'trident' ? [[.34, 1.25, .1], [.37, 1.33, .33]] : [[.33, 1.2, -.06], [.36, .98, -.14]]),
      ...arm(-1, 1.42, attribute === 'shell' ? [[-.29, 1.2, .1], [-.1, 1.27, .28]] : [[-.27, 1.17, .08], [-.17, 1.02, .3]])].map(up),
    blob(0, y + .04, .02, .22, .14, .2),
    ...[-.1, .1].flatMap(x => [
      tube([[x, y + .06, .04, .11], [x * 1.25, y + .09, .3, .095], [x * 1.35, y + .04, .5, .08], [x * 1.3, y - .2, .52, .065], [x * 1.25, .1, .48, .045]], 8),
      tube([[x * 1.25, .06, .46, .045], [x * 1.4, .03, .64, .028]], 6, .8)]),
    // cloth across the thighs, falling between the shins
    loft([[.14, .16, .035, .5, .2], [.4, .19, .06, .53, .15], [y + .1, .23, .12, .42, .08], [y + .17, .2, .1, .3, .05]], 28, 7),
    ...(attribute === 'trident' ? [tube([[.37, .02, .36, .014], [.37, 1.42, .3, .013]], 6), block(.2, .02, .02, .37, 1.42, .3),
      ...[-.09, 0, .09].map(x => tube([[.37 + x, 1.41, .3, .012], [.37 + x, 1.6, .29, .004]], 5))] : []),
    ...(attribute === 'shell' ? [blob(-.07, y + .42, .3, .1, .05, .08, 9, 5)] : []),
  ];
}
Object.assign(FIGURES, {
  neptune: () => seated('beard', 'trident'), amphitrite: () => seated('bun', 'shell'),
  acis: () => seated('curls'), galatea: () => seated('bun'),
});
// Washington after Thomas Ball: bicorne and epaulettes, sword at his left side,
// the horse collected, right foreleg lifted. Withers at 1.6, facing +z.
function washington() {
  const seat = g => g.translate(0, .6, -.12), hoof = (x, z) => [[x, .16, z, .052, .056], [x, .09, z + .045, .046, .05], [x, .06, z + .06, .068, .08], [x, 0, z + .075, .076, .098]];
  const fore = [[.15, 1.16, .56, .12, .19], [.16, .92, .58, .088, .115], [.16, .75, .585, .06, .075], [.16, .64, .59, .064, .072], [.16, .5, .58, .043, .05], [.16, .24, .575, .038, .046], ...hoof(.16, .58)];
  const lifted = [[-.15, 1.17, .56, .12, .19], [-.16, 1.06, .78, .09, .115], [-.16, 1.05, .98, .064, .078], [-.16, 1.0, 1.07, .062, .07], [-.16, .86, 1.05, .044, .052], [-.16, .66, .96, .039, .046],
    [-.16, .57, .93, .052, .056], [-.16, .52, .97, .046, .05], [-.16, .49, .99, .068, .08], [-.16, .43, 1.01, .075, .096]];
  const hind = (x, dz) => [[x * .9, 1.22, -.7, .16, .27], [x, 1.0, -.66 + dz * .35, .125, .21], [x, .8, -.78 + dz * .7, .082, .125], [x, .63, -.93 + dz, .058, .082], [x, .5, -.91 + dz, .045, .055], [x, .25, -.86 + dz, .04, .047], ...hoof(x, -.85 + dz)];
  const crest = [[1.62, .6], [1.76, .69], [1.89, .77], [2.0, .84], [2.09, .91], [2.15, .98]];
  return [
    spine([[0, 1.28, -1.0, .1, .13], [0, 1.27, -.93, .23, .25], [0, 1.25, -.72, .31, .32], [0, 1.2, -.36, .3, .3], [0, 1.16, 0, .32, .33], [0, 1.18, .34, .3, .34], [0, 1.22, .6, .26, .33], [0, 1.25, .78, .18, .25], [0, 1.26, .87, .07, .12]], 16),
    spine([[0, 1.25, .46, .19, .34], [0, 1.46, .66, .16, .27], [0, 1.68, .83, .125, .205], [0, 1.88, .95, .1, .155], [0, 2.02, 1.02, .085, .125], [0, 2.1, 1.09, .06, .08]], 14),
    // head carried in, cheek, tapering muzzle, nostril and lip
    spine([[0, 2.17, 1.03, .055, .07], [0, 2.07, 1.09, .092, .125], [0, 1.93, 1.15, .088, .135], [0, 1.79, 1.22, .064, .092], [0, 1.66, 1.28, .056, .072], [0, 1.59, 1.315, .05, .06], [0, 1.56, 1.33, .03, .035]], 12),
    ...[-1, 1].flatMap(s => [tube([[s * .05, 2.14, 1.03, .034], [s * .065, 2.23, 1.035, .036], [s * .06, 2.34, 1.06, .006]], 6, .6), blob(s * .083, 2.02, 1.16, .018, .024, .03, 6, 5), blob(s * .035, 1.63, 1.34, .016, .02, .018, 6, 4)]),
    // mane falling in locks to the right, forelock between the ears
    ...crest.flatMap(([y, z], i) => [tube([[.02, y + .015, z, .035], [-.09, y - .03, z + .02, .05], [-.135 + i * .006, y - .17, z + .06, .038], [-.13 + i * .006, y - .27, z + .05, .008]], 6, .6)]),
    tube([[0, 1.55, .5, .02], [0, 1.7, .635, .045], [0, 1.95, .79, .045], [0, 2.14, .96, .04], [0, 2.17, 1.07, .035], [0, 2.02, 1.21, .012]], 6),
    spine(fore, 9), spine(lifted, 9), spine(hind(.17, -.04), 9), spine(hind(-.17, .26), 9),
    ...[[0, 0], [-.05, .05], [.05, .03]].map(([x, d]) => tube([[x * .3, 1.4, -.94, .05], [x, 1.33, -1.1 - d * .3, .07], [x * 1.4, 1.0, -1.2 - d, .075], [x * 1.6, .68, -1.27 - d, .06], [x, .4 + d, -1.36 - d, .012]], 7)),
    // housing under the saddle, girth, breast strap, noseband and cheek straps, reins
    spine([[0, 1.31, -.52, .325, .2], [0, 1.3, -.5, .345, .235], [0, 1.29, .18, .345, .235], [0, 1.29, .2, .325, .2]], 16),
    spine([[0, 1.165, .02, .33, .34], [0, 1.165, .03, .337, .347], [0, 1.165, .1, .337, .347], [0, 1.165, .11, .325, .335]], 16),
    spine([[0, 1.72, 1.255, .055, .07], [0, 1.72, 1.255, .066, .09], [0, 1.695, 1.267, .066, .088], [0, 1.695, 1.267, .055, .07]], 10),
    ...[-1, 1].flatMap(s => [tube([[s * .06, 1.7, 1.24, .009], [s * .15, 1.62, .8, .009], [s * .1, 1.72, .22, .009]], 4), tube([[s * .06, 1.7, 1.25, .011], [s * .092, 2.0, 1.1, .011]], 4),
      tube([[s * .3, 1.42, .36, .016], [s * .25, 1.34, .66, .016], [s * .06, 1.26, .9, .016]], 5),
      // breeches, tall boots with a turned cuff, stirrup
      tube([[s * .08, 1.55, -.16, .12], [s * .26, 1.5, -.02, .115], [s * .36, 1.34, .15, .092], [s * .375, 1.2, .16, .075]], 9),
      tube([[s * .375, 1.26, .165, .088], [s * .378, 1.2, .162, .088], [s * .378, 1.17, .16, .068], [s * .38, .98, .11, .068], [s * .38, .8, .08, .046], [s * .38, .71, .08, .05]], 9),
      tube([[s * .38, .72, .03, .045], [s * .385, .71, .14, .048], [s * .395, .7, .26, .032]], 7, .8), block(.12, .014, .06, s * .385, .665, .14),
      ...[-.055, .055].map(d => tube([[s * .385 + d, .67, .14, .008], [s * .385, .83, .13, .008]], 4)),
      // coat tails over the saddle, epaulettes with their fringe
      tube([[s * .1, 1.62, -.24, .1], [s * .2, 1.55, -.4, .1], [s * .3, 1.36, -.5, .08], [s * .33, 1.2, -.53, .03]], 8, .6),
    ]),
    ...[loft([[.92, .19, .15], ...TORSO.slice(1).map(([y, a, b, c]) => [y, a * 1.12, b * 1.12, c])], 14),
      ...arm(1, 1.42, [[.33, 1.17, -.02], [.13, 1.12, .27]], 1.15), ...arm(-1, 1.42, [[-.34, 1.18, -.02], [-.18, 1.08, .24]], 1.15),
      ...head(1.66, .02, 'plain'), tube([[0, 1.5, .02, .072], [0, 1.545, .025, .066]], 9), tube([[0, 1.5, .1, .03], [0, 1.42, .14, .035], [0, 1.34, .155, .012]], 6),
      blob(0, 1.63, -.095, .04, .075, .04, 7, 5), ...[-.08, .08].map(x => blob(x, 1.65, .01, .025, .04, .05, 6, 4)),
      ...[-1, 1].flatMap(s => [blob(s * .2, 1.475, -.01, .088, .026, .078, 9, 5), tube([[s * .27, 1.475, -.01, .05], [s * .285, 1.41, -.01, .058]], 9)]),
      ...[1.36, 1.27, 1.18, 1.09].map(y => blob(.035, y, .145, .012, .012, .012, 5, 4)),
      // bicorne worn side to side, front brim cocked, cockade
      loft([[1.725, .095, .11, .015], [1.8, .09, .1, .01], [1.86, .068, .075, .01], [1.88, .02, .03, .01]], 12),
      tube([[-.235, 1.71, .03, .012], [-.17, 1.735, .05, .05], [-.07, 1.77, .085, .072], [.07, 1.77, .085, .072], [.17, 1.735, .05, .05], [.235, 1.71, .03, .012]], 8, .35),
      tube([[-.225, 1.71, .0, .012], [-.12, 1.76, -.08, .06], [.12, 1.76, -.08, .06], [.225, 1.71, .0, .012]], 8, .35), blob(.09, 1.81, .115, .026, .03, .012, 7, 4)].map(seat),
    // sword hung from the left hip
    tube([[.36, 1.5, -.1, .016], [.42, 1.34, -.2, .02], [.47, .86, -.42, .016], [.48, .72, -.48, .008]], 6), blob(.355, 1.53, -.08, .05, .035, .05, 7, 5), tube([[.36, 1.5, -.1, .018], [.33, 1.63, -.04, .018]], 5),
  ];
}
FIGURES.washington = washington;
export const STATUE_NAMES = Object.freeze(Object.keys(FIGURES));

export function statueGeometry(name) {
  if (!FIGURES[name]) throw new RangeError('unknown statue ' + name);
  const parts = FIGURES[name]().map(g => g.index ? g.toNonIndexed() : g);
  const geo = mergeGeometries(parts);
  parts.forEach(g => g.dispose());
  return geo;
}

// [{ name, x, y, z, yaw, scale }] -> one draw call
export function statueGroup(places, material) {
  const parts = places.map(({ name, x, y, z, yaw = 0, scale = 1 }) =>
    statueGeometry(name).scale(scale, scale, scale).rotateY(yaw).translate(x, y, z));
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  parts.forEach(g => g.dispose());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.scurryStatues = places.map(p => p.name);
  return mesh;
}

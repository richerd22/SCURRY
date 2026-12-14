const KEYS = [
  // hour, key tint/intensity, zenith, horizon, low sky, fog, fill, lamps, fog near/far, ground bounce, exposure
  [0,    0xa8c5fb, .28, 0x090f29, 0x263754, 0x292943, 0x29364d, .43, 1,   24, 245, 0x3e5150, 1.18],
  [4.9,  0x9ab6ee, .25, 0x0b142d, 0x3b4564, 0x50394e, 0x434257, .44, 1,   23, 240, 0x434d51, 1.18],
  [6.1,  0xffb18a, .84, 0x325789, 0xedac9a, 0xfad4b4, 0x9d8d9d, .75, .5, 31, 330, 0x786852, 1.17],
  [7.4,  0xffdbb2, 1.26,0x4c7caf, 0xb3cde2, 0xece2d4, 0xaac0ce, .83, 0,  51, 430, 0x828059, 1.17],
  [9,    0xffedcf, 1.48,0x417eb9, 0xb7d5ed, 0xe3ebeb, 0xafc9db, .86, 0,  75, 535, 0x78845b, 1.17],
  [12,   0xfff4e0, 1.58,0x2874b8, 0xa4cdef, 0xd9e8ec, 0xafcce3, .86, 0,  89, 630, 0x707f58, 1.13],
  [16,   0xffe5bc, 1.43,0x447eb5, 0xb6cfe5, 0xeae6d9, 0xadbecb, .91, 0,  74, 510, 0x7b8258, 1.16],
  [17.6, 0xffca8c, 1.45,0x37659c, 0xe8bb96, 0xf9d5a7, 0xbda493,1.10, 0,  58, 435, 0x847651, 1.20],
  [18.7, 0xff9a64, 1.10,0x385382, 0xe89787, 0xf8bc91, 0xab8490, .91,.42, 38, 335, 0x77614e, 1.20],
  [19.4, 0xa6b8e9, .46, 0x232b58, 0x7a6486, 0xa87183, 0x665772, .66,.88, 27, 280, 0x504d59, 1.19],
  [20.6, 0xa8c5fb, .28, 0x101b39, 0x354365, 0x453750, 0x343e57, .47, 1,   24, 245, 0x434c53, 1.18],
  [24,   0xa8c5fb, .28, 0x090f29, 0x263754, 0x292943, 0x29364d, .43, 1,   24, 245, 0x3e5150, 1.18],
];

const clamp = x => Math.max(0, Math.min(1, x));
function smooth(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

export function dayGrade(hour, out = {}) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i + 2 < KEYS.length && h >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  out.a = a; out.b = b; out.segment = i;
  out.t = smooth((h - a[0]) / (b[0] - a[0]));
  const angle = Math.PI * (h - 6) / 13;
  out.sunX = Math.cos(angle);
  out.sunY = Math.sin(angle);
  out.sunZ = 0.29;
  out.day = smooth((out.sunY + 0.16) / 0.29);
  out.sunDisc = smooth((out.sunY + 0.10) / 0.15);
  out.warmHaze = out.sunDisc * (1 - smooth(out.sunY / 0.65));
  out.stars = 1 - smooth((out.sunY + 0.36) / 0.29);
  return out;
}

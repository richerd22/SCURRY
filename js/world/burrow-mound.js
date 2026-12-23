import * as THREE from 'three';

// Dug-out burrow mouth: a lumpy collar of loose earth around a dark hole, with
// the spoil thrown to one side. `groundAt(dx, dz)` drapes it over a slope.
const RINGS = [[0, .05, 0], [.38, .055, 0], [.48, .1, .35], [.62, .17, .85], [.8, .15, 1], [1, .07, .9], [1.24, -.04, .7]];
const SEGMENTS = 26;
let earth;

export function burrowMound(groundAt = () => 0) {
  earth ??= new THREE.MeshStandardMaterial({ color: 0x7d5c3b, roughness: 1, vertexColors: true, flatShading: true });
  const pos = [], colors = [], index = [];
  for (const [ring, [radius, height, light]] of RINGS.entries()) {
    for (let i = 0; i < SEGMENTS; i++) {
      const angle = i / SEGMENTS * Math.PI * 2;
      const lump = Math.sin(angle * 3 + ring) * .5 + Math.sin(angle * 7 + ring * 2.3) * .5;
      const spoil = Math.max(0, Math.cos(angle - .56));
      const r = radius * (1 + (ring > 1 ? lump * .07 + spoil * .16 * (ring - 1) / 5 : 0));
      const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
      const y = height * (ring > 1 && height > 0 ? 1 + lump * .3 + spoil * .3 : 1);
      pos.push(x, groundAt(x, z) + y, z);
      const shade = light * (.86 + .14 * Math.sin(i * 12.9 + ring * 78.2));
      colors.push(shade, shade, shade);
      if (!ring) continue;
      const a = (ring - 1) * SEGMENTS + i, b = (ring - 1) * SEGMENTS + (i + 1) % SEGMENTS;
      index.push(a, b, a + SEGMENTS, b, b + SEGMENTS, a + SEGMENTS);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, earth);
  mesh.name = 'burrow-mound';
  mesh.receiveShadow = true;
  return mesh;
}

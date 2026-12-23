// SCURRY - winter: the first snow, earned by filling the pantry.
// One shared level drives everything. Standard materials whiten where they
// face the sky, and a small box of flakes travels with the camera.
import * as THREE from 'three';
import { S } from '../state.js';
import { approachSnow, isUnderCover } from '../systems/winter-rules.js';

const snow = { value: 0 };
const bare = new WeakSet(); // animals, people, food and paws shed their snow

// Patched once, before anything compiles. Transparent, skinned and unlit
// surfaces (water, glass, visitors, signs) never take snow.
THREE.ShaderChunk.normalmap_pars_fragment += `
#if defined( STANDARD ) && ! defined( USE_SKINNING ) && defined( OPAQUE )
  uniform float uSnow, uFrost;
  float snowHash(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
  float snowNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(snowHash(i), snowHash(i + vec2(1.0, 0.0)), f.x),
      mix(snowHash(i + vec2(0.0, 1.0)), snowHash(i + 1.0), f.x), f.y);
  }
#endif
`;
THREE.ShaderChunk.normal_fragment_maps += `
#if defined( STANDARD ) && ! defined( USE_SKINNING ) && defined( OPAQUE )
  if (uSnow > 0.001) {
    vec3 snowAt = cameraPosition - vViewPosition * mat3(viewMatrix);
    float skyward = dot(normalize(viewMatrix[1].xyz), normal);
    float drift = snowNoise(snowAt.xz * 0.45) * 0.62 + snowNoise(snowAt.xz * 2.7) * 0.38;
    float cover = smoothstep(drift * 0.8, drift * 0.8 + 0.22, uSnow) * smoothstep(0.38, 0.8, skyward);
    cover = max(cover, uSnow * uFrost * (0.55 + drift * 0.75)); // foliage frosts all over
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.86) * (0.9 + drift * 0.16), cover * 0.94);
    roughnessFactor = mix(roughnessFactor, 0.93, cover);
  }
#endif
`;

export function takesSnow(shader, material, amount = 1, frost = 0) {
  shader.uniforms.uFrost = { value: frost };
  shader.uniforms.uSnow = { get value() { return bare.has(material) ? 0 : snow.value * amount; } };
}
THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (shader) { takesSnow(shader, this); };

const actors = [];
// Run a builder and remember whatever it adds to the scene as snow-free.
export function buildActors(scene, build) {
  const before = new Set(scene.children);
  build(scene);
  for (const child of scene.children) if (!before.has(child)) actors.push(child);
}
function shed(root) {
  root.traverse(node => {
    if (Array.isArray(node.material)) for (const m of node.material) bare.add(m);
    else if (node.material) bare.add(node.material);
  });
}

const BOX = new THREE.Vector3(34, 16, 34);
let flakes = null, count = 0, level = null, sweep = 0;
function buildFlakes(scene) {
  count = S.isTouch ? 700 : 1500;
  const at = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    at.set([Math.random() * BOX.x, Math.random() * BOX.y, Math.random() * BOX.z], i * 3);
    seed[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  flakes = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, amount: { value: 0 }, box: { value: BOX }, scale: { value: 1 },
      tint: { value: new THREE.Color(0xffffff) } },
    vertexShader: `attribute float seed; uniform float time, scale; uniform vec3 box; varying float fade;
      void main() {
        vec3 fall = position + vec3(sin(time * .6 + seed * 40.) * .7 + time * .35, -time * (.75 + seed * .6), cos(time * .5 + seed * 31.) * .7);
        vec3 p = mod(fall - cameraPosition, box) - box * .5;
        fade = smoothstep(.3, 1.2, length(p)) * (1. - smoothstep(box.x * .36, box.x * .5, length(p.xz)));
        vec4 view = viewMatrix * vec4(p + cameraPosition, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(scale * (.034 + seed * .04) / max(.2, -view.z), 1.6, 20.);
      }`,
    fragmentShader: `uniform float amount; uniform vec3 tint; varying float fade;
      void main() {
        float d = length(gl_PointCoord - .5);
        gl_FragColor = vec4(tint, (1. - smoothstep(.2, .5, d)) * fade * amount * .9);
        #include <colorspace_fragment>
      }`,
  }));
  flakes.frustumCulled = false;
  flakes.renderOrder = 5;
  scene.add(flakes);
}

// Daycycle rewrites these colours every frame, so this only ever tints them.
const grey = new THREE.Color();
function overcast(level) {
  const { top, mid } = S.skyMat.uniforms, day = S.daylight;
  grey.setRGB(.60, .66, .74).multiplyScalar(.12 + .88 * day);
  top.value.lerp(grey, level * .62 * day);
  mid.value.lerp(grey, level * .4 * day);
  S.skyMat.uniforms.sunAmt.value *= 1 - level * .6;
}
export function updateWinter(dt, reduced) {
  const target = (S.pantryEarned && S.settings.snow) || S.debugSnow ? 1 : 0;
  // A returning winter squirrel wakes up in snow; a new one watches it settle.
  if (level === null) level = target;
  level = approachSnow(level, target, dt, S.debugShot);
  S.snowLevel = level;
  const indoors = isUnderCover(S.player);
  snow.value = indoors ? 0 : level;
  if (level > 0) overcast(level);
  if (target && !flakes) buildFlakes(S.scene);
  if (!flakes) return;
  const flurry = target && !indoors ? 1 : 0;
  const u = flakes.material.uniforms;
  u.amount.value = indoors ? 0 : u.amount.value + (flurry - u.amount.value) * Math.min(1, dt * .8);
  if (S.debugShot) u.amount.value = flurry;
  flakes.visible = u.amount.value > .01;
  if (level > 0 && (sweep -= dt) <= 0) {
    sweep = 1; // models stream in, food respawns
    for (const root of actors) shed(root);
    for (const food of S.foods) shed(food.mesh);
    shed(S.camera);
  }
  if (!flakes.visible) return;
  u.time.value = (u.time.value + dt) % 3400;
  u.scale.value = S.renderer.domElement.height * .66;
  u.tint.value.copy(S.scene.fog.color).lerp(WHITE, .45 + .4 * S.daylight);
  flakes.geometry.setDrawRange(0, reduced ? count * .4 | 0 : count);
}
const WHITE = new THREE.Color(0xffffff);

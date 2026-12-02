import * as THREE from 'three';
import { MAP } from '../state.js';

export const postLampLevel = { value: 0 };
const warmLight = new THREE.Color(0xffd6aa);
const width = MAP.maxX - MAP.minX;
const depth = MAP.maxZ - MAP.minZ;
const poolMap = { value: null };

// One baked falloff field for all posts, sampled on the actual lawn and path
// surfaces instead of drawing transparent cones above them.
export function buildPostLampPools(lampSpots) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / width, canvas.height / depth);
  ctx.translate(-MAP.minX, -MAP.minZ);
  const radius = 8;
  for (const [x, z] of lampSpots) {
    const falloff = ctx.createRadialGradient(x, z, 0, x, z, radius);
    falloff.addColorStop(0, 'rgba(255,255,255,0.86)');
    falloff.addColorStop(0.42, 'rgba(255,255,255,0.55)');
    falloff.addColorStop(0.75, 'rgba(255,255,255,0.13)');
    falloff.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = falloff;
    ctx.fillRect(x - radius, z - radius, 2 * radius, 2 * radius);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  poolMap.value = map;
}

export function addPostLampPools(material, customize) {
  material.onBeforeCompile = (shader) => {
    customize?.(shader);
    shader.uniforms.uPostLampLevel = postLampLevel;
    shader.uniforms.uPostLampMap = poolMap;
    shader.uniforms.uPostLampColor = { value: warmLight };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPostLampUv;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vPostLampUv = ((modelMatrix * vec4(transformed, 1.0)).xz -
          vec2(${MAP.minX}.0, ${MAP.minZ}.0)) / vec2(${width}.0, ${depth}.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPostLampUv;
        uniform sampler2D uPostLampMap;
        uniform vec3 uPostLampColor;
        uniform float uPostLampLevel;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uPostLampLevel > 0.0) {
          float pool = texture2D(uPostLampMap, vPostLampUv).a;
          totalEmissiveRadiance += diffuseColor.rgb * uPostLampColor * pool * uPostLampLevel;
        }`);
  };
  material.customProgramCacheKey = () => 'park-post-lamps:' + (customize?.toString() ?? '');
}

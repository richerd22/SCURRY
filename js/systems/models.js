// SCURRY - sourced-model plumbing. CC0/CC-BY GLBs live in assets/models/
// (originals + license ledger in ~/workspace/gamewell/assets-library/).
// Every load is best-effort: if a model fails, the procedural build stays.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { createModelWorkQueue } from './model-work.js';

const loader = new GLTFLoader();
const cache = new Map();
let pending = 0;
const settleWaiters = [];
const work = createModelWorkQueue(() => performance.now());
const prepared = new WeakMap();
const uploaded = new WeakSet();
const bounds = new WeakMap();

function settled() {
  pending--;
  if (pending === 0) settleWaiters.splice(0).forEach((r) => r());
}

// -> Promise<{scene, animations} | null>
export function loadModel(url) {
  if (!cache.has(url)) {
    pending++;
    const p = loader.loadAsync(url).then((g) => ({ scene: g.scene, animations: g.animations }))
      .catch((e) => { console.warn('[scurry] model failed to load:', url, e); return null; });
    p.then(settled);
    cache.set(url, p);
  }
  return cache.get(url);
}

// Resolves once loads and queued park swaps started so far have finished.
export function whenModelsSettled() {
  if (pending === 0) return Promise.resolve();
  return new Promise((r) => settleWaiters.push(r));
}

function schedule(run, options) {
  return new Promise((resolve, reject) => {
    work.enqueue(() => {
      try { resolve(run()); }
      catch (error) { reject(error); }
    }, options);
  });
}

let renderContext;
export function advanceParkModelWork(renderer, scene, camera, touch) {
  renderContext ??= { renderer, scene, camera };
  work.drain(touch ? 1.5 : 2.5, touch ? 6 : 10);
}

async function prepare(template) {
  if (!prepared.has(template)) {
    const { renderer, scene, camera } = renderContext;
    const textures = new Set();
    template.scene.traverse((node) => {
      if (!node.material) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    const options = { exclusive: true };
    const warmup = async () => {
      for (const texture of textures) {
        await schedule(() => {
          if (uploaded.has(texture)) return;
          renderer.initTexture(texture);
          uploaded.add(texture);
        }, options);
      }
      await schedule(() => {
        if (renderer.extensions.has('KHR_parallel_shader_compile')) {
          return renderer.compileAsync(template.scene, camera, scene);
        }
        renderer.compile(template.scene, camera, scene);
      }, options);
    };
    prepared.set(template, warmup());
  }
  await prepared.get(template);
}

// Keep the existing visual until its replacement can be mounted. Decode
// stays in GLTFLoader; clone/fitting, GPU preparation and mount are paced.
export async function stageParkModel(url, create, mount, background = false) {
  pending++;
  try {
    const template = await loadModel(url);
    if (!template) return;
    await prepare(template);
    await schedule(() => mount(create(template), template), { background });
  } catch (error) {
    console.warn('[scurry] park model swap failed:', url, error);
  } finally {
    settled();
  }
}

export function fitModel(obj, template, target) {
  let box = bounds.get(template);
  if (!box) {
    template.scene.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(template.scene);
    bounds.set(template, box);
  }
  const height = box.max.y - box.min.y;
  if (height <= 0.0001 || !Number.isFinite(height)) return obj;
  const scale = target / height;
  obj.position.multiplyScalar(scale);
  obj.scale.multiplyScalar(scale);
  obj.position.x -= (box.min.x + box.max.x) * 0.5 * scale;
  obj.position.y -= box.min.y * scale;
  obj.position.z -= (box.min.z + box.max.z) * 0.5 * scale;
  return obj;
}

export function cloneModel(tpl) {
  return skeletonClone(tpl.scene);
}

// Find an animation clip by its short name ('Walk'), tolerating the
// 'Armature|Armature|Walk' prefixes Blender exports produce.
export function findClip(anims, short) {
  if (!anims || !anims.length) return null;
  return anims.find((a) => a.name === short)
    || anims.find((a) => a.name.endsWith('|' + short))
    || anims.find((a) => a.name.toLowerCase().includes(short.toLowerCase()))
    || null;
}

export function shadowify(obj) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
}

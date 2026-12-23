// SCURRY - sourced-model plumbing. CC0/CC-BY GLBs live in assets/models/
// (originals + license ledger in ~/workspace/gamewell/assets-library/).
// Every load is best-effort: if a model fails, the procedural build stays.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { S } from '../state.js';
import { createModelFrameSlot, createModelWorkQueue } from './model-work.js';

const loader = new GLTFLoader();
const parkFiles = new THREE.FileLoader().setResponseType('arraybuffer');
const cache = new Map();
let pending = 0;
let parkDecode = Promise.resolve();
const settleWaiters = [];
const now = () => performance.now();
const work = createModelWorkQueue(now);
const runFrameSlot = createModelFrameSlot(work, now, globalThis.requestIdleCallback?.bind(globalThis));
const prepared = new WeakMap();
const uploaded = new WeakSet();
const bounds = new WeakMap();

function settled() {
  pending--;
  if (pending === 0) settleWaiters.splice(0).forEach((r) => r());
}

// -> Promise<{scene, animations} | null>
export function loadModel(url) {
  return cacheModel(url, () => loader.loadAsync(url));
}

function cacheModel(url, load) {
  if (!cache.has(url)) {
    pending++;
    const p = load().then((g) => ({ scene: g.scene, animations: g.animations }))
      .catch((e) => { console.warn('[scurry] model failed to load:', url, e); return null; });
    p.then(settled);
    cache.set(url, p);
  }
  return cache.get(url);
}

function loadParkModel(url, background) {
  return cacheModel(url, async () => {
    const bytes = await parkFiles.loadAsync(url);
    const parse = parkDecode.then(() => schedule(
      () => loader.parseAsync(bytes, THREE.LoaderUtils.extractUrlBase(url)), { background }));
    parkDecode = parse.catch(() => {});
    return parse;
  });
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

// Park work that depends on finished swaps shares the paced queue and keeps
// whenModelsSettled() pending until it is done.
export const scheduleParkWork = (run) => schedule(run, { background: true });
export function trackParkWork(work) {
  pending++;
  return work.finally(settled);
}

let renderContext;
export function advanceParkModelWork(renderer, scene, camera, touch) {
  renderContext ??= { renderer, scene, camera };
  // A posed screenshot has no frame rate to protect; finish the park sooner.
  if (S.debugShot) { work.drain(200, Infinity); return; }
  runFrameSlot(touch ? 0.75 : 1);
}

async function prepare(template) {
  if (!prepared.has(template)) {
    const { renderer, scene, camera } = renderContext;
    const textures = new Set(), meshes = [];
    template.scene.traverse((node) => {
      if (!node.material) return;
      if (node.isMesh) meshes.push(node);
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    const warmup = async () => {
      for (const texture of textures) {
        if (uploaded.has(texture)) continue;
        await schedule(() => {
          if (uploaded.has(texture)) return;
          renderer.initTexture(texture);
          uploaded.add(texture);
        });
      }
      if (renderer.extensions.has('KHR_parallel_shader_compile')) {
        for (const mesh of meshes) {
          await schedule(() => renderer.compileAsync(mesh, camera, scene));
        }
      }
    };
    prepared.set(template, warmup());
  }
  await prepared.get(template);
}

// Keep the existing visual until its replacement can be mounted. Decode
// stays in GLTFLoader; clone/fitting, GPU preparation and mount are paced.
// Resolves to whether the replacement is standing in the park.
export async function stageParkModel(url, create, mount, background = false) {
  pending++;
  try {
    const template = await loadParkModel(url, background);
    if (!template) return false;
    await prepare(template);
    await schedule(() => mount(create(template), template), { background });
    return true;
  } catch (error) {
    console.warn('[scurry] park model swap failed:', url, error);
    return false;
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

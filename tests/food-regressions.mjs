// Production food-system regression tests with a minimal geometry/DOM stub.
// Pure Node: no external dependencies, WebGL, network or build step.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('../js/systems/food.js', import.meta.url), 'utf8');
const gardenLayout = readFileSync(new URL('../js/world/garden-lagoon-layout.js', import.meta.url),'utf8');
const pantrySource = readFileSync(new URL('../js/systems/winter-pantry.js', import.meta.url), 'utf8');
const pantry = await import('data:text/javascript;base64,' + Buffer.from(pantrySource).toString('base64'));
const { walkSurface } = await import('../js/systems/collision.js');
class Vector3 {
  constructor(x=0,y=0,z=0) { Object.assign(this,{x,y,z}); }
  set(x,y,z) { Object.assign(this,{x,y,z}); return this; }
  clone() { return new Vector3(this.x,this.y,this.z); }
  copy(v) { return this.set(v.x,v.y,v.z); }
  lerpVectors(a,b,t) { return this.set(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t); }
}
class Mesh {
  constructor(geometry, material) {
    this.geometry = geometry; this.material = material;
    this.position = new Vector3(); this.scale = new Vector3(1,1,1);
    this.rotation = {x:0,y:0,z:0}; this.children = [];
  }
  add(x) { this.children.push(x); }
  clone() {
    const copy = new this.constructor(this.geometry, this.material);
    for (const child of this.children) copy.add(child.clone());
    return copy;
  }
}
class Shape {
  moveTo() { return this; }
  lineTo() { return this; }
  closePath() { return this; }
}
class ExtrudeGeometry {
  rotateX() { return this; }
  translate() { return this; }
}
const THREE = { SphereGeometry: class {}, MeshStandardMaterial: class {}, Mesh, Vector3,
  Group: Mesh, Shape, ExtrudeGeometry, CatmullRomCurve3: class {}, TubeGeometry: class {} };
let moduleCounter = 0;
async function harness() {
  const S = {
    scene: { meshes:new Set(), add(m){this.meshes.add(m);},remove(m){this.meshes.delete(m);} },
    foods:[], solids:[], interactables:[], blankets:[], platforms:[], boxes:[], segments:[],
    stash:0, caps:0, carried:null, cheekNuts:[],
    player: { pos:new Vector3(1,0,1), grounded:true, climbing:null,
      inHollow:false,inBurrow:false,inFenway:false,inGarden:false,
      inCityHall:false,inEsplanade:false }
  };
  const audio = { dig(){},chomp(){},yelp(){} };
  const lagoon=await import('data:text/javascript;base64,'+
    Buffer.from(gardenLayout).toString('base64'));
  const { x, halfLength, halfWidth } = lagoon.GARDEN_BRIDGE;
  for (let i=0;i<48;i++) {
    const minX=x-halfLength+i*(2*halfLength/48), maxX=minX+2*halfLength/48;
    S.boxes.push({ minX,maxX,minZ:-halfWidth,maxZ:halfWidth,
      y0:lagoon.gardenBridgeHeight(minX), y1:lagoon.gardenBridgeHeight(maxX) });
  }
  const visibleGroundHeight = (x,z) => x === 7 && z === 4 ? 0.058 : 0;
  const playerGroundHeight = (x,z) => S.player.inEsplanade ? 1.05 + (z + 6000) * .1 : visibleGroundHeight(x,z);
  globalThis.__foodTest = { THREE, S, audio, toast(){}, setGossip(){},
    setCarriedVisual(){},
    playerGroundHeight, walkSurface, interactionLineClear:()=>true,
    visibleGroundHeight,
    surfaceAt:(x,z,y,tol)=>walkSurface(x,z,y,tol,playerGroundHeight(x,z),S.platforms,S.boxes,S.segments),
    isGrass(x,z){ return x>=0 && z>=0; },
    pantry };
  const body = source.replace("import * as THREE from 'three';", 'const THREE = globalThis.__foodTest.THREE;')
    .replace("import { S } from '../state.js';", 'const S = globalThis.__foodTest.S;')
    .replace("import { visibleGroundHeight, isGrass } from '../world/world.js';",
      'const {visibleGroundHeight,isGrass} = globalThis.__foodTest;')
    .replace("import { deed } from './deeds.js';", 'const deed = id => (globalThis.__foodTest.deeds ??= []).push(id);')
    .replace("import { sfx } from './audio.js';", 'const sfx = globalThis.__foodTest.audio;')
    .replace("import { toast, setGossip } from '../ui/hud.js';",
      'const {toast,setGossip} = globalThis.__foodTest;')
    .replace("import { playerGroundHeight, setCarriedVisual, surfaceAt, interactionLineClear } from './player.js';",
      'const {playerGroundHeight,setCarriedVisual,surfaceAt,interactionLineClear} = globalThis.__foodTest;')
    .replace("import { walkSurface } from './collision.js';",'const {walkSurface} = globalThis.__foodTest;')
    .replace(/import \{ (.+) \} from '\.\/winter-pantry\.js';/,
      'const { $1 } = globalThis.__foodTest.pantry;');
  assert.ok(!body.includes('import '), 'all dependency imports must be replaced');
  const mod = await import('data:text/javascript;base64,' +
    Buffer.from(body+'\n// test-harness-'+(++moduleCounter)).toString('base64'));
  return { S, lagoon, ...mod };
}

test('explicit raised floor survives updateFood while home food stays on ground', async () => {
  const h=await harness();
  const raised=h.spawnFood('popcorn', 10,10,{y:5.2});
  const ground=h.spawnFood('acorn',1,1);
  h.updateFood(.016);
  assert.ok(Math.abs(raised.mesh.position.y-5.25)<.009,'TD Garden popcorn should stay above parquet');
  assert.ok(Math.abs(ground.mesh.position.y-.05)<.009,'Common acorn should stay on lawn');
  assert.equal(raised.floorY,5.2);
});
test('path food and tossed food use the visible surface instead of the analytic ground', async () => {
  const h = await harness();
  assert.equal(h.spawnFood('acorn',7,4).floorY,0.058);
  h.tossFood('pretzel',new Vector3(5,1.2,4),new Vector3(7,0,4));
  const mesh = [...h.S.scene.meshes].at(-1);
  h.updateFood(.55);
  assert.equal(h.S.foods.at(-1).mesh,mesh);
  assert.equal(h.S.foods.at(-1).floorY,0.058);
});
test('food released on a raised park step stays on the reachable surface', async () => {
  const h = await harness();
  h.S.platforms.push({ x:12, z:0, r:1, y:.8 });
  h.S.player.pos.set(12,.8,0);
  h.S.carried = 'acorn';
  assert.equal(h.dropCarried().floorY,.8);
  h.tossFood('pretzel', new Vector3(11,1.2,0), h.S.player.pos);
  h.updateFood(.55);
  assert.equal(h.S.foods.at(-1).floorY,.8);
});

test('a tossed reward lands on the supplied raised surface and stays there', async () => {
  const h = await harness();
  const floorY = .55;
  h.tossFood('peanut', new Vector3(3, 1, 5), new Vector3(3, floorY, 6), floorY);
  h.updateFood(.54);
  const [projectile] = h.S.scene.meshes;
  assert.ok(projectile.position.y >= floorY, 'reward approaches the step from above');
  h.updateFood(.02);
  const [landed] = h.S.foods;
  assert.equal(landed.floorY, floorY);
  assert.ok(Math.abs(landed.mesh.position.y - (floorY + .05)) < .009);
});
test('picnic routes skip exhausted blankets and do not count dropped snacks', async () => {
  const h = await harness();
  const near = h.spawnFood('sandwich', 2, 2, { blanket: {} });
  const far = h.spawnFood('pretzel', 20, 20, { blanket: {} });
  h.spawnFood('pretzel', 1, 1);
  assert.equal(h.stockedPicnic(), near);
  h.removeFoodItem(near);
  assert.equal(h.stockedPicnic(), far);
  h.removeFoodItem(far);
  assert.equal(h.stockedPicnic(), null);
});
test('double-activating a food pickup cannot delete another food', async () => {
  const h=await harness();
  const target=h.spawnFood('acorn',1,1);
  const other=h.spawnFood('peanut',20,20);
  const choice=h.nearestFoodAction();
  assert.ok(choice);
  choice.action(); choice.action();
  assert.equal(h.S.carried,'acorn');
  assert.deepEqual(h.S.foods,[other]);
  assert.ok(h.S.scene.meshes.has(other.mesh));
  assert.ok(!h.S.scene.meshes.has(target.mesh));
});
test('a food prompt that is no longer within reach does nothing', async () => {
  const h=await harness();
  const target=h.spawnFood('acorn',1,1);
  const choice=h.nearestFoodAction();
  h.S.player.pos.x=100;
  choice.action();
  assert.equal(h.S.carried,null);
  assert.deepEqual(h.S.foods,[target]);
});
test('geese/crows can remove the same food safely more than once', async () => {
  const h=await harness();
  const target=h.spawnFood('acorn',1,1);
  const other=h.spawnFood('peanut',20,20);
  h.removeFoodItem(target);h.removeFoodItem(target);
  assert.deepEqual(h.S.foods,[other]);
});
test('burrows, indoor hollow, arenas, concrete plazas and Esplanade cannot fake grass', async () => {
  const h=await harness();
  h.S.carried='croissant';
  for (const flag of ['inHollow','inBurrow','inFenway','inGarden','inCityHall','inEsplanade']) {
    h.S.player[flag]=true;
    assert.equal(h.buryAction(),null,flag+' must not be burial ground');
    h.S.player[flag]=false;
  }
  assert.ok(h.buryAction(),'actual park grass should allow burial');
});
test('stale bury actions cannot increment stash twice or after leaving grass', async () => {
  const h=await harness();
  h.S.carried='croissant';
  const action=h.buryAction(); assert.ok(action);
  action.action();action.action();
  assert.equal(h.S.stash,3);
  h.S.carried='acorn';
  const stale=h.buryAction();
  h.S.player.pos.x=-100;
  stale.action();
  assert.equal(h.S.stash,3);
  assert.equal(h.S.carried,'acorn');
});
test('three mixed nuts can be banked together; a fourth remains in the world', async () => {
  const h = await harness();
  for (const type of ['acorn', 'peanut']) {
    h.spawnFood(type, 1, 1);
    assert.match(h.nearestFoodAction().label, /take/);
    h.nearestFoodAction().action();
  }
  const fourth = h.spawnFood('peanut', 1.6, 1);
  const stale = h.nearestFoodAction();
  h.spawnFood('acorn', 1, 1);
  h.nearestFoodAction().action();
  assert.equal(h.nearestFoodAction(), null, 'full cheeks do not offer another nut');
  stale.action();
  assert.deepEqual(h.S.foods, [fourth], 'a stale prompt cannot add a fourth nut');
  assert.deepEqual([h.S.carried, ...h.S.cheekNuts], ['acorn', 'peanut', 'acorn']);
  h.S.stash = 58;
  let finishes = 0;
  h.S.onPantryEarned = () => { finishes++; };
  const bury = h.buryAction();
  assert.match(bury.label, /bury 3 nuts/);
  bury.action(); bury.action();
  assert.deepEqual([h.S.stash, h.S.carried, ...h.S.cheekNuts], [61, null]);
  assert.equal(finishes, 1);
  assert.deepEqual(globalThis.__foodTest.deeds, ['cheeks']);
});
test('taking one snack for a thief or wildlife leaves the other nuts carried', async () => {
  const h = await harness();
  h.S.carried = 'acorn';
  h.S.cheekNuts.push('peanut', 'acorn');
  assert.equal(h.takeCarriedSnack(), 'acorn');
  assert.equal(h.S.carried, 'peanut');
  assert.match(h.buryAction().label, /bury 2 nuts/);
  h.buryAction().action();
  assert.equal(h.S.stash, 2);
  assert.equal(h.takeCarriedSnack(), null);
});
test('collisions and prepared-food swaps release the whole haul without deleting any nuts', async () => {
  const h = await harness();
  h.S.carried = 'acorn';
  h.S.cheekNuts.push('peanut', 'acorn');
  const bread = h.spawnFood('sandwich', 1, 1);
  assert.match(h.nearestFoodAction().label, /swap for sandwich/);
  h.nearestFoodAction().action();
  assert.equal(h.S.carried, 'sandwich');
  assert.equal(h.S.cheekNuts.length, 0);
  assert.ok(!h.S.foods.includes(bread));
  assert.deepEqual(h.S.foods.map(f => f.type), ['acorn', 'peanut', 'acorn']);
  assert.equal(new Set(h.S.foods.map(f => [f.x, f.z].join(','))).size, 3);
  h.buryAction().action();
  assert.equal(h.S.stash, 2);
  h.S.carried = 'peanut';
  h.S.cheekNuts.push('acorn');
  assert.equal(h.dropCarried().type, 'peanut');
  assert.equal(h.S.foods.length, 5);
  assert.deepEqual([h.S.carried, ...h.S.cheekNuts], [null]);
});
test('swapping nuts on elevated destination terrain leaves each snack on its local floor', async () => {
  const h = await harness();
  h.S.player.inEsplanade = true;
  h.S.player.pos.set(-3000, 1.05, -6000);
  h.S.carried = 'acorn';
  h.S.cheekNuts.push('peanut');
  h.spawnFood('pretzel', -3000, -6000, { y: 1.1 });
  h.nearestFoodAction().action();
  assert.equal(h.S.carried, 'pretzel');
  assert.deepEqual(h.S.foods.map(f => f.type), ['acorn', 'peanut']);
  for (const f of h.S.foods) {
    assert.ok(Math.abs(f.floorY - (1.05 + (f.z + 6000) * .1)) < .001);
    assert.ok(f.mesh.position.y > f.floorY);
  }
});
test('a higher-value snack can finish the pantry, but finishing only happens once', async () => {
  const h = await harness();
  const earned = [];
  h.S.onPantryEarned = () => earned.push(h.S.stash);
  h.S.stash = 59; h.S.carried = 'pretzel';
  h.buryAction().action();
  assert.equal(h.S.stash, 61);
  assert.equal(h.S.pantryEarned, true);
  h.S.stash = 58; h.S.carried = 'croissant';
  h.buryAction().action();
  assert.equal(h.S.stash, 61);
  assert.deepEqual(earned, [61]);
});
test('the patch route tracks live acorns, and the patch refills only after the player leaves', async () => {
  const h = await harness();
  h.initFood();
  const getPatch = () => h.S.foods.filter(f => f.source === 'acorn-patch');
  const initial = getPatch();
  assert.equal(initial.length, pantry.ACORN_PATCH.spots.length);
  const [first] = initial;
  h.S.player.pos.set(first.x, 0, first.z);
  assert.deepEqual(h.acornPatchForage(), { count: initial.length, target: first });
  initial.forEach(h.removeFoodItem);
  h.updateFood(80);
  assert.deepEqual(h.acornPatchForage(), { count: 0, target: null });
  h.S.player.pos.set(1, 0, 1);
  h.updateFood(1);
  h.updateFood(80);
  assert.equal(h.acornPatchForage().count, initial.length);
  assert.ok(getPatch().some(f => f !== first && f.x === first.x && f.z === first.z));
});

test('ambient restocks only use open lawn, even when an anchor itself is too near a path', async () => {
  const h = await harness();
  h.initFood();
  const before = new Set(h.S.foods);
  for (let i = 0; i < 4; i++) h.updateFood(9.1);
  const stocked = h.S.foods.filter(food => !before.has(food));
  assert.equal(stocked.length, 4);
  for (const { x, z } of stocked) assert.ok(x >= 0 && z >= 0, `restocked off the lawn at ${x},${z}`);
});

test('home park ambient food restocks even when many realm/cache items exist', async () => {
  const h = await harness();
  h.initFood();
  assert.equal(h.S.foods.filter(f => f.source === 'ambient').length, 16);
  for (let i = 0; i < 30; i++) h.spawnFood('peanut', 3000 + i, 3000 + i, { y: 0.05 });
  h.updateFood(9);
  assert.equal(h.S.foods.filter(f => f.source === 'ambient').length, 17,
    'non-home snacks must not suppress the Common ambient spawn loop');
});
test('repeat food spawns share material and acorn cap geometry', async () => {
  const h = await harness();
  const a = h.spawnFood('acorn', 1, 1), b = h.spawnFood('acorn', 2, 1);
  const c = h.spawnFood('pretzel', 3, 1);
  assert.equal(a.mesh.material, b.mesh.material);
  assert.notEqual(a.mesh.material, c.mesh.material);
  assert.equal(a.mesh.geometry, b.mesh.geometry);
  assert.equal(a.mesh.children[0].geometry, b.mesh.children[0].geometry);
  assert.equal(a.mesh.children[0].material, b.mesh.children[0].material);
});

test('toss trajectory stays on the correct arc above terrain instead of sinking below the target', async () => {
  const h = await harness();
  const source = new Vector3(0,1.1,0), end = new Vector3(1,0,1);
  h.tossFood('pretzel', source, end);
  const mesh = [...h.S.scene.meshes][0];
  h.updateFood(.55 * .90);
  const expectY = 1.1*.1 + .05*.9 + Math.sin(.9*Math.PI)*1.1;
  assert.ok(Math.abs(mesh.position.y-expectY)<1e-9,
    'near landing the tossed food should have a single, smooth arc');
  h.updateFood(.55*.1);
  assert.equal(h.S.foods.length,1,'landing creates one collectible food item');
  assert.equal(h.S.foods[0].floorY,0,'landed food rests on terrain');
});

test('nearest food reports actual distance for prompt priority', async () => {
  const h=await harness();
  h.spawnFood('acorn',1.8,1);
  let choice=h.nearestFoodAction();
  assert.ok(choice);
  assert.ok(Math.abs(choice.distance-.8)<1e-9);
  h.spawnFood('pretzel',1.1,1);
  choice=h.nearestFoodAction();
  assert.ok(Math.abs(choice.distance-.1)<1e-9);
});


test('actual bridge plank drops stay raised but food over a rail lands below',async()=>{
 const h=await harness();
 const b=h.S.player.pos;
 const crest=h.lagoon.gardenBridgeHeight(-132);
 b.set(-132,crest,0);h.S.carried='acorn';
 const deck=h.dropCarried();
 assert.ok(Math.abs(deck.floorY-crest)<.01,
   'food released on actual curved planks, including forward hand offset');
 assert.ok(Math.abs(deck.mesh.position.y-deck.floorY-.05)<.001);
 h.updateFood(.016);
 // updateFood intentionally applies a ±8mm pickup-glint bob to ALL
 // non-stolen food. Preserve that visible motion while never losing
 // the real raised support sampled at spawn.
 assert.ok(Math.abs(deck.mesh.position.y-(deck.floorY+.05))<=.008001,
   'raised bridge food must only move within intentional 8mm visual glint');
 assert.ok(Math.abs(deck.floorY-crest)<.01,'food floor never changes with bob');
 b.set(-132,crest,3.2);h.S.carried='peanut';
 const outside=h.dropCarried();
 assert.equal(outside.floorY,0,'over-rail food falls to ground, never floats');
 b.set(-132,0,0);h.S.carried='peanut';
 const underwater=h.dropCarried();
 assert.equal(underwater.floorY,0,'a swimmer below bridge cannot spawn deck offerings');
});

test('food released above seats, roofs and limbs settles on the highest support below it', async () => {
  const h=await harness();
  h.S.platforms.push({ x:2,z:2,r:1,y:.5 }, { x:2,z:2,r:1,y:15 });
  h.S.boxes.push({ minX:1,maxX:3,minZ:1,maxZ:3,y:5 });
  h.S.segments.push({ x0:1,z0:2,x1:3,z1:2,r:.5,y:8 });
  for (const y of [.5,5,8]) {
    h.S.player.pos.set(2,y,2);
    h.S.carried='acorn';
    assert.equal(h.dropCarried().floorY,y);
  }
});

test('trash jackpot starts on the registered can lip, not a global height', async () => {
  const h=await harness();
  h.S.trashCans=[new Vector3(3,2,3)];
  h.S.platforms.push({ x:3,z:3,r:.4,y:2.955 });
  h.initFood();
  const initial=new Set(h.S.scene.meshes);
  const random=Math.random;
  try {
    Math.random=()=>0;
    h.S.interactables.find(i=>i.label()==='E - raid trash can').action();
  } finally { Math.random=random; }
  const projectile=[...h.S.scene.meshes].find(m=>!initial.has(m));
  assert.equal(projectile.position.y,2.955);
});

test('bury requires lawn contact, even on a low cloth or perch above grass', async () => {
  const h=await harness();
  h.S.carried='acorn';
  const stale=h.buryAction();
  h.S.player.pos.y=.5;
  assert.equal(h.buryAction(),null,'no burial on a raised surface');
  stale.action();
  assert.equal(h.S.carried,'acorn');
  h.S.player.pos.y=0;
  h.S.player.perch={};
  assert.equal(h.buryAction(),null,'no burial while perched');
  h.S.player.perch=null;
  h.S.blankets.push({ support:{ x0:0,z0:1,x1:2,z1:1,r:.8,squareEnds:true,y:.002 } });
  assert.equal(h.buryAction(),null,'even nearly flush picnic cloth is not soil');
  h.S.player.pos.z=2;
  assert.ok(h.buryAction(),'lawn beside the picnic cloth remains usable');
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pure=p=>import('data:text/javascript;base64,'+Buffer.from(read(p)).toString('base64'));
const {PARK_FENCE_RUNS}=await pure('js/world/fence-layout.js');
const {PARK_ENTRANCES}=await pure('js/world/entrance-layout.js');

test('no walkway in the park runs into closed fence',()=>{
  const world=read('js/world/world.js');
  const source=world.match(/export const PATHS = (\[[\s\S]*?\n\]);/)[1];
  const PATHS=new Function('PARK_ST_HEADHOUSE','return '+source)({x:180,z:60});
  for(const path of PATHS)for(let i=1;i<path.length;i++){
    const [[ax,az],[bx,bz]]=[path[i-1],path[i]];
    for(const [x0,z0,x1,z1] of PARK_FENCE_RUNS){
      const side=(x,z)=>(x1-x0)*(z-z0)-(z1-z0)*(x-x0);
      const reach=(x,z)=>(bx-ax)*(z-az)-(bz-az)*(x-ax);
      const blocked=side(ax,az)*side(bx,bz)<0&&reach(x0,z0)*reach(x1,z1)<0;
      assert.ok(!blocked,`path ${path[i-1]} -> ${path[i]} crosses fence ${[x0,z0,x1,z1]}`);
    }
  }
});
test('every gap in the Charles Street and Beacon fences has its pair of gate piers',()=>{
  for(const {axis,fixed,lo,hi,id} of PARK_ENTRANCES){
    const ends=PARK_FENCE_RUNS.flatMap(([x0,z0,x1,z1])=>[[x0,z0],[x1,z1]]);
    for(const at of [lo,hi])assert.ok(ends.some(([x,z])=>axis==='z'?x===fixed&&z===at:x===at&&z===fixed),id+' pier must end a fence run');
  }
});
test('the monument and fountain carry the figures they are known for',()=>{
  const statue=read('js/world/statue.js'),landmarks=read('js/world/landmarks.js');
  for(const name of ['peace','sailor','history','soldier','america','neptune','amphitrite','acis','galatea']){
    assert.match(statue,new RegExp('^  '+name+': |\\b'+name+': \\(\\)','m'));
    assert.ok(landmarks.includes("'"+name+"'"),name+' must be placed');
  }
  assert.doesNotMatch(landmarks,/monumentFigure|fountainFigure/);
});
test('limbs and roots take the bark of the tree they grow from',()=>{
  assert.match(read('js/world/trees.js'),/S\.elmBark = source;/);
  assert.match(read('js/world/trees.js'),/metalness = 0; o\.material\.roughness = 1/,'leaves must not mirror the sky');
  assert.match(read('js/world/trees.js'),/transparent = false; o\.material\.depthWrite = true; o\.material\.alphaTest/,'crowns must be opaque cutouts, or snow skips them');
  assert.match(read('js/systems/canopy.js'),/map: S\.elmBark\?\.map \|\| barkTex\(\)/);
});
test('Washington rides a sculpted horse on a pedestal players can climb the steps of',()=>{
  const statue=read('js/world/statue.js'),landmarks=read('js/world/landmarks.js');
  assert.match(statue,/FIGURES\.washington = washington;/);
  assert.match(landmarks,/statueGroup\(\[\{ name: 'washington'/);
  const steps=eval(landmarks.match(/const WASHINGTON_STEPS = (\[\[.*\]\]);/)[1]);
  steps.forEach(([,,top],i)=>assert.ok(top-(steps[i-1]?.[2]??0)<=.25,'each step stays a step'));
  assert.match(landmarks,/for \(const \[l, w, top\] of WASHINGTON_STEPS\)\s+S\.platformBoxes\.push/);
});
test('daylight cannot turn the lagoon to milk',()=>{
  const day=read('js/systems/daycycle.js');
  assert.match(day,/const reflection = THREE\.MathUtils\.lerp\(Math\.min\(2\.3, \.5 \/ Math\.max\(\.05, skyLight\)\)/);
  for(const mat of ['S.waterMat','pond'])assert.ok(day.includes(mat+'.envMapIntensity = reflection'),mat+' must follow the sky');
});
test('all three shopping streets are built from one block with shops at the pavement',()=>{
  const walls=read('js/world/streetwalls.js');
  assert.equal(walls.match(/shopBlock\(out, \{/g).length,3); // the unit itself, the park rows, Tremont
  assert.doesNotMatch(walls,/cityRelief/);
});
test('the Green Monster wears its scoreboard on the surface the squirrel climbs',()=>{
  const craft=read('js/systems/fenway-craft.js');
  assert.match(craft,/new THREE\.Mesh\(ramp,new THREE\.MeshStandardMaterial\(\{map:monsterFace\(\)/);
  assert.doesNotMatch(craft,/enamel\(group,\{title:'GREEN MONSTER'/,'a sign behind the slope is never seen');
});

import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {test} from 'node:test';
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const manifest=JSON.parse(read('assets/model-provenance.json'));
const byFile=new Map(manifest.assets.flatMap(a=>a.files.map(f=>[f,a])));

test('every park visitor model is a verified CC0 Quaternius item with its exact source',()=>{
  const humans=read('js/systems/humans.js');
  const urls=[...humans.matchAll(/'(assets\/models\/[A-Za-z]+\.glb)'/g)].map(m=>m[1]);
  assert.ok(new Set(urls).size>=5,'at least five distinct visitor figures');
  for(const u of urls){
    const a=byFile.get(u);
    assert.ok(a,u+' registered');
    assert.equal(a.status,'verified',u);
    assert.equal(a.author,'Quaternius',u);
    assert.match(a.url,/^https:\/\/poly\.pizza\/m\/[A-Za-z0-9]+$/,u);
    assert.match(a.sourceFileUrl,/^https:\/\/static\.poly\.pizza\/[0-9a-f-]{36}\.glb$/,u);
    assert.match(a.license,/^CC0/,u);
  }
});

test('dogs use verified item-level provenance and darker coats tint the atlas',()=>{
  for(const f of ['assets/models/Dog.glb','assets/models/ShibaInu.glb'])
    assert.equal(byFile.get(f).status,'verified',f);
  const dogs=read('js/systems/dogs.js');
  assert.match(dogs,/if \(!isShiba\) tintCoat\(m, d\.profile\.coat\)/);
});

test('park lamps are code-built Boston post lanterns, not the Halloween gallows asset',()=>{
  const props=read('js/world/props.js');
  assert.doesNotMatch(props,/PostLantern\.glb/);
  assert.ok(!existsSync(new URL('../assets/models/PostLantern.glb',import.meta.url)));
  assert.ok(!manifest.assets.some(a=>a.id==='lantern'));
  assert.match(props,/function lampIronGeometry\(\)/);
  // roof stays at the crows' 3.3 m perch height
  assert.match(read('js/systems/crows.js'),/PERCH_LIFT = 3\.3/);
  assert.match(props,/maxY: gy \+ 3\.3 \}/);
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../js/world/entrance-layout.js',import.meta.url),'utf8');
const {PARK_ENTRANCES,makeParkEntranceLayout,makeGateLeaves,GATE_LEAF}=
 await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
test('three Garden and four Common openings get pairs of stone piers',()=>{
  const {piers,signs}=makeParkEntranceLayout(()=>0);
  assert.equal(PARK_ENTRANCES.length,7);
  assert.equal(piers.length,14);
  assert.equal(signs.length,7);
  assert.equal(piers.filter(p=>p.park==='garden').length,6);
});
test('all existing gaps stay open with 3m or more between stone volumes',()=>{
  const {piers}=makeParkEntranceLayout(()=>0);
  for(const gate of PARK_ENTRANCES){
    const pair=piers.filter(p=>p.id===gate.id);
    assert.equal(pair.length,2);
    const clearance=gate.hi-gate.lo-(pair[0].size+pair[1].size)/2;
    assert.ok(clearance>=3);
    if(gate.axis==='z'){
      assert.equal(pair[0].z,gate.lo);assert.equal(pair[1].z,gate.hi);
      assert.equal(pair[0].x,gate.fixed);
    }else{
      assert.equal(pair[0].x,gate.lo);assert.equal(pair[1].x,gate.hi);
      assert.equal(pair[0].z,gate.fixed);
    }
  }
});
test('piers share the real sampled ground and produce finite collisions',()=>{
  const terrain=(x,z)=>.08*x + .05*z;
  const {piers,signs}=makeParkEntranceLayout(terrain);
  for(const p of piers){
    assert.equal(p.y,terrain(p.x,p.z));
    assert.equal(p.collision.maxY,p.y+2.14);
    assert.ok(p.collision.maxX>p.collision.minX);
    assert.ok(p.collision.maxZ>p.collision.minZ);
  }
  for(const sign of signs)assert.ok(Number.isFinite(sign.x+sign.y+sign.z));
});
test('broken heights or closed entrances fail instead of creating phantom walls',()=>{
  assert.throws(()=>makeParkEntranceLayout(()=>NaN),/nonfinite/);
  assert.throws(()=>makeParkEntranceLayout(()=>0,[{
    id:'bad',park:'garden',axis:'z',fixed:0,lo:0,hi:1
  }]),/invalid/);
  assert.throws(()=>makeParkEntranceLayout(null),/terrain/);
});

test('each opening has two gate leaves swung clear into its own park',()=>{
  const terrain=(x,z)=>.03*x+.02*z,leaves=makeGateLeaves(terrain);
  assert.equal(leaves.length,PARK_ENTRANCES.length*2);
  for(const gate of PARK_ENTRANCES){
    const pair=leaves.filter(l=>l.id===gate.id);
    assert.equal(pair.length,2);
    const inward=gate.axis==='x'?1:gate.park==='garden'?-1:1;
    for(const leaf of pair){
      const across=gate.axis==='z'?[leaf.x0,leaf.x1]:[leaf.z0,leaf.z1];
      assert.ok((across[1]-across[0])*inward>2.2,gate.id+' must open into the park');
      assert.ok(Math.abs(Math.hypot(leaf.x1-leaf.x0,leaf.z1-leaf.z0)-GATE_LEAF.width)<1e-9);
      // the wall ends where the iron ends, on the ground it stands on
      assert.equal(leaf.wall.maxY0,terrain(leaf.x0,leaf.z0)+GATE_LEAF.sill+GATE_LEAF.hinge);
      assert.equal(leaf.rail.y1,leaf.wall.maxY1);
    }
    const along=l=>gate.axis==='z'?[l.z0,l.z1]:[l.x0,l.x1];
    const passage=Math.min(...along(pair[1]))-Math.max(...along(pair[0]));
    assert.ok(passage>=gate.hi-gate.lo-1.8,gate.id+' passage '+passage);
  }
});

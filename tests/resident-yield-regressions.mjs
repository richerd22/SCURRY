import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const load=name=>import('data:text/javascript;base64,'+
  Buffer.from(readFileSync(new URL('../js/systems/'+name+'.js',import.meta.url))).toString('base64'));
const {residentBlocksStep}=await load('resident-yield-rules');
const {wildlifeStep}=await load('wildlife-step-rules');

test('walkers yield to active dogs and small wildlife ahead, not behind',()=>{
  const dog={pos:{x:.9,z:0},mesh:{visible:true}};
  const rabbit={x:.7,z:0,mesh:{visible:true}};
  assert.equal(residentBlocksStep(0,0,.48,0,dog,.75),true);
  assert.equal(residentBlocksStep(0,0,.48,0,rabbit,.75),true);
  assert.equal(residentBlocksStep(0,0,-.48,0,dog,.75),false);
  assert.equal(residentBlocksStep(0,0,.48,0,{...dog,mesh:{visible:false}},.75),false);
  assert.equal(residentBlocksStep(0,0,.48,0,{...rabbit,underground:true},.75),false);
});

test('a surface critter can sidestep a human or move out of an existing overlap',()=>{
  const human={x:.7,z:0,mesh:{visible:true}};
  const clear=(x,z)=>!residentBlocksStep(0,0,x,z,human,.6);
  assert.deepEqual(wildlifeStep(0,0,1,0,.25,clear),{x:0,z:.25});
  assert.equal(residentBlocksStep(.4,0,.25,0,human,.6),false);
});

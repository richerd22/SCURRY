import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=name=>readFileSync(new URL('../js/systems/'+name+'.js',import.meta.url),'utf8');
const load=name=>import('data:text/javascript;base64,'+Buffer.from(read(name)).toString('base64'));
const {rangerCanPursue,nextRangerState,rangerPursuitTarget}=await load('ranger-rules');
const {wildlifeStep}=await load('wildlife-step-rules');

test('ranger investigates a fixed last-seen point and then resumes patrol',()=>{
  const seen={x:3,z:4},player={x:15,z:20};
  assert.equal(nextRangerState('patrol',0,true,5,0,0),'chase');
  assert.equal(rangerPursuitTarget('chase',player,seen),player);
  assert.equal(nextRangerState('chase',0,false,5,0,0),'investigate');
  assert.equal(nextRangerState('investigate',0,false,5,0,1),'investigate');
  assert.equal(rangerPursuitTarget('investigate',player,seen),seen);
  assert.equal(nextRangerState('investigate',0,false,5,0,0),'patrol');
  assert.equal(nextRangerState('investigate',0,true,5,0,1),'chase');
  assert.equal(rangerCanPursue({climbing:true},true),false);
  assert.equal(rangerCanPursue({inBurrow:true},true),false);
  assert.equal(rangerCanPursue({},true),true);
});

test('ranger uses the ground obstacle solver for patrol and pursuit',()=>{
  assert.match(read('ranger'),/wildlifeStep\(pos\.x,pos\.z,target\.x,target\.z,speed\*dt,rangerFreeStep/);
  assert.match(read('ranger'),/resolveHorizontal\(rangerProbe,S\.solids,S\.solidBoxes,S\.walls/);
  const dryShoulder=(x,z)=>!(x>.2&&Math.abs(z)<.5);
  assert.deepEqual(wildlifeStep(0,0,2,0,.3,dryShoulder),{x:0,z:.3});
});

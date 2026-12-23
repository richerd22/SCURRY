import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const src=readFileSync(new URL('../js/systems/climb-gate.js',import.meta.url),'utf8');
const {climbJumpHeading, findTrunkGrip, mayAttachToTrunk, mayTransferToCanopy} =
  await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const tree={gy:0,trunkTop:8};
const player=()=>({pos:{y:0},grounded:true,climbing:null,climbRegrab:0});
test('grounded squirrel may scramble when running directly at trunk',()=>{
  const p=player();assert.equal(mayAttachToTrunk(p,tree,.8),true);
  assert.equal(mayAttachToTrunk(p,tree,.6),false);
  p.pos.y=-.35;assert.equal(mayAttachToTrunk(p,tree,.8),true,'downhill slope within body overlap grabs trunk');
  p.pos.y=-.5;assert.equal(mayAttachToTrunk(p,tree,.8),false,'below body overlap does not grab trunk');
});
test('jump-off cannot instantly reattach to same trunk',()=>{
  const p=player();p.grounded=false;p.pos.y=4;p.climbRegrab=.35;
  assert.equal(mayAttachToTrunk(p,tree,1),false);
  p.climbRegrab=0;assert.equal(mayAttachToTrunk(p,tree,.7),true);
});
test('airborne approach too low or too weak does not snap to trunk',()=>{
  const p=player();p.grounded=false;
  p.pos.y=.2;assert.equal(mayAttachToTrunk(p,tree,1),false);
  p.pos.y=2;assert.equal(mayAttachToTrunk(p,tree,.5),false);
  assert.equal(mayAttachToTrunk(p,tree,.51),true);
});
test('tree canopy height limit and already-climbing status remain respected',()=>{
  const p=player();p.pos.y=7.6;assert.equal(mayAttachToTrunk(p,tree,1),false);
  p.pos.y=2;p.climbing=tree;assert.equal(mayAttachToTrunk(p,tree,1),false);
});

test('grip matches bark contact on small trees and the wide Hollow trunk',()=>{
  const hollow={...tree,x:0,z:0,r:1.15,trunkRadius:1.3};
  const elm={...tree,x:3,z:0,r:.55,trunkRadius:.62};
  const p=player();
  p.pos={x:0,y:0,z:1.7};assert.equal(findTrunkGrip(p,[hollow],0,-1,.22),null);
  p.pos.z=1.52;assert.equal(findTrunkGrip(p,[hollow],0,-1,.22),hollow);
  assert.equal(findTrunkGrip(p,[hollow],1,-.15,.22),null,'a glancing pass is not a grip');
  assert.equal(findTrunkGrip(p,[hollow],0,-.1,.22),null,'stick drift is not a grip');
  p.pos={x:3,y:0,z:1.15};assert.equal(findTrunkGrip(p,[elm],0,-1,.22),null);
  p.pos.z=.84;assert.equal(findTrunkGrip(p,[elm],0,-1,.22),elm);
});

test('holding forward after a leap cannot grab the takeoff trunk after cooldown',()=>{
  const origin={...tree,x:3,z:0,trunkRadius:.62};
  const neighbor={...origin};
  const p={...player(),pos:{x:3,y:2,z:.84},grounded:false,climbDismount:origin};
  assert.equal(findTrunkGrip(p,[origin],0,-1,.22),null);
  assert.equal(findTrunkGrip(p,[origin,neighbor],0,-1,.22),neighbor);
  p.climbDismount=null;
  assert.equal(findTrunkGrip(p,[origin],0,-1,.22),origin);
});

test('jump follows an outward view but safely clears the trunk when aimed into it',()=>{
  assert.equal(climbJumpHeading(0,0),0);
  assert.equal(climbJumpHeading(0,Math.PI/2),0);
  const yaw=2.2, heading=climbJumpHeading(0,yaw);
  assert.ok(Math.abs(Math.sin(heading)+Math.sin(yaw))<1e-9);
  assert.ok(Math.cos(heading)>.3);
});

test('canopy exit requires actual support close to the tree top',()=>{
  assert.equal(mayTransferToCanopy(7.4,8,8),true);
  assert.equal(mayTransferToCanopy(7.4,0,8),false,
    'lawn fallback is not a valid platform at the top of a tree');
  assert.equal(mayTransferToCanopy(7.4,6.8,8),false,
    'unrelated low branch must not force a tree-top dismount');
  assert.equal(mayTransferToCanopy(7.4,9.5,8),false,
    'support above the reachable step cannot be auto-snapped');
  assert.equal(mayTransferToCanopy(NaN,8,8),false);
});

test('a squirrel already up on a crown walks across it, not into the trunk below',()=>{
  const leafy={...tree,x:0,z:0,trunkRadius:.62,trunkTop:9.6,crown:{y:8}};
  const p=player();p.pos={x:0,y:8,z:.84};
  assert.equal(findTrunkGrip(p,[leafy],0,-1,.22),null);
  p.pos.y=6;assert.equal(findTrunkGrip(p,[leafy],0,-1,.22),leafy,'climbing up from below still grips');
});

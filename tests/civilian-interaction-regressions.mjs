import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const src=readFileSync(new URL('../js/systems/civilian-interaction-rules.js',import.meta.url),'utf8');
const {canBegFrom,attentionYaw,picnicOwnerYaw}=await import(
  'data:text/javascript;base64,'+Buffer.from(src).toString('base64'));

test('begging reach follows the living actor and must still hold at release',()=>{
  const person={x:1,z:1,groundY:4,reach:1.9,mesh:{visible:true}};
  const player={pos:{x:2,z:1,y:4}};
  assert.equal(canBegFrom(person,player),true);
  assert.equal(canBegFrom({...person,x:6},player),false);
  assert.equal(canBegFrom(person,{...player,pos:{...player.pos,y:6}}),false);
  assert.equal(canBegFrom(person,{...player,inMBTA:true}),false);
  assert.equal(canBegFrom(person,{...player,onSwanBoat:true}),false);
  assert.equal(canBegFrom({...person,mesh:{visible:false}},player),false);
});

test('walkers hold their target through a pause and then face the path',()=>{
  assert.equal(attentionYaw(.4,2,1.3),1.3);
  assert.equal(attentionYaw(.4,.01,1.3),1.3);
  assert.equal(attentionYaw(.4,0,1.3),.4);
});

test('picnic owners turn relative to a stable facing',()=>{
  for(const side of [-1,1]){
    const base=1.4,away=picnicOwnerYaw(base,true,side);
    assert.equal(Math.sign(away-base),side);
    assert.equal(picnicOwnerYaw(base,false,side),base);
    assert.equal(picnicOwnerYaw(base,true,side),away);
  }
});

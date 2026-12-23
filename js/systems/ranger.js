// SCURRY - the ranger. Net, boots, and a deep personal commitment to the rules.
// Patrols the paths. Chases a ground squirrel who gets close, or one who was
// SPOTTED stealing. Bite his ankle to end the chase. If he nets you: fade out,
// wake up on the bandstand roof, stash raided by 25%. Relocated, never harmed.

import { deed } from './deeds.js';
import * as THREE from 'three';
import { S } from '../state.js';
import { visibleGroundHeight, inWater, onRoad } from '../world/world.js';
import { makeHuman, registerHumanActor, setActorRole } from './humans.js';
import { sfx } from './audio.js';
import { toast } from '../ui/hud.js';
import { isOnGroundLow } from './player.js';
import { RANGER_PATROL } from './civilian-patrol-rules.js';
import { RANGER_SEARCH_SECONDS, rangerCanPursue, nextRangerState, rangerPursuitTarget } from './ranger-rules.js';
import { createObstacleIndex, resolveHorizontal } from './collision.js';
import { wildlifeStep } from './wildlife-step-rules.js';

let ranger;
const PATROL = RANGER_PATROL;
const RANGER_RADIUS=.34;
const rangerProbe={x:0,y:0,z:0},rangerStep={x:0,z:0},patrolTarget={x:0,z:0};
let rangerObstacleIndex=null;
// Metres from the grip: pole above and below it, and the hoop's radius.
const NET_REACH=.95,NET_BUTT=.5,NET_HOOP=.36;
const HAT_AT=.72; // how far up the head the brim sits
// Upright and clear of the hat on patrol; levelled at the squirrel in a chase.
const NET_CARRY={x:.12,z:.3},NET_CHASE={x:1.2,z:.12};

export function buildRanger(scene) {
  const mesh = makeHuman(1.04);
  // ranger uniform: recolor torso green + add a hat and net
  const p = mesh.userData.parts;
  p.torso.material = new THREE.MeshStandardMaterial({ color: 0x39543c, roughness: 0.95 });
  // The hat's origin is the middle of its brim, so carryNet() can seat it.
  const hat = new THREE.Group(), felt = new THREE.MeshStandardMaterial({ color: 0x4a5a38, roughness: 1 });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.15, 0.13, 12), felt);
  crown.position.y = .065;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.02, 16), felt);
  crown.castShadow = brim.castShadow = true;
  hat.add(crown, brim);
  hat.position.y = 1.74; hat.userData.keep = true; mesh.add(hat);
  // The net. Its origin is the grip, so carryNet() can put it in the right
  // hand; the pole runs up from there and ends at the bottom of the hoop.
  const net = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, NET_REACH + NET_BUTT, 7),
    new THREE.MeshStandardMaterial({ color: 0x8a6a3c, roughness: .8 }));
  pole.position.y = (NET_REACH - NET_BUTT) / 2; net.add(pole);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(NET_HOOP, 0.026, 7, 24),
    new THREE.MeshStandardMaterial({ color: 0xbbbbbb, metalness: 0.6, roughness: 0.4 }));
  hoop.position.y = NET_REACH + NET_HOOP; net.add(hoop);
  const bagShape = new THREE.ConeGeometry(NET_HOOP, 0.62, 14, 4, true).rotateX(-Math.PI / 2);
  const bag = new THREE.Mesh(bagShape,
    new THREE.MeshStandardMaterial({ color: 0xf2efe4, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  bag.position.set(0, hoop.position.y, -0.31); net.add(bag);
  const cords = new THREE.Mesh(bagShape,
    new THREE.MeshBasicMaterial({ color: 0xd9d4c2, wireframe: true, transparent: true, opacity: 0.55 }));
  cords.position.copy(bag.position); net.add(cords);
  pole.castShadow = hoop.castShadow = true;
  net.rotation.set(NET_CARRY.x, 0, NET_CARRY.z);
  net.userData.keep = true;
  mesh.add(net);
  setActorRole(mesh, 'ranger');
  scene.add(mesh);
  ranger = {
    mesh,net,hat,wi:0,state:'patrol',stumble:0,searchTime:0,lastSeen:new THREE.Vector3(),moving:false,
    pos: new THREE.Vector3(PATROL[0][0], 0, PATROL[0][1]), phase: 1,
  };
  ranger.presence=registerHumanActor(mesh,ranger.pos.x,ranger.pos.z,RANGER_RADIUS);
  S.ranger = ranger;
}

export function rangerDist() {
  return ranger ? ranger.pos.distanceTo(S.player.pos) : 1e9;
}

export function updateRanger(dt) {
  if (!ranger) return;
  const P = S.player;
  const now = performance.now() / 1000;
  const dist = ranger.pos.distanceTo(P.pos);
  if (S.rangerAlert > 0) S.rangerAlert -= dt;
  if (ranger.stumble > 0) ranger.stumble -= dt;

  if(!rangerObstacleIndex)
    rangerObstacleIndex=createObstacleIndex(S.solids,S.solidBoxes,S.walls,RANGER_RADIUS);
  const before=ranger.state;
  if(before==='investigate')ranger.searchTime-=dt;
  const catchable=rangerCanPursue(P,isOnGroundLow());
  ranger.state=nextRangerState(before,ranger.stumble,catchable,dist,S.rangerAlert,ranger.searchTime);
  ranger.moving=false;
  if(ranger.state!==before){
    if(ranger.state==='chase'&&before!=='investigate')sfx.yelp();
    if(ranger.state==='investigate')ranger.searchTime=RANGER_SEARCH_SECONDS;
    if(ranger.state==='patrol'&&before==='investigate'){
      if (S.rangerAlert > 3) S.rangerAlert = 3;
      toast('you lost him. the trees remember their own.', 2.4);
    }
  }
  const target=rangerPursuitTarget(ranger.state,P.pos,ranger.lastSeen);
  if(ranger.state==='chase'){
    ranger.lastSeen.copy(target);
    ranger.moving=moveToward(target,5.7,dt);
    if(dist<1.15)netCatch();
  }else if(ranger.state==='investigate'){
    if(Math.hypot(target.x-ranger.pos.x,target.z-ranger.pos.z)>.55)
      ranger.moving=moveToward(target,2.5,dt);
    else ranger.mesh.rotation.y+=Math.sin(ranger.searchTime*4)*dt*1.8;
  }else if (ranger.stumble > 0) {
    // hopping on one foot, dignity gone
    ranger.mesh.position.y = ranger.pos.y + Math.abs(Math.sin(now * 10)) * 0.08;
  } else {
    let wp=PATROL[ranger.wi];
    if (Math.hypot(ranger.pos.x - wp[0], ranger.pos.z - wp[1]) < 2) ranger.wi = (ranger.wi + 1) % PATROL.length;
    wp=PATROL[ranger.wi];patrolTarget.x=wp[0];patrolTarget.z=wp[1];
    ranger.moving=moveToward(patrolTarget,1.7,dt);
  }

  ranger.pos.y = visibleGroundHeight(ranger.pos.x, ranger.pos.z); // rendered surface, v0.7.14
  ranger.presence.x=ranger.pos.x;ranger.presence.z=ranger.pos.z;
  if (ranger.stumble <= 0) ranger.mesh.position.copy(ranger.pos);
  else ranger.mesh.position.set(ranger.pos.x, ranger.mesh.position.y, ranger.pos.z);
  const speedF = ranger.state === 'chase' ? 10 : 5.5;
  const sw = ranger.moving?Math.sin(now*speedF+ranger.phase)*(ranger.state==='chase'?.55:.3):0;
  if (!ranger.mesh.userData.actor || !ranger.mesh.userData.actor.model) {
    const p = ranger.mesh.userData.parts;
    p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
    p.armL.rotation.x = -sw * 0.6;
  }
}

// Runs after the figure's animation and movement, so the grip never trails the
// hand. The figure faces +z, which puts the right hand on the -x side.
const grip = new THREE.Vector3(), knuckle = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
export function carryNet(dt) {
  if (!ranger) return;
  const { mesh, net } = ranger, actor = mesh.userData.actor;
  if (actor?.model) {
    ranger.palm ||= mesh.getObjectByName('PalmR') || mesh.getObjectByName('Palm.R');
    ranger.head ||= mesh.getObjectByName('Head');
    ranger.scalp ||= mesh.getObjectByName('Head_end');
    ranger.hand ||= mesh.getObjectByName('MiddleHandR') || mesh.getObjectByName('MiddleHand.R');
  }
  if (ranger.palm && ranger.hand) {
    mesh.updateWorldMatrix(true, true);
    ranger.palm.getWorldPosition(grip);
    grip.lerp(ranger.hand.getWorldPosition(knuckle), .6);
    net.position.copy(mesh.worldToLocal(grip));
    if (ranger.head && ranger.scalp) { // the hat sits on the head, wherever it leans
      mesh.worldToLocal(ranger.head.getWorldPosition(knuckle));
      mesh.worldToLocal(ranger.scalp.getWorldPosition(grip));
      ranger.hat.position.lerpVectors(knuckle, grip, HAT_AT);
      ranger.hat.quaternion.setFromUnitVectors(up, grip.sub(knuckle).normalize());
    }
  } else {
    const arm = mesh.userData.parts.armL; // the stand-in's -x arm
    arm.updateMatrix();
    net.position.copy(grip.set(0, -.28, .04).applyMatrix4(arm.matrix));
  }
  const chasing = ranger.state === 'chase', k = Math.min(1, dt * 6);
  const swipe = chasing ? Math.sin(performance.now() / 1000 * 10) * .14 : 0;
  net.rotation.x += ((chasing ? NET_CHASE : NET_CARRY).x + swipe - net.rotation.x) * k;
  net.rotation.z += ((chasing ? NET_CHASE : NET_CARRY).z - net.rotation.z) * k;
}

function moveToward(target, speed, dt) {
  const pos=ranger.pos;
  const next=wildlifeStep(pos.x,pos.z,target.x,target.z,speed*dt,rangerFreeStep,1,rangerStep);
  const dx=next.x-pos.x,dz=next.z-pos.z;
  if(Math.hypot(dx,dz)<.0001)return false;
  pos.x=next.x;pos.z=next.z;
  const targetYaw = Math.atan2(dx, dz);
  let dy = targetYaw - ranger.mesh.rotation.y;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  ranger.mesh.rotation.y += dy * Math.min(1, dt * 7);
  return true;
}

function rangerFreeStep(x,z) {
  if(inWater(x,z)||onRoad(x,z))return false;
  rangerProbe.x=x;rangerProbe.z=z;rangerProbe.y=visibleGroundHeight(x,z);
  resolveHorizontal(rangerProbe,S.solids,S.solidBoxes,S.walls,RANGER_RADIUS,null,rangerObstacleIndex);
  return Math.hypot(rangerProbe.x-x,rangerProbe.z-z)<.003;
}

function netCatch() {
  // Multiple threats or close-range frame repeats cannot raid stash again
  // while a relocation is fading or its landing grace is active.
  if (S.relocating || S.catchGrace > 0) return;
  sfx.caught();
  const lost = Math.floor(S.stash * 0.25);
  S.stash -= lost;
  S.rangerAlert = 0;
  ranger.state = 'patrol';
  ranger.moving=false;
  if (S.onStashChange) S.onStashChange();
  if (S.fadeCatch) S.fadeCatch(lost, { grounded: true, landing: 'Bandstand roof' });
}

export function biteRanger() {
  const P = S.player.pos;
  if (ranger && ranger.pos.distanceTo(P) < 1.6 && ranger.stumble <= 0) {
    ranger.stumble = 3.2;
    ranger.state = 'patrol';
    S.rangerAlert = 0;
    sfx.yelp();
    deed('ankle');
    toast('ANKLE BITTEN. the ranger hops. freedom.', 2.6);
    return true;
  }
  return false;
}

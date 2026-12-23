// SCURRY - humans. Path wanderers, bench sitters (beg targets), picnic
// blanket owners (they look away... mostly), cart vendor.
// Visuals: five CC0 Quaternius visitors (Man, Woman, Woman Casual, Man in
// Suit, Woman in Dress; one shared rig with Walk/Sitting/Idle clips) swap in
// when they load, clothes recoloured per visitor; the code-built figures stay
// as the fallback.

import * as THREE from 'three';
import { S } from '../state.js';
import { groundHeight, visibleGroundHeight, PATHS } from '../world/world.js';
import { buildSeating, seatedLegStance, updateSeating } from './seating.js';
import { claimSeat, releaseSeat, seatedOriginY } from './seating-rules.js';
import { tossFood } from './food.js';
import { surfaceAt } from './player.js';
import { sfx } from './audio.js';
import { toast } from '../ui/hud.js';
import { stageParkModel, cloneModel, findClip, fitModel, shadowify } from './models.js';
import { parkShift, actorVisible } from './park-shifts.js';
import { civilianWildlifeReaction, civilianReactionSeconds } from './civilian-wildlife-rules.js';
import { CIVILIAN_PATH_INDICES } from './civilian-patrol-rules.js';
import { BEG_SECONDS, canBegFrom, attentionYaw, picnicOwnerYaw } from './civilian-interaction-rules.js';
import { residentBlocksStep } from './resident-yield-rules.js';

const SKIN = [0xe8b98f, 0xc98a5e, 0x8a5a34, 0xf0cba8, 0x6e4525];
const SHIRT = [0xb84a4a, 0x4a6eb8, 0x4a9a5e, 0xd9c84a, 0x7a4a9a, 0xe8e4da, 0x3a8a9a, 0xd97f3b];
const PANTS = [0x3a4050, 0x5a4632, 0x2c2c34, 0x6e6e5a, 0x44586e];
let ci = 0;
function pick(arr) { return arr[(ci = (ci * 7 + 3) % 997) % arr.length]; }

// ---- actor registry: every human group, with the role its model should play
const actors = [];
const SEATED_TIME = .60;
const seatedHips = new Map();
export function setActorRole(group, role) {
  const a = actors.find((x) => x.group === group);
  if (a) { a.role = role; applyActorClip(a); }
}
function registerActor(group) {
  const a = { group, role: 'idle', mixer: null, actions: null, currentAction: null, model: false };
  group.userData.actor = a;
  actors.push(a);
  return a;
}
function playActorClip(a, name, start = 0, once = false) {
  if (!a.actions) return;
  const next = a.actions[name];
  if (!next || a.currentAction === next) return;
  const prev = a.currentAction;
  if (prev) prev.fadeOut(0.25);
  next.reset();
  if (once) {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  }
  next.time = start;
  if (prev) next.fadeIn(0.25).play();
  else { next.play(); a.mixer.update(0); }
  a.currentAction = next;
}
function applyActorClip(a) {
  if (!a.mixer) return;
  if (a.role === 'walk') playActorClip(a, 'Walk');
  else if (a.role === 'seating' || a.role === 'sit') playActorClip(a, 'Sitting', a.role === 'sit' ? SEATED_TIME : 0, true);
  else if (a.role === 'rising') playActorClip(a, 'Standing', 0, true);
  else if (a.role === 'ranger') playActorClip(a, !S.ranger?.moving ? 'Idle' : S.ranger.state === 'chase' ? 'Run' : 'Walk');
  else playActorClip(a, 'Idle');
}
// Five CC0 Quaternius park visitors share one HumanArmature rig and clip set
// (Walk/Run/Idle/Sitting/Standing), so any actor can wear any of them. Each
// template loads once; an actor swaps in the moment its own figure arrives.
const PEOPLE = [
  'assets/models/Man.glb', 'assets/models/Woman.glb', 'assets/models/WomanCasual.glb',
  'assets/models/ManSuit.glb', 'assets/models/WomanDress.glb',
];
const RANGER_MODEL = 'assets/models/Man.glb';
// Clothing materials that take a per-visitor colour; skin, hair and eyes keep
// the model's own palette.
const CLOTH = { Shirt: SHIRT, Dress: SHIRT, LightJacket: SHIRT, Jacket: PANTS, Pants: PANTS };
let personIndex = 0;
export function personModelFor(index, role) {
  return role === 'ranger' ? RANGER_MODEL : PEOPLE[index % PEOPLE.length];
}
function dressPerson(m, a) {
  const tint = a.role === 'ranger' ? new THREE.Color(0.72, 0.85, 0.66) : null;
  m.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const palette = CLOTH[o.material.name];
    if (!tint && !palette) return;
    o.material = o.material.clone();
    if (tint) o.material.color.multiply(tint);
    else o.material.color.setHex(pick(palette)).multiplyScalar(1.15);
  });
}

function poseBlanketOwner(a, model) {
  const action = a.actions.Sitting;
  if (!action) return false;
  const g = a.group;
  const joint = (name, side) => model.getObjectByName(name + side) || model.getObjectByName(name + '.' + side);
  const legs = ['L', 'R'].map((side, i) => ({
    outward: i === 0 ? 1 : -1,
    hip: joint('UpperLeg', side), knee: joint('LowerLeg', side), foot: joint('Foot', side),
  }));
  if (legs.some(({ hip, knee, foot }) => !hip || !knee?.children.length || !foot)) return false;
  const localPosition = bone => g.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
  for (const leg of legs) {
    leg.ankle = leg.knee.children[0];
    // The shoes have their own bone chain, not parented to the shins.
    leg.shoeOffset = localPosition(leg.foot).sub(localPosition(leg.ankle));
    leg.shoeRotation = leg.foot.getWorldQuaternion(new THREE.Quaternion());
  }
  action.play();
  action.time = SEATED_TIME;
  a.mixer.update(0);
  action.paused = true;

  const facing = g.getWorldQuaternion(new THREE.Quaternion());
  const worldRotation = (bone, rotation) => bone.quaternion.copy(
    bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
  function aim(bone, tip, direction) {
    const axis = tip.getWorldPosition(new THREE.Vector3())
      .sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
    const target = direction.normalize().applyQuaternion(facing);
    const turn = new THREE.Quaternion().setFromUnitVectors(axis, target);
    worldRotation(bone, turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
  }
  for (const { outward, hip, knee, ankle, foot, shoeOffset, shoeRotation } of legs) {
    aim(hip, knee, new THREE.Vector3(outward * .64, .12, .75));
    aim(knee, ankle, new THREE.Vector3(-outward * .38, -.275, .8));
    const shoe = g.localToWorld(localPosition(ankle).add(shoeOffset));
    foot.position.copy(foot.parent.worldToLocal(shoe));
    worldRotation(foot, shoeRotation);
  }
  const hips = localPosition(legs[0].hip).lerp(localPosition(legs[1].hip), .5);
  model.position.x -= hips.x;
  model.position.z -= hips.z;
  g.updateMatrixWorld(true);
  const soles = new THREE.Box3().setFromObject(model, true).min.y;
  if (!Number.isFinite(soles)) return false;
  g.position.y += g.userData.blanketSeat.y - soles + .004;
  return true;
}

function seatRigHip(a, model, url) {
  const joint = side => model.getObjectByName('UpperLeg' + side) || model.getObjectByName('UpperLeg.' + side);
  const left = joint('L'), right = joint('R'), sitting = a.actions.Sitting;
  if (!left || !right || !sitting) return;
  sitting.play();
  sitting.time = SEATED_TIME;
  a.mixer.update(0);
  const midpoint = left.getWorldPosition(new THREE.Vector3()).lerp(right.getWorldPosition(new THREE.Vector3()), .5);
  seatedHips.set(url, a.group.worldToLocal(midpoint));
  sitting.stop();
}

function visitorLegs(a, model) {
  return ['L', 'R'].map(side => {
    const joint = name => model.getObjectByName(name + side) || model.getObjectByName(name + '.' + side);
    return { hip: joint('UpperLeg'), knee: joint('LowerLeg'), foot: joint('Foot'),
      stance: seatedLegStance(a.personIndex, side), hipBase: new THREE.Quaternion(),
      kneeBase: new THREE.Quaternion(), footBase: new THREE.Vector3() };
  }).filter(({ hip, knee, foot }) => hip && knee?.children.length && foot);
}

const boneAxis = new THREE.Vector3();
const boneTurn = new THREE.Quaternion();
const facing = new THREE.Quaternion();
const parentFacing = new THREE.Quaternion();
const ankleBefore = new THREE.Vector3(), ankleAfter = new THREE.Vector3(), shoe = new THREE.Vector3();
function turnJoint(joint, x, y, angle) {
  boneAxis.set(x, y, 0).applyQuaternion(facing)
    .applyQuaternion(joint.parent.getWorldQuaternion(parentFacing).invert());
  joint.quaternion.premultiply(boneTurn.setFromAxisAngle(boneAxis, angle));
}

function applyVisitorStance(a) {
  a.group.getWorldQuaternion(facing);
  for (const { hip, knee, foot, stance, hipBase, kneeBase, footBase } of a.seatLegs) {
    hipBase.copy(hip.quaternion);
    kneeBase.copy(knee.quaternion);
    footBase.copy(foot.position);
    const ankle = knee.children[0];
    ankle.getWorldPosition(ankleBefore);
    turnJoint(hip, 0, 1, stance.yaw);
    turnJoint(knee, 1, 0, stance.pitch);
    // Shoes have independent tracks and must follow the displaced ankles.
    foot.getWorldPosition(shoe).add(ankle.getWorldPosition(ankleAfter).sub(ankleBefore));
    foot.position.copy(foot.parent.worldToLocal(shoe));
  }
  a.hasStance = true;
}

function removeVisitorStance(a) {
  for (const { hip, knee, foot, hipBase, kneeBase, footBase } of a.seatLegs) {
    hip.quaternion.copy(hipBase);
    knee.quaternion.copy(kneeBase);
    foot.position.copy(footBase);
  }
  a.hasStance = false;
}

function setSeatLook(mesh, angle) {
  const a = mesh.userData.actor;
  const head = a.model ? a.seatHead : mesh.userData.parts.head;
  if (!head) return;
  head.rotateY(angle);
  a.seatLook = angle;
}

function attachPersonModel(a) {
  const url = personModelFor(a.personIndex, a.role);
  a.modelUrl = url;
  // Hold the stand-in back while its figure loads, so nobody flashes up as a
  // stack of boxes. It only steps in when the figure cannot be used.
  const standIn = a.group.children.filter(c => !c.userData.keep && c.visible);
  const show = (on) => { for (const c of standIn) c.visible = on; };
  if (a.role !== 'ranger') show(false); // the ranger's hat needs a head under it
  stageParkModel(url, (tpl) => {
    const m = cloneModel(tpl);
    fitModel(m, tpl, 1.78);
    shadowify(m);
    dressPerson(m, a);
    return m;
  }, (m, tpl) => {
    if (a.model || a.modelUrl !== url) return;
    a.group.add(m);
    a.mixer = new THREE.AnimationMixer(m);
    a.actions = {};
    for (const name of ['Walk', 'Run', 'Idle', 'Sitting', 'Standing']) {
      const clip = findClip(tpl.animations, name);
      if (clip) a.actions[name] = a.mixer.clipAction(clip);
    }
    const blanketSeat = a.group.userData.blanketSeat;
    if (blanketSeat && !poseBlanketOwner(a, m)) {
      m.removeFromParent();
      a.mixer = a.actions = null;
      return;
    }
    a.model = true;
    show(false);
    if (!blanketSeat) {
      if (a.group.userData.seatVisitor) {
        if (!seatedHips.has(url)) seatRigHip(a, m, url);
        a.seatedHip = seatedHips.get(url);
        a.seatHead = m.getObjectByName('Head');
        a.seatLegs = visitorLegs(a, m);
        a.group.userData.parts.head.rotation.y = 0;
        a.seatLook = 0;
      }
      applyActorClip(a);
    }
  }).then(() => show(!a.model));
}
// Defer the swap one microtask so setActorRole (ranger) lands first.
function queuePersonModel(a) {
  Promise.resolve().then(() => attachPersonModel(a));
}

export function makeHuman(scale = 1) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: pick(SKIN), roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({ color: pick(SHIRT), roughness: 0.95 });
  const pants = new THREE.MeshStandardMaterial({ color: pick(PANTS), roughness: 0.95 });
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.8, 0.18), pants);
  legL.position.set(-0.11, 0.4, 0); legL.castShadow = true;
  const legR = legL.clone(); legR.position.x = 0.11;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.65, 0.24), shirt);
  torso.position.y = 1.12; torso.castShadow = true;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.13), shirt);
  armL.position.set(-0.3, 1.12, 0);
  const armR = armL.clone(); armR.position.x = 0.3;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), skin);
  head.position.y = 1.66; head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 6, 0, Math.PI * 2, 0, 1.4),
    new THREE.MeshStandardMaterial({ color: pick([0x2c2018, 0x5a4028, 0x9a8a7a, 0x1a1a1a, 0xb84a2a]), roughness: 1 }));
  hair.position.y = 1.69;
  g.add(legL, legR, torso, armL, armR, head, hair);
  g.scale.setScalar(scale);
  g.userData.parts = { legL, legR, armL, armR, torso, head, hair };
  const a = registerActor(g);
  a.personIndex = personIndex++;
  queuePersonModel(a);
  return g;
}

function setSeatPose(h, role, stride = 0) {
  const a = h.userData.actor;
  if (a.role !== role) setActorRole(h, role);
  if (a.model) return;
  const p = h.userData.parts;
  const sitting = role === 'sit' || role === 'seating';
  const swing = Math.sin(stride) * .5;
  p.legL.rotation.x = sitting ? -1.5 : swing;
  p.legR.rotation.x = sitting ? -1.5 : -swing;
  p.armL.rotation.x = -swing * .7;
  p.armR.rotation.x = swing * .7;
  p.legL.position.set(-0.11, sitting ? .52 : .4, sitting ? .3 : 0);
  p.legR.position.set(0.11, sitting ? .52 : .4, sitting ? .3 : 0);
  if (h.userData.seatVisitor) {
    for (const [side, leg] of [['L', p.legL], ['R', p.legR]]) {
      const stance = seatedLegStance(a.personIndex, side);
      leg.rotation.y = sitting ? stance.yaw : 0;
      if (sitting) leg.rotation.x += stance.pitch * .6;
    }
  }
  p.torso.position.y = sitting ? .78 : 1.12;
  p.armL.position.y = p.armR.position.y = sitting ? .8 : 1.12;
  p.head.position.y = sitting ? 1.3 : 1.66;
  p.hair.position.y = sitting ? 1.33 : 1.69;
  if (sitting && h.userData.blanketSeat) {
    p.legL.rotation.x = p.legR.rotation.x = -Math.PI / 2;
    p.legL.position.y = p.legR.position.y = .58;
    p.torso.position.y = .815;
  }
}

const wanderers = [];
let pendingToss=null;
let nightWorker=null;
const humanActors=[];

export function passerbyDebugState() {
  return wanderers.map((w,id)=>({id,x:w.x,y:w.groundY,z:w.z,yaw:w.mesh.rotation.y,
    visible:w.mesh.visible,cooldown:w.cooldown,begging:pendingToss?.actor===w,
    role:w.mesh.userData.actor?.role}));
}

export function registerHumanActor(mesh, x, z, r=.34) {
  const actor={mesh,x,z,r};
  humanActors.push(actor);
  return actor;
}

export function buildHumans(scene) {
  S.humanActors=humanActors;
  buildSeating(scene, { makeHuman, setPose: setSeatPose, setLook: setSeatLook, registerHumanActor, startBeg, canOfferBeg });
  // wanderers on the path network
  const loopIdx = CIVILIAN_PATH_INDICES; // proven dry at every 35cm; never cross Frog Pond
  for (let i = 0; i < 9; i++) {
    const h = makeHuman(0.93 + Math.random() * 0.15);
    setActorRole(h, 'walk');
    scene.add(h);
    const path=PATHS[loopIdx[i % loopIdx.length]];
    const w={
      mesh:h,path,seg:i%Math.max(1,path.length-1),t:(i*.217)%1,dir:1,
      speed:.05+(i%4)*.009,phase:i*1.53, cooldown:0, pause:0,
      pauseCooldown:0,lookYaw:0,x:path[0][0],z:path[0][1],
      groundY:groundHeight(path[0][0],path[0][1]),reach:1.9,interactable:null,
    };
    wanderers.push(w);
    w.presence=registerHumanActor(h,w.x,w.z,.34);
    const it={
      x:w.x,z:w.z,y:w.groundY,r:w.reach,
      label:()=>canOfferBeg(w)?'E - beg from passerby':null,
      action:()=>{
        if(startBeg(w))toast('the passerby stops to see what a squirrel wants.',1.8);
      }
    };
    w.interactable=it;S.interactables.push(it);
  }
  // blanket owners
  for (const b of S.blankets) {
    for (const [k, slot] of b.seats.entries()) {
      const h = makeHuman(0.95);
      h.userData.blanketSeat = slot;
      h.position.set(slot.x, seatedOriginY(slot, h.scale.y, false), slot.z);
      h.rotation.y = slot.rotY;
      setSeatPose(h, 'sit');
      scene.add(h);
      const owner = registerHumanActor(h, slot.x, slot.z, .34);
      owner.stage = 'sitting';
      b['owner' + k] = owner;
    }
  }
  // pretzel vendor
  if (S.pretzelCart) {
    const v = makeHuman(1.0);
    setActorRole(v, 'idle');
    const cp = S.pretzelCart;
    v.position.set(cp.x - 0.4, visibleGroundHeight(cp.x - 0.4, cp.z - 1.3), cp.z - 1.3);
    v.rotation.y = 2.6;
    scene.add(v);
    const vendor = { mesh: v, x: cp.x - 0.4, z: cp.z - 1.3, groundY:cp.y,reach:2.6,
      cooldown: 0, phase: 0, vendor: true };
    S.interactables.push({
      x: vendor.x, z: vendor.z, y: cp.y, r: vendor.reach,
      label: () => canOfferBeg(vendor) ? 'E - beg (vendor)' : null,
      action: () => startBeg(vendor),
    });
    S.vendor = vendor;
    vendor.presence=registerHumanActor(v,vendor.x,vendor.z,.34);
  }
  // One late-shift park worker, not nine tourists picnicking at 3 AM.
  const nw=makeHuman(1.02);setActorRole(nw,'walk');scene.add(nw);
  nightWorker={mesh:nw,baseX:-27,baseZ:-88};
  nightWorker.presence=registerHumanActor(nw,-27,-88,.34);
  S.nightWorker=nw;
  S.interactables.push({
    x:-27,z:-88,y:groundHeight(-27,-88),r:1.8,
    label:()=>nw.visible&&!S.player.inMBTA?'E - greet night-shift worker':null,
    action:()=>{if(nw.visible&&Math.hypot(S.player.pos.x+27,S.player.pos.z+88)<2)
      toast('night shift. someone keeps the Common looking good.',2.4);},
  });
}

function canOfferBeg(actor) {
  return !pendingToss&&S.player.begging<=0&&actor.cooldown<=0&&canBegFrom(actor,S.player);
}

function startBeg(actor) {
  const P = S.player;
  if (!canOfferBeg(actor)) return false;
  P.begging = BEG_SECONDS;
  actor.cooldown = 26;
  pendingToss={actor,timer:BEG_SECONDS};
  sfx.squeak();
  return true;
}

function walkerYields(x,z,tx,tz) {
  for(const dog of S.dogPositions||[]){
    if(residentBlocksStep(x,z,tx,tz,dog,.58+.22*dog.profile.scale))return true;
  }
  for(const animal of S.wildlifeActors||[]){
    if(residentBlocksStep(x,z,tx,tz,animal,.58+animal.radius))return true;
  }
  return false;
}

export function updateHumans(dt) {
  const now = performance.now() / 1000;
  const shift=parkShift(S.timeHours);
  if(nightWorker){
    nightWorker.mesh.visible=shift.nightWorker;
    if(shift.nightWorker){
      const x=nightWorker.baseX+Math.sin(now*.35)*1.05;
      const z=nightWorker.baseZ+Math.cos(now*.35)*.4;
      nightWorker.mesh.position.set(x,visibleGroundHeight(x,z),z);
      nightWorker.mesh.rotation.y=Math.sin(now*.2)*.9;
      nightWorker.presence.x=x;nightWorker.presence.z=z;
    }
  }
  // sourced-model actors: advance mixers, keep the ranger's clip honest
  for (const a of actors) {
    if (a.seatLook) {
      setSeatLook(a.group, -a.seatLook);
      a.seatLook = 0;
    }
    if (!a.group.visible || !a.mixer || a.group.userData.blanketSeat) continue;
    if (a.role === 'ranger') applyActorClip(a);
    if (a.hasStance) removeVisitorStance(a);
    a.mixer.update(dt);
    if (a.role === 'sit' && a.seatLegs) applyVisitorStance(a);
  }
  updateSeating(dt, shift.sitters);
  if (S.vendor) {
    const v = S.vendor;
    v.mesh.visible = shift.vendor;
    if (v.cooldown > 0) v.cooldown -= dt;
    v.mesh.rotation.z = Math.sin(now * 0.8 + v.phase) * 0.02;
  }
  for (let wi=0;wi<wanderers.length;wi++) {
    const w=wanderers[wi];
    w.mesh.visible=actorVisible(wi,wanderers.length,shift.walkers);
    w.cooldown=Math.max(0,w.cooldown-dt);
    w.pauseCooldown=Math.max(0,w.pauseCooldown-dt);
    w.pause=Math.max(0,w.pause-dt);
    const begging=pendingToss?.actor===w;
    const line = w.path;
    let a = line[w.seg], b = line[(w.seg + 1) % line.length];
    if (!a || !b) continue;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const px=a[0]+(b[0]-a[0])*w.t,pz=a[1]+(b[1]-a[1])*w.t;
    const ahead=w.dir*.48/segLen;
    const yielding=!begging&&w.mesh.visible&&w.pause<=0&&walkerYields(px,pz,
      px+(b[0]-a[0])*ahead,pz+(b[1]-a[1])*ahead);
    if(!begging&&w.pause<=0&&!yielding)w.t += w.dir * w.speed * dt * 10 / segLen;
    if (w.t > 1) {
      if (w.seg >= line.length - 2 && line === PATHS[0]) { w.seg = 0; w.t = 0; } // perimeter wraps
      else if (w.seg >= line.length - 2) { w.dir = -1; w.t = 1; }
      else { w.seg++; w.t = 0; }
    } else if (w.t < 0) {
      if (w.seg <= 0) { w.dir = 1; w.t = 0; } else { w.seg--; w.t = 1; }
    }
    // Segment boundary may have changed above: recalculate endpoints
    // before painting the actor, otherwise a one-frame path discontinuity.
    a=line[w.seg];b=line[(w.seg+1)%line.length];
    const x = a[0] + (b[0] - a[0]) * w.t, z = a[1] + (b[1] - a[1]) * w.t;
    const gy = visibleGroundHeight(x, z); // walkers tread the rendered path/lawn, v0.7.14
    w.x=x;w.z=z;w.groundY=gy;
    w.presence.x=x;w.presence.z=z;
    w.interactable.x=x;w.interactable.z=z;w.interactable.y=gy;
    const pathYaw=Math.atan2((b[0]-a[0])*w.dir,(b[1]-a[1])*w.dir);
    // Everyone now notices actual nearby animals: quiet curiosity at
    // squirrels, longer stillness for cottontails and a slight path turn
    // away from a close rat. No crowd teleport or extra actor spawning.
    if(!begging&&w.mesh.visible&&w.pauseCooldown<=0&&w.pause<=0&&S.wildlifeActors){
      let nearby=null,best=Infinity,reaction=null;
      for(const v of S.wildlifeActors){
        if(v.underground||!v.mesh.visible)continue;
        const dist=Math.hypot(v.x-x,v.z-z);
        const observed=civilianWildlifeReaction(v.kind,dist);
        if(observed&&dist<best){best=dist;nearby=v;reaction=observed;}
      }
      if(nearby){
        w.pause=civilianReactionSeconds(reaction,nearby.kind);
        w.pauseCooldown=17+(wi%3)*2;
        w.lookYaw=Math.atan2(nearby.x-x,nearby.z-z);
        if(reaction==='avoid')w.dir*=-1;
      }
    }
    const stopped=begging||w.pause>0||yielding;
    w.mesh.position.set(x,gy+(stopped?0:Math.abs(Math.sin(now*7+w.phase))*.04),z);
    w.mesh.rotation.y=begging?Math.atan2(S.player.pos.x-x,S.player.pos.z-z):
      attentionYaw(pathYaw,w.pause,w.lookYaw);
    const role=stopped?'idle':'walk';
    if(w.mesh.userData.actor?.role!==role)setActorRole(w.mesh,role);
    if (!w.mesh.userData.actor || !w.mesh.userData.actor.model) {
      const p = w.mesh.userData.parts;
      const sw = stopped?0:Math.sin(now * 7 + w.phase) * 0.5;
      p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
      p.armL.rotation.x = -sw * 0.7; p.armR.rotation.x = sw * 0.7;
    }
  }
  // Picnics close overnight as a whole, including their food prompts.
  for (const b of S.blankets) {
    if(b.mesh)b.mesh.visible=shift.picnics;
    b.support.disabled = !shift.picnics;
    for (const [i, slot] of b.seats.entries()) {
      const owner = b['owner' + i];
      owner.mesh.visible = shift.picnics;
      if (shift.picnics && !slot.occupant) claimSeat(slot, owner);
      else if (!shift.picnics && slot.occupant) releaseSeat(slot, owner);
    }
    b.gazeTimer -= dt;
    if (b.gazeTimer <= 0) {
      b.lookingAway = Math.random() < 0.55;
      b.gazeTimer = 2.5 + Math.random() * 4.5;
      if (b.owner0) b.owner0.mesh.rotation.y = picnicOwnerYaw(b.seats[0].rotY, b.lookingAway, 1);
      if (b.owner1) b.owner1.mesh.rotation.y = picnicOwnerYaw(b.seats[1].rotY, b.lookingAway, -1);
    }
  }
  // resolve beg tosses
  if (pendingToss) {
    const { actor } = pendingToss;
    pendingToss.timer -= dt;
    if (S.relocating) pendingToss = null;
    else if (pendingToss.timer <= 0) {
      pendingToss = null;
      if (!canBegFrom(actor, S.player)) return;
      const P = S.player.pos;
      const type = actor.vendor ? 'pretzel' : actor.slot ? 'peanut' : ['acorn', 'peanut', 'sandwich', 'pretzel'][(Math.random() * 4) | 0];
      const from = actor.mesh.position.clone();
      from.y = actor.slot ? actor.slot.y + .45 : from.y + 1.2;
      const target = new THREE.Vector3(P.x + (Math.random() - 0.5), P.y, P.z + (Math.random() - 0.5));
      let floorY;
      if (actor.slot) {
        const playerFloor = surfaceAt(P.x, P.z, P.y, .08);
        floorY = surfaceAt(target.x, target.z, P.y, .08);
        if (floorY < playerFloor - .08) {
          target.x = P.x;
          target.z = P.z;
          floorY = playerFloor;
        }
      }
      tossFood(type, from, target, floorY);
      sfx.toss();
      if (Math.random() < 0.4) toast('a human finds you adorable. food acquired.', 2.2);
    }
  }
}

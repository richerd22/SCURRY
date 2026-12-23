// SCURRY - dogs. Three off-leash menaces. They chase a ground-level squirrel,
// bark up a fuss, and on contact knock your food loose and send you scrambling.
// A well-timed BITE (click) boops the nose and sends them off, feelings hurt.
// Visuals: CC0 Quaternius dogs (rigged + animated) swap in when they load;
// the code-built dog stays as the fallback.

import { deed } from './deeds.js';
import * as THREE from 'three';
import { S } from '../state.js';
import { visibleGroundHeight, inWater, onRoad } from '../world/world.js';
import { sfx } from './audio.js';
import { toast } from '../ui/hud.js';
import { dropCarried } from './food.js';
import { isOnGroundLow } from './player.js';
import { stageParkModel, cloneModel, findClip, fitModel, shadowify } from './models.js';
import { makeHuman, registerHumanActor, setActorRole } from './humans.js';
import { DOG_PROFILES, DOG_PATROLS, DOG_STATE_SECONDS, dogMayChase, nextDogState } from './dog-rules.js';
import { parkShift, actorVisible } from './park-shifts.js';
import { createObstacleIndex, resolveHorizontal } from './collision.js';
import { wildlifeStep } from './wildlife-step-rules.js';

const dogs = [];
// Dogs remain non-solids to the player, but their visible paws need the
// same trees, benches and rails as the player. The index uses the largest
// dog radius; the narrow phase below still applies each dog's true radius.
let dogObstacleIndex = null;
const dogProbe = { x: 0, y: 0, z: 0 };
const dogStep = { x: 0, z: 0 };

function makeDog(coat, profile) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: coat, roughness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 1 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat);
  body.scale.set(1, profile.long ? 0.64 : 0.85, profile.long ? 2.3 : 1.55); body.position.y = 0.52; body.castShadow = true; g.add(body);
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 9, 7), mat);
  skull.castShadow = true; head.add(skull);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.24), mat);
  snout.position.set(0, -0.04, 0.22); head.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), dark);
  nose.position.set(0, -0.02, 0.35); head.add(nose);
  for (const sx of [-0.11, 0.11]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 5), mat);
    ear.position.set(sx, 0.18, -0.02); ear.rotation.z = sx * -1.2; head.add(ear);
  }
  head.position.set(0, 0.78, 0.48);
  g.add(head);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.42, 5), mat);
  tail.position.set(0, 0.66, -0.5); tail.rotation.x = -0.8; g.add(tail);
  const legs = [];
  for (const [lx, lz] of [[-0.15, 0.28], [0.15, 0.28], [-0.15, -0.3], [0.15, -0.3]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.45, 5), mat);
    if(profile.long){leg.scale.y=.55;leg.position.y=.16;}
    else leg.position.set(lx, 0.24, lz);
    g.add(leg); legs.push(leg);
  }
  g.userData = { head, tail, legs };
  return g;
}

const PATROLS = DOG_PATROLS;
export function buildDogs(scene) {
  S.dogPositions=dogs;
  for (let i = 0; i < DOG_PROFILES.length; i++) {
    const profile=DOG_PROFILES[i];
    const outer = new THREE.Group();
    const proc = makeDog(profile.coat,profile);
    proc.scale.setScalar(profile.scale);
    outer.add(proc);
    scene.add(outer);
    const d = {
      mesh: outer, proc, wp: PATROLS[i], wi: 0, state: 'patrol', timer: 0,
      pos: new THREE.Vector3(PATROLS[i][0][0], 0, PATROLS[i][0][1]),
      profile,phase:i*1.7,barkCd:0,petCooldown:0,sniffIn:3+i*.7,
      mixer:null,actions:null,currentAction:null,walker:null,leash:null,
    };
    dogs.push(d);
    if(profile.leashed){
      const walker=makeHuman(.97);
      setActorRole(walker,'walk');
      scene.add(walker);d.walker=walker;
      d.walkerPresence=registerHumanActor(walker,d.pos.x,d.pos.z);
      const leash=new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),new THREE.Vector3()]),
        new THREE.LineBasicMaterial({color:0x6e6255,transparent:true,opacity:.82}));
      leash.frustumCulled=false;scene.add(leash);d.leash=leash;
      const it={x:d.pos.x,z:d.pos.z,y:0,r:1.55,
        label:()=>!d.mesh.visible||d.petCooldown>0||S.player.onSwanBoat||S.player.inBurrow||S.player.inHollow||S.player.inMBTA?
          null:'E - say hello to '+profile.name,
        action:()=>{
          if(d.petCooldown>0||S.player.onSwanBoat||d.pos.distanceTo(S.player.pos)>1.7)return;
          d.petCooldown=12;d.state='proud';d.timer=2.5;
          toast('a '+profile.name+' wags hello. the walker smiles.',2.3);
        }};
      S.interactables.push(it);d.petInteractable=it;
    }
    attachDogModel(d, i);
  }
}

// Swap in a rigged CC0 dog (Quaternius): dog 1 is the Shiba, the others the
// standard Dog. Clips: patrol=Walk, chase/flee=Run|Gallop, proud=Idle.
function attachDogModel(d, i) {
  const isShiba = i === 1;
  if(d.profile.procOnly)return;
  stageParkModel(isShiba ? 'assets/models/ShibaInu.glb' : 'assets/models/Dog.glb', (tpl) => {
    const m = cloneModel(tpl);
    fitModel(m, tpl, isShiba ? 0.58 : 0.72 * d.profile.scale);
    shadowify(m);
    if (!isShiba) tintCoat(m, d.profile.coat);
    return m;
  }, (m, tpl) => {
    d.mesh.add(m);
    d.proc.visible = false;
    const mixer = new THREE.AnimationMixer(m);
    const A = {};
    for (const name of ['Walk', 'Run', 'Gallop', 'Idle', 'Idle_Eating']) {
      const clip = findClip(tpl.animations, name);
      if (clip) A[name] = mixer.clipAction(clip);
    }
    d.mixer = mixer; d.actions = A;
    playDogClip(d, 'Walk');
    mixer.update(0);
  });
}

// The Dog atlas is a golden coat. A darker profile (the black lab, the grey
// terrier) multiplies its atlas toward that coat so the breed reads at 25 cm.
const GOLDEN_COAT = new THREE.Color(0xcda46b);
export function coatTint(coat) {
  const c = new THREE.Color(coat);
  const t = new THREE.Color(
    Math.min(1.1, c.r / GOLDEN_COAT.r), Math.min(1.1, c.g / GOLDEN_COAT.g), Math.min(1.1, c.b / GOLDEN_COAT.b));
  return Math.abs(t.r - 1) + Math.abs(t.g - 1) + Math.abs(t.b - 1) < 0.15 ? null : t;
}
function tintCoat(m, coat) {
  const tint = coatTint(coat);
  if (!tint) return;
  m.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.material = o.material.clone();
    o.material.color.multiply(tint);
  });
}

function playDogClip(d, name) {
  if (!d.actions) return;
  const next = d.actions[name] || d.actions.Walk || d.actions.Idle;
  if (!next || d.currentAction === next) return;
  next.reset().play();
  if (d.currentAction) {
    d.currentAction.fadeOut(0.22);
    next.fadeIn(0.22);
  }
  d.currentAction = next;
}

export function nearestDogDist() {
  const P = S.player.pos;
  let bd = 1e9;
  for (const d of dogs) if (d.mesh.visible) bd = Math.min(bd, d.pos.distanceTo(P));
  return bd;
}

// HUD language must match actual risk. A leashed terrier or the curious
// golden while the squirrel walks is scenery, not an incoming chase.
export function nearestDogThreatDist() {
  const P=S.player,chaseState=dogPlayerState(P);
  let bd=1e9;
  for(const d of dogs){
    if(d.mesh.visible&&(d.state==='notice'||d.state==='chase')&&dogMayChase(d.profile,chaseState))
      bd=Math.min(bd,d.pos.distanceTo(P.pos));
  }
  return bd;
}

function dogPlayerState(P) {
  return {
    grounded:isOnGroundLow(), onSwanBoat:!!P.onSwanBoat,
    remote:P.inHollow||P.inBurrow||P.inFenway||P.inGarden||P.inCityHall||P.inEsplanade||P.inMBTA,
    sprinting:P.sprinting,
  };
}

export function updateDogs(dt) {
  const P = S.player;
  const now = performance.now() / 1000;
  const shift=parkShift(S.timeHours);
  const chaseState=dogPlayerState(P);
  if (!dogObstacleIndex) {
    dogObstacleIndex = createObstacleIndex(S.solids, S.solidBoxes, S.walls, .42, 8);
  }
  for (let i=0;i<dogs.length;i++) {
    const d=dogs[i];
    const active=actorVisible(i,dogs.length,shift.dogs);
    d.mesh.visible=active;
    if(d.walker)d.walker.visible=active;
    if(d.leash)d.leash.visible=active;
    if(!active){d.state='patrol';continue;}
    const dist = d.pos.distanceTo(P.pos);
    if (d.barkCd > 0) d.barkCd -= dt;
    if (d.petCooldown > 0) d.petCooldown -= dt;
    if (d.timer > 0) d.timer -= dt;
    if(d.state==='patrol'&&d.profile.leashed)d.sniffIn-=dt;
    const next=nextDogState(d.profile,d.state,d.timer,d.sniffIn,chaseState,dist);
    if(next!==d.state){
      d.state=next;
      d.timer=DOG_STATE_SECONDS[next]||0;
      if(next==='notice'){
        if(d.barkCd<=0){sfx.bark();d.barkCd=6;}
      }else if(next==='chase'){
        S.spottedFlash=Math.max(S.spottedFlash,1.2);
      }else if(next==='sniff'){
        d.sniffIn=8+(i%3)*1.5;
      }
    }

    let moving=false;
    if (d.state === 'flee') {
      moving=moveToward(d,d.fleeFrom,-1,5.2,dt);
    }else if(d.state==='notice'){
      faceDog(d,P.pos.x-d.pos.x,P.pos.z-d.pos.z,dt);
    }else if(d.state==='chase'){
      moving=moveToward(d,P.pos,1,d.profile.chase,dt);
      if (dist < 0.85) {
        // GOTCHA (gentle): food knocked loose, squirrel scrambled
        d.state = 'proud'; d.timer = 3.5;
        moving=false;
        P.scramble = 0.9;
        P.vel.set((P.pos.x - d.pos.x) * 2.2, 4.2, (P.pos.z - d.pos.z) * 2.2);
        P.grounded = false;
        sfx.squeak();
        if (S.carried) { dropCarried(); toast('The dog knocked your food loose. Pick it up after the dog moves on.', 3.8); }
        else toast('dog boop! undignified. you are fine.', 2.4);
      }
    } else if(d.state==='patrol'||d.state==='disengage') {
      let wp=d.wp[d.wi];
      if (Math.hypot(d.pos.x - wp[0], d.pos.z - wp[1]) < 2.5) d.wi = (d.wi + 1) % d.wp.length;
      wp=d.wp[d.wi];
      moving=moveToward(d,{x:wp[0],z:wp[1]},1,d.profile.cruise*(d.state==='disengage'?.55:1),dt);
    }

    d.pos.y = visibleGroundHeight(d.pos.x, d.pos.z); // feet on the rendered surface, not the analytic hill (v0.7.14)
    d.mesh.position.copy(d.pos);
    if(d.petInteractable){
      d.petInteractable.x=d.pos.x;d.petInteractable.z=d.pos.z;d.petInteractable.y=d.pos.y;
    }
    if(d.walker){
      const angle=d.mesh.rotation.y;
      const wx=d.pos.x-Math.sin(angle)*1.6,wz=d.pos.z-Math.cos(angle)*1.6;
      const wy=visibleGroundHeight(wx,wz);
      d.walker.position.set(wx,wy,wz);d.walker.rotation.y=angle;
      d.walkerPresence.x=wx;d.walkerPresence.z=wz;
      const role=moving?'walk':'idle';
      if(d.walker.userData.actor?.role!==role)setActorRole(d.walker,role);
      if(!d.walker.userData.actor?.model){
        const p=d.walker.userData.parts,sw=moving?Math.sin(now*6+d.phase)*.38:0;
        p.legL.rotation.x=sw;p.legR.rotation.x=-sw;
      }
      const attr=d.leash.geometry.getAttribute('position');
      attr.setXYZ(0,d.pos.x,d.pos.y+.35*d.profile.scale,d.pos.z);
      attr.setXYZ(1,wx,wy+1.0,wz);attr.needsUpdate=true;
    }
    if (d.mixer) {
      // rigged model: state drives the clip
      if(moving&&(d.state==='chase'||d.state==='flee'))playDogClip(d,d.actions.Gallop?'Gallop':'Run');
      else if(d.state==='sniff'&&d.actions.Idle_Eating)playDogClip(d,'Idle_Eating');
      else playDogClip(d,moving?'Walk':'Idle');
      d.mixer.update(dt);
    } else {
      // procedural fallback: trot animation on the code-built dog
      const f = d.state==='chase'||d.state==='flee'?11:6;
      const sw = moving ? Math.sin(now * f + d.phase) * 0.45 : 0;
      const u = d.proc.userData;
      u.legs[0].rotation.x = sw; u.legs[3].rotation.x = sw;
      u.legs[1].rotation.x = -sw; u.legs[2].rotation.x = -sw;
      u.tail.rotation.z = Math.sin(now * (d.state === 'proud' ? 16 : 6) + d.phase) * 0.4;
      const sniffing=d.state==='sniff';
      u.head.rotation.x=sniffing?.55:0;
      u.head.position.y=(sniffing?.52:.78)+Math.sin(now*(sniffing?9:3)+d.phase)*.02;
    }
  }
}

function moveToward(d, target, dirSign, speed, dt) {
  const dx = (target.x - d.pos.x) * dirSign, dz = (target.z - d.pos.z) * dirSign;
  const l = Math.hypot(dx, dz);
  if (l < 0.05) return false;
  const radius = .22 * d.profile.scale;
  const next = wildlifeStep(d.pos.x, d.pos.z, d.pos.x + dx, d.pos.z + dz,
    speed * dt, (x, z) => dogFreeStep(d, radius, x, z), d.profile.leashed ? -1 : 1,dogStep);
  const sx = next.x - d.pos.x, sz = next.z - d.pos.z;
  if (Math.hypot(sx, sz) < .0001) return false;
  d.pos.x=next.x;d.pos.z=next.z;
  faceDog(d,sx,sz,dt);
  return true;
}

function faceDog(d,dx,dz,dt) {
  const targetYaw = Math.atan2(dx,dz);
  let dy = targetYaw - d.mesh.rotation.y;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  d.mesh.rotation.y += dy * Math.min(1, dt * 8);
}

function dogFreeStep(d, radius, x, z) {
  if (inWater(x, z) || onRoad(x, z)) return false;
  dogProbe.x = x; dogProbe.z = z; dogProbe.y = visibleGroundHeight(x, z);
  resolveHorizontal(dogProbe, S.solids, S.solidBoxes, S.walls, radius, null, dogObstacleIndex);
  // A resolver displacement means this candidate overlaps a registered solid.
  if (Math.hypot(dogProbe.x - x, dogProbe.z - z) >= .003) return false;
  // Dynamic residents stay visual-only to the player, but a dog should not
  // stride through a passerby, sitter, or an active surface critter. Keep
  // this bounded small-list check separate from the static obstacle index.
  for (const h of S.humanActors || []) {
    if (!h.mesh?.visible || h.mesh === d.walker) continue;
    const gap=radius+(h.r||.34)+.08;
    if ((h.x-x)**2+(h.z-z)**2<gap*gap) return false;
  }
  for (const a of S.wildlifeActors || []) {
    if (a.underground || !a.mesh?.visible) continue;
    const other=a.kind==='rabbit'?.19:a.kind==='squirrel'?.15:.12;
    const gap=radius+other+.08;
    if ((a.x-x)**2+(a.z-z)**2<gap*gap) return false;
  }
  return true;
}

// bite resolution: called by player via S.onBite chaining in main
export function biteDogs() {
  const P = S.player.pos;
  for (const d of dogs) {
    if (!d.profile.leashed && d.mesh.visible && d.pos.distanceTo(P) < 1.5 && d.state !== 'flee') {
      d.state = 'flee'; d.timer = 3.5; d.fleeFrom = P.clone();
      sfx.yelp();
      deed('snoot');
      toast('nose booped. the dog reconsiders everything.', 2.2);
      return true;
    }
  }
  return false;
}

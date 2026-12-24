// Code-built park entrance architecture: granite piers and simple
// engraved-looking plaques. No external model/texture/photo is downloaded.
// Existing traversable gate clearances and physics remain authoritative.
import * as THREE from 'three';
import { S } from '../state.js';
import { toast } from '../ui/hud.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeParkEntranceLayout, makeGateLeaves, GATE_LEAF } from './entrance-layout.js';

// One iron leaf along +x from its hinge: stiles, bars between two rails, dog
// bars at squirrel height, a ring frieze and a top rail that dips to the latch.
export function gateLeafGeometry() {
  const { width: W, hinge, latch } = GATE_LEAF, parts = [], top = x => hinge + (latch - hinge) * x / W;
  const rod = (x, y0, y1, r) => parts.push(new THREE.CylinderGeometry(r, r, y1 - y0, r > .02 ? 6 : 3, 1, r < .02).translate(x, (y0 + y1) / 2, 0));
  const spear = (x, y) => parts.push(new THREE.ConeGeometry(.034, .15, 4, 1, true).translate(x, y + .07, 0));
  const rail = (y0, y1, h) => {
    const len = Math.hypot(W, y1 - y0);
    parts.push(new THREE.BoxGeometry(len, h, .05).rotateZ(Math.atan2(y1 - y0, W)).translate(W / 2, (y0 + y1) / 2, 0));
  };
  rail(.12, .12, .07); rail(.62, .62, .045); rail(hinge - .3, latch - .3, .04); rail(hinge - .025, latch - .025, .05);
  rod(.03, 0, hinge + .12, .045); rod(W - .03, .04, latch + .06, .035);
  parts.push(new THREE.SphereGeometry(.07, 8, 6).translate(.03, hinge + .18, 0));
  const n = 16;
  for (let i = 1; i < n; i++) {
    const x = i / n * W;
    rod(x, .12, top(x) + .06, .014); spear(x, top(x) + .06);
    if (i < n) rod(x - W / n / 2, .12, .66, .01);
    parts.push(new THREE.TorusGeometry(.052, .01, 3, 8).translate(x - W / n / 2, top(x - W / n / 2) - .165, 0));
  }
  return mergeGeometries(parts.map(g => g.toNonIndexed()));
}

export function buildParkEntrances(scene, groundAt){
  const leaves=makeGateLeaves(groundAt);
  const iron=new THREE.MeshStandardMaterial({color:0x22252a,roughness:.54,metalness:.75});
  const gates=new THREE.InstancedMesh(gateLeafGeometry(),iron,leaves.length);
  leaves.forEach((leaf,i)=>{
    // sheared, not tilted, so every bar stays plumb on a sloping sill
    const [dx,dz]=[(leaf.x1-leaf.x0)/GATE_LEAF.width,(leaf.z1-leaf.z0)/GATE_LEAF.width];
    gates.setMatrixAt(i,new THREE.Matrix4().set(dx,0,-dz,leaf.x0, (leaf.y1-leaf.y0)/GATE_LEAF.width,1,0,leaf.y0,
      dz,0,dx,leaf.z0, 0,0,0,1));
    S.walls.push(leaf.wall);S.platformSegments.push(leaf.rail);
  });
  gates.castShadow=true;gates.frustumCulled=false;gates.userData.scurryGates=true;
  scene.add(gates);
  const {piers,signs}=makeParkEntranceLayout(groundAt);
  const granite=new THREE.MeshStandardMaterial({color:0xb7afa3,roughness:.94});
  const crown=new THREE.MeshStandardMaterial({color:0xcac1b3,roughness:.91});
  const bronzed=new THREE.MeshStandardMaterial({color:0x2c4035,metalness:.53,roughness:.64});
  const d=new THREE.Object3D();
  function batch(geo,mat,count,transform){
    const mesh=new THREE.InstancedMesh(geo,mat,count);
    mesh.frustumCulled=false;
    for(let i=0;i<count;i++){
      d.position.set(0,0,0);d.quaternion.identity();d.scale.set(1,1,1);
      transform(d,i);
      d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
    scene.add(mesh);
  }
  batch(new THREE.BoxGeometry(1,1,1),granite,piers.length,(d,i)=>{
    const p=piers[i];d.position.set(p.x,p.y+.89,p.z);
    d.scale.set(p.size,1.78,p.size);
  });
  batch(new THREE.BoxGeometry(1,1,1),crown,piers.length,(d,i)=>{
    const p=piers[i];d.position.set(p.x,p.y+1.83,p.z);
    d.scale.set(p.size+ .22,.17,p.size+.22);
  });
  batch(new THREE.BoxGeometry(1,1,1),crown,piers.length,(d,i)=>{
    const p=piers[i];d.position.set(p.x,p.y+.10,p.z);
    d.scale.set(p.size+.17,.20,p.size+.17);
  });
  batch(new THREE.SphereGeometry(.18,8,6),crown,piers.length,(d,i)=>{
    const p=piers[i];d.position.set(p.x,p.y+2.03,p.z);
  });
  // Explicit collision volumes stop the squirrel walking through the stone
  // piers. The open leaves above carry their own thin walls.
  for(const p of piers)S.solidBoxes.push(p.collision);
  // Small plaques are code-rendered canvas text. Garden reference uses
  // PUBLIC GARDEN 1837, while Common reads BOSTON COMMON.
  function plaqueTexture(park){
    const cv=document.createElement('canvas');cv.width=384;cv.height=192;
    const ctx=cv.getContext('2d');
    ctx.fillStyle='#253b2d';ctx.fillRect(0,0,384,192);
    ctx.strokeStyle='#c6aa65';ctx.lineWidth=8;ctx.strokeRect(12,12,360,168);
    ctx.textAlign='center';ctx.fillStyle='#e0c98e';
    ctx.font='bold 39px Georgia, serif';
    ctx.fillText(park==='garden'?'PUBLIC':'BOSTON',192,74);
    ctx.fillText(park==='garden'?'GARDEN':'COMMON',192,119);
    if(park==='garden'){
      ctx.font='bold 24px Georgia, serif';ctx.fillText('1837',192,155);
    }
    const tex=new THREE.CanvasTexture(cv);
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.anisotropy=2;
    return tex;
  }
  const materials={
    garden:new THREE.MeshStandardMaterial({
      map:plaqueTexture('garden'),roughness:.69,metalness:.13,side:THREE.DoubleSide
    }),
    common:new THREE.MeshStandardMaterial({
      map:plaqueTexture('common'),roughness:.69,metalness:.13,side:THREE.DoubleSide
    })
  };
  const panel=new THREE.PlaneGeometry(.71,.38);
  for(const sign of signs){
    const mesh=new THREE.Mesh(panel,materials[sign.park]);
    const pier=piers.find(p=>p.id===sign.id);
    const x=sign.facing==='x' ? pier.x+pier.size/2+.02 : sign.x;
    mesh.position.set(x,sign.y,sign.z);
    if(sign.facing==='x')mesh.rotation.y=Math.PI/2;
    scene.add(mesh);
    const garden = sign.park === 'garden';
    S.interactables.push({
      x,z:sign.z,y:pier.y,sightY:sign.y,r:2.1,heightRange:1.05,
      label:()=>{
        const p=S.player;
        return p.inHollow||p.inBurrow||p.inMBTA||p.inFenway||p.inGarden||
          p.inCityHall||p.inEsplanade||p.onSwanBoat?null:'E - read '+(garden?'Public Garden':'Boston Common')+' plaque';
      },
      action:()=>toast(garden
        ? 'Public Garden, 1837. America’s first public botanical garden.'
        : 'Boston Common, 1634. America’s oldest public park.',3.5),
    });
  }
  // Small iron collar at each pier: architectural detail at low eye height.
  batch(new THREE.BoxGeometry(1,.07,1),bronzed,piers.length,(d,i)=>{
    const p=piers[i];d.position.set(p.x,p.y+.46,p.z);
    d.scale.set(p.size+.035,1,p.size+.035);
  });
}

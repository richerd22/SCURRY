import * as THREE from 'three';
import { groundHeight } from '../world/world.js';
import { S } from '../state.js';
import { toast } from '../ui/hud.js';

export function probeDestination(anchor, x = 0, z = 0) {
  const wx = anchor.x + x, wz = anchor.z + z;
  if (!(wx < 172 || wz > -72) || Math.abs(groundHeight(wx,wz)) > .001) {
    throw new RangeError(`Destination intersects home terrain at ${wx}, ${wz}`);
  }
}

export const finish = (color, roughness = .82) =>
  new THREE.MeshStandardMaterial({ color, roughness });

const unitBox = new THREE.BoxGeometry();
export function part(group, material, x, y, z, w, h, d) {
  const mesh = new THREE.Mesh(unitBox,material);
  mesh.scale.set(w,h,d);
  mesh.position.set(x,y,z);
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

export function batchParts(group, material, parts) {
  if (!parts.length) return;
  const mesh = new THREE.InstancedMesh(unitBox,material,parts.length);
  const dummy = new THREE.Object3D();
  parts.forEach(([x,y,z,w,h,d,yaw = 0],i) => {
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);
    dummy.rotation.y = yaw;
    dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
  });
  mesh.computeBoundingSphere();
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

export function paintTexture(w,h,paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function enamel(group, {title, subtitle, ink, trim = '#dbb674', width, height}) {
  const map = paintTexture(768,256,c => {
    c.fillStyle = ink;
    c.fillRect(0,0,768,256);
    c.strokeStyle = trim;
    c.lineWidth = 5;
    c.strokeRect(14,14,740,228);
    c.fillStyle = trim;
    c.fillRect(190,164,388,3);
    for (const x of [34,734]) for (const y of [34,222]) {
      c.beginPath(); c.arc(x,y,5,0,Math.PI*2); c.fill();
    }
    c.fillStyle = '#fff1d5';
    c.textAlign = 'center';
    c.font = 'bold 74px Georgia';
    c.fillText(title,384,124,660);
    c.font = 'bold 26px sans-serif';
    c.fillText(subtitle,384,207,650);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width,height),
    new THREE.MeshBasicMaterial({ map }));
  group.add(sign);
  return sign;
}

export function readMarker(group, floor, flag, {x,z,yaw = 0,title,subtitle,ink,text}) {
  probeDestination(group.position,x,z);
  const y = floor(x,z);
  const marker = new THREE.Group();
  marker.position.set(x,y,z);
  marker.rotation.y = yaw;
  group.add(marker);
  const bronze = finish(0x554437,.48);
  batchParts(marker,bronze,[
    [-.36,.14,0,.1,.28,.08],[.36,.14,0,.1,.28,.08],[0,.37,0,1,.34,.07],
    [-.36,.02,0,.22,.04,.21],[.36,.02,0,.22,.04,.21],
  ]);
  const sign = enamel(marker,{title,subtitle,ink,width:.98,height:.32});
  sign.position.set(0,.37,.037);
  const prompt = `E - read ${title.toLowerCase()}`;
  const inReach = () => S.player[flag] &&
    Math.hypot(S.player.pos.x-group.position.x-x,S.player.pos.z-group.position.z-z) < 2 &&
    Math.abs(S.player.pos.y-y) < .7;
  S.interactables.push({
    x: group.position.x+x, z: group.position.z+z, y, r: 2, heightRange: .7,
    label: () => S.player[flag] ? prompt : null,
    action: () => { if (inReach()) toast(text,4.8); },
  });
  return marker;
}

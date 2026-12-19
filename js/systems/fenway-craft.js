import * as THREE from 'three';
import { batchParts, enamel, finish, part, probeDestination } from './destination-craft.js';

export function buildBallpark(group, field, monster, lift) {
  const cream=finish(0xc0aa83), brick=finish(0x85544a), concrete=finish(0x8f8874);
  const green=finish(0x183d30), red=finish(0x803d34), dark=finish(0x24312c);
  const wall=[], wallTrim=[], tier=[], seats=[], columns=[], canopy=[];
  const mx=(monster.x0+monster.x1)/2, span=monster.x1-monster.x0;
  for (let i=0;i<field.length;i++) {
    const [ax,az]=field[i], [bx,bz]=field[(i+1)%field.length];
    const len=Math.hypot(bx-ax,bz-az), dx=(bx-ax)/len,dz=(bz-az)/len;
    const x=(ax+bx)/2,z=(az+bz)/2,yaw=-Math.atan2(dz,dx);
    const outside=(offset,y,w,h,d) => [x+dz*offset,y,z-dx*offset,w,h,d,yaw];
    probeDestination(group.position,x+dz*9,z-dx*9);
    if (i!==3) {
      wall.push(outside(.65,1.68,len+.75,3.35,.88));
      wallTrim.push(outside(.65,3.41,len+.78,.16,1));
    }
    const high=i>6 || i<2;
    for (let row=0;row<(high?12:7);row++) {
      const offset=4.3+row*1.43,y=3.15+row*.69;
      tier.push(outside(offset,y-.4,len+.2,.81,1.46));
      for (let u=-len/2+.65;u<len/2-.5;u+=1.12) {
        if (Math.abs(u%12.32)<.9) continue;
        const [cx,,cz]=outside(offset+.29,y,1,1,1);
        seats.push([cx+dx*u,y+.35,cz+dz*u,.95,.64,.16,yaw]);
      }
    }
    tier.push(outside(high?22.5:15,high?5.85:4.1,len+2,high?11.7:8.2,1.2));
    if (high) {
      canopy.push(outside(18.8,14.5,len+2,.48,9));
      wallTrim.push(outside(14.22,14.36,len+2,.65,.26));
      for (let u=-len/2+3;u<len/2;u+=8) {
        for (const offset of [15.2,22.1]) {
          const [cx,,cz]=outside(offset,7.2,1,1,1);
          columns.push([cx+dx*u,7.2,cz+dz*u,.46,14.4,.55,yaw]);
        }
      }
    }
  }
  for (const [left,right] of [[-40,monster.x0],[monster.x1,10]]) {
    wall.push([(left+right)/2,1.68,monster.faceZ-.7,right-left,3.35,.9]);
    wallTrim.push([(left+right)/2,3.41,monster.faceZ-.7,right-left,.16,1]);
  }
  batchParts(group,green,wall);
  batchParts(group,cream,wallTrim);
  batchParts(group,brick,tier);
  batchParts(group,red,seats);
  batchParts(group,green,columns);
  batchParts(group,dark,canopy);

  probeDestination(group.position,mx,monster.faceZ);
  const ramp = new THREE.PlaneGeometry(span,8.3,1,64);
  ramp.rotateX(-Math.PI/2);
  const v=ramp.attributes.position;
  for (let i=0;i<v.count;i++) {
    const z=v.getZ(i)+monster.faceZ-.15;
    const t=Math.max(0,Math.min(1,(monster.faceZ+4-z)/4));
    const y=z<monster.faceZ
      ? monster.topY+(monster.backY-monster.topY)*(monster.faceZ-z)/(monster.faceZ-monster.backZ)
      : Math.max(lift,monster.topY*t*t*(3-2*t));
    v.setXYZ(i,v.getX(i)+mx,y,z);
  }
  ramp.computeVertexNormals();
  const deck=new THREE.Mesh(ramp,green); deck.receiveShadow=true; group.add(deck);
  part(group,green,mx,3.51,monster.faceZ-.09,span,7.02,.15);
  const sign=enamel(group,{title:'GREEN MONSTER',subtitle:'FENWAY PARK  /  LEFT FIELD',
    ink:'#173c30',trim:'#d5c68b',width:16,height:3.6});
  sign.position.set(mx,3.7,monster.faceZ+.02);
  const board=enamel(group,{title:'BOSTON   •   VISITOR',subtitle:'  INNING   1  2  3  4  5  6  7  8  9   /   R   H   E',
    ink:'#13291f',trim:'#b8b58c',width:8.8,height:2.18});
  board.position.set(-24.4,1.6,monster.faceZ+.025);
  part(group,cream,mx,8.96,monster.backZ-.05,span,.11,.13);
  const posts=[];
  for (let x=monster.x0+.65;x<monster.x1;x+=1.7) posts.push([x,8.72,monster.backZ-.05,.08,.54,.11]);
  batchParts(group,cream,posts);

  const lamps=finish(0xf4e0b8,.33); lamps.name='Fenway_Lights';
  const steel=finish(0x444942);
  for (const [x,z,yaw] of [[-25,-63,0],[19,-63,0],[0,58,Math.PI],[82,39,Math.PI]]) {
    probeDestination(group.position,x,z);
    const tower=new THREE.Group(); tower.position.set(x,0,z); tower.rotation.y=yaw; group.add(tower);
    const frame=[];
    for (const u of [-1.65,1.65]) frame.push([u,15.3,0,.29,30.6,.38]);
    for (let y=3;y<=30;y+=3) frame.push([0,y,0,3.35,.16,.3]);
    batchParts(tower,steel,frame);
    part(tower,steel,0,31.1,0,8,2.47,.43);
    const cells=[];
    for (let c=0;c<12;c++) for (let r=0;r<3;r++)
      cells.push([(c-5.5)*.61,30.43+r*.66,.25,.52,.49,.12]);
    const bank=batchParts(tower,lamps,cells);
    bank.computeBoundingBox();
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.07,.13,12,10),finish(0xe9ad36));
  pole.position.set(102,6,19.7); group.add(pole);
  part(group,concrete,102,.19,19.7,.63,.38,.63);
}

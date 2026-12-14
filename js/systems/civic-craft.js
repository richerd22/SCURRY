import * as THREE from 'three';
import { batchParts, enamel, finish, part, probeDestination } from './destination-craft.js';

export function buildHall(group, cx, y, cz) {
  const limestone=finish(0xb8aa91), seam=finish(0x7f7264), masonry=finish(0x845341);
  const dark=finish(0x383534), glass=finish(0x40555b,.38), bronze=finish(0xb08c5e,.5);
  const ribs=[], ledges=[], panes=[], frames=[], joints=[], patterns=[], piers=[];
  const block=(m,x,h,z,w,t,d) => {
    probeDestination(group.position,cx+x,cz+z);
    return part(group,m,cx+x,y+h,cz+z,w,t,d);
  };
  block(masonry,0,4.3,0,127,8.6,86);
  block(limestone,0,9.35,0,128,1.5,89);
  block(dark,0,14,-2,111,8.7,76);
  block(limestone,0,19.5,-4,118,2.25,76);
  block(seam,0,21.46,-4,112,1.55,73);
  block(dark,0,31.3,-6,114,18,73);
  block(limestone,0,41.15,-6,116,2.1,74);
  block(seam,0,43,-6,112,1.8,71);
  block(limestone,0,47.35,-13,74,6.5,44);
  block(seam,0,51,-13,75,1.05,45);
  block(limestone,-15,53.15,-17,25,3.3,23);
  for (const side of [-1,1]) {
    for (let i=-7;i<=7;i++) {
      const x=cx+i*7.9;
      piers.push([x,y+15.2,cz+side*37,2.7,9.4,5.8]);
      ribs.push([x,y+31,cz-6+side*37.1,1.86,18.25,3.55]);
      if (i<7) for (let j=0;j<4;j++) {
        const height=y+25+j*4.37;
        const fx=x+3.95, fz=cz-6+side*36.68;
        panes.push([fx,height,fz,5.5,2.58,.19]);
        frames.push([fx,height-1.3,fz+side*.22,5.72,.15,.42],
          [fx,height,fz+side*.1,.12,2.65,.19]);
        ledges.push([fx,height+1.63,fz+side*.8,6.05,.85,1.82]);
      }
    }
    for (let i=-3;i<=3;i++) for (let j=0;j<4;j++) {
      const z=cz-6+i*9.9, h=y+25+j*4.37;
      const x=cx+side*56.4;
      ribs.push([x,h,z,.95,4.36,1.65]);
      if (i<3) panes.push([x,h,z+4.85,.2,2.58,6.3]);
      ledges.push([x+side*.37,h+1.54,z+4.85,2.25,.65,7.2]);
    }
    for (let h=1.2;h<8.2;h+=.6) joints.push([cx,y+h,cz+side*43.05,126.5,.034,.09]);
  }
  for (let i=-5;i<=5;i++) {
    const x=cx+i*4.6;
    if (Math.abs(i)<3) {
      panes.push([x,y+3.92,cz+43.1,3.87,5.9,.17]);
      frames.push([x,y+4.1,cz+43.21,.12,6.3,.15],
        [x,y+5.35,cz+43.22,4.5,.13,.2]);
    }
    patterns.push([x,y+46,cz+8.9,3.45,3.3,.18]);
  }
  block(limestone,0,7.1,43.6,35,.65,2.9);
  const sign=enamel(group,{title:'BOSTON CITY HALL',subtitle:'GOVERNMENT CENTER   /   CITY HALL PLAZA',
    ink:'#333a39',width:17,height:1.6});
  sign.position.set(cx,y+6.27,cz+43.24);
  batchParts(group,limestone,ribs);
  batchParts(group,limestone,piers);
  batchParts(group,limestone,ledges);
  batchParts(group,glass,panes);
  batchParts(group,bronze,frames);
  batchParts(group,seam,joints);
  batchParts(group,dark,patterns);
}

function archStrip(rx,ry,innerX,innerY,begin,end) {
  const shape=new THREE.Shape();
  const n=4;
  for(let i=0;i<=n;i++){
    const a=begin+(end-begin)*i/n;
    const x=rx*Math.cos(a),y=ry*Math.sin(a);
    if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
  }
  for(let i=n;i>=0;i--){
    const a=begin+(end-begin)*i/n;
    shape.lineTo(innerX*Math.cos(a),innerY*Math.sin(a));
  }
  shape.closePath();
  return shape;
}

export function buildHatch(group,cx,y,cz) {
  const granite=finish(0x998d78), cream=finish(0xc5b391), wood=finish(0x946041);
  const copper=finish(0x526960,.58), shade=finish(0x514037), stage=finish(0x77756d);
  const front=cz-13.2, spring=y+3.45, rx=17.6, ry=13.15;
  probeDestination(group.position,cx,front);
  probeDestination(group.position,cx,cz+13.2);
  group.updateWorldMatrix(true,false);
  const deck=[
    part(group,stage,cx,y+.21,cz,35.2,.42,26.4),
    part(group,granite,cx,y+.52,cz+.35,34,.3,25.55),
  ];
  const solids=[];
  const bounds=new THREE.Box3();
  const p3=new THREE.Vector3();
  const solidPart=(...args)=>{
    const mesh=part(group,...args);
    solids.push(new THREE.Box3().setFromObject(mesh));
  };
  const ledges=[];
  const colors=[cream,granite,finish(0xb6a587),finish(0xcbbb9c)];
  const voussoirs=27;
  for(let i=0;i<voussoirs;i++){
    const a=i*Math.PI/voussoirs+.005,b=(i+1)*Math.PI/voussoirs-.005;
    const geometry=new THREE.ExtrudeGeometry(archStrip(rx,ry,15.5,11.28,a,b),
      {depth:2.25,bevelEnabled:false});
    const stone=new THREE.Mesh(geometry,colors[(i*7+Math.floor(i/4))%colors.length]);
    stone.position.set(cx,spring,front);
    stone.castShadow=true;stone.receiveShadow=true;group.add(stone);
    solids.push(new THREE.Box3().setFromObject(stone));
  }
  for(let j=0;j<7;j++){
    const u=j/6;
    const outerX=17.45-u*10.7,outerY=13.02-u*8.7,depth=3.76;
    const zi=front+2.22+j*3.44;
    const verts=[];
    for(let i=0;i<36;i++){
      const a=i*Math.PI/36,b=(i+1)*Math.PI/36;
      const edge=(angle,scale,z)=>[cx+outerX*scale*Math.cos(angle),spring+outerY*scale*Math.sin(angle),z];
      const p=edge(a,1,zi),q=edge(b,1,zi),r=edge(b,.82,zi+depth),s=edge(a,.82,zi+depth);
      verts.push(...p,...q,...r,...p,...r,...s);
      bounds.makeEmpty();
      for(const v of [p,q,r,s]) bounds.expandByPoint(p3.fromArray(v).applyMatrix4(group.matrixWorld));
      solids.push(bounds.clone().expandByScalar(.015));
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.computeVertexNormals();
    const mat=(j%2?wood:copper).clone();mat.side=THREE.DoubleSide;
    const shell=new THREE.Mesh(g,mat);shell.receiveShadow=true;group.add(shell);
  }
  for(const side of [-1,1]){
    solidPart(granite,cx+side*16.57,y+1.98,front+1.15,2.05,3.28,2.3);
    solidPart(cream,cx+side*16.56,y+2.99,front+.95,2.12,.4,2.4);
    ledges.push(part(group,shade,cx+side*16,y+.95,front+11,2.6,1.1,20));
  }
  solidPart(shade,cx,y+2.85,cz+11.8,15,4.6,1);
  const sign=enamel(group,{title:'HATCH SHELL',subtitle:'CHARLES RIVER ESPLANADE',
    ink:'#55382a',width:6.5,height:1.03});
  sign.position.set(cx,y+.67,front-.037);sign.rotation.y=Math.PI;
  return {deck,ledges,solids};
}

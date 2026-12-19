import * as THREE from 'three';
import { batchParts, enamel, finish, paintTexture, part, probeDestination } from './destination-craft.js';

function parquet() {
  return paintTexture(1024,544,c => {
    c.fillStyle = '#ad7950'; c.fillRect(0,0,1024,544);
    for (let u=0;u<32;u++) for (let v=0;v<17;v++) {
      const x=u*32,z=v*32,k=(u*17+v*31)%11;
      c.fillStyle = `hsl(${34+k*.35} 50% ${57+k}%)`;
      c.fillRect(x,z,31,31);
      c.fillStyle = '#60391d33';
      for (let j=4;j<31;j+=7) {
        if ((u+v)%2) c.fillRect(x+j,z,1,31);
        else c.fillRect(x,z+j,31,1);
      }
    }
    const green = '#164a34';
    c.lineWidth=8; c.strokeStyle=green; c.strokeRect(8,8,1008,528);
    c.lineWidth=3.5; c.strokeStyle='#ffeed3';
    c.strokeRect(26,25,972,494);
    c.beginPath(); c.moveTo(512,25); c.lineTo(512,519); c.stroke();
    c.beginPath(); c.arc(512,272,66,0,Math.PI*2); c.stroke();
    for (const [x,dir] of [[26,1],[998,-1]]) {
      c.fillStyle=green; c.fillRect(dir>0?x:x-178,202,178,140);
      c.strokeRect(dir>0?x:x-178,202,178,140);
      c.beginPath(); c.arc(x+178*dir,272,58,-Math.PI/2,Math.PI/2,dir<0); c.stroke();
      c.beginPath(); c.arc(x+47*dir,272,218,-1.34,1.34,dir<0); c.stroke();
    }
    c.beginPath(); c.arc(512,272,41,0,Math.PI*2); c.fillStyle=green; c.fill();
    c.fillStyle='#fff6dc'; c.textAlign='center'; c.font='bold 23px Georgia';
    c.fillText('BOSTON',512,279);
  });
}

export function buildArena(group) {
  const physics = new THREE.Group();
  group.add(physics);
  const charcoal = finish(0x20282b), concrete = finish(0x626562);
  const trim = finish(0xd5b887), green = finish(0x214b39), burgundy = finish(0x502028);
  const seats = [], backs = [], rails = [], riserTrim = [], roof = [];
  const add = (mat,x,y,z,w,h,d) => {
    probeDestination(group.position,x,z);
    return part(physics,mat,x,y,z,w,h,d);
  };
  add(charcoal,0,-.1,0,121,.2,107);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(28.7,15.2),
    new THREE.MeshStandardMaterial({map:parquet(),roughness:.62}));
  court.rotation.x=-Math.PI/2; court.position.set(0,.004,.85);
  court.receiveShadow=true; group.add(court);

  for (const side of [-1,1]) {
    for (let row=0;row<11;row++) {
      const y=1.26+row*.58, z=side*(12.6+row*1.55);
      for (const [x,w] of [[-15.9,31.8],[24,14]]) {
        add(concrete,x,y-.31,z,w,.62,1.56);
        riserTrim.push([x,y-.08,z-side*.78,w,.14,.06]);
        for (let u=x-w/2+.8;u<x+w/2-.45;u+=.69) {
          if (Math.abs(u+6)<.8 || Math.abs(u-22)<.8) continue;
          seats.push([u,y+.22,z,.51,.13,.48]);
          backs.push([u,y+.46,z+side*.19,.51,.45,.1]);
        }
      }
    }
    if(side<0){
      add(green,-19.55,.86,-11.8,24.9,1.72,.24);
      add(green,2.55,.86,-11.8,14.9,1.72,.24);
      add(green,23.2,.86,-11.8,15.6,1.72,.24);
    } else add(green,0,.86,11.8,62,1.72,.24);
    add(green,side*20,.67,1, .25,1.34,25.4);
    for (let row=0;row<5;row++) {
      const z=side*(37+row*2.25),y=11+row*1.15;
      add(concrete,0,y-.6,z,93,1.2,2.27);
      for (let u=-45;u<46;u+=.85) {
        if (Math.abs(u%12)<1.1) continue;
        seats.push([u,y+.23,z,.65,.15,.6]);
        backs.push([u,y+.49,z+side*.23,.65,.47,.12]);
      }
    }
    for (const x of [-47,47]) {
      add(charcoal,x,10,side*33,5,20,8);
      for (let j=0;j<8;j++) roof.push([x,2+j*2.4,side*28.94,4.5,1.25,.08]);
    }
  }

  for (let step=1;step<=5;step++) {
    const y=step*.21;
    add(concrete,-6,y/2,-9.6-(step-1)*.5,2.2,y,.5);
  }

  // The lower-bowl service aisle, its opposite seat wall, and the
  // northeast access ramp are actual rendered collision geometry.
  add(concrete,-34,2.73,-24,2.08,5.46,6);
  add(concrete,-35.5,3.72,-24,.92,7.44,6);
  add(concrete,-30.8,3.05,-24,3.9,6.10,6);
  add(green,-32.79,6.11,-24,.14,1.3,6);
  for (let j=0;j<12;j++) rails.push([-35.05,7.96,-26.9+j*.52,.07,1,.07]);

  const geometry = new THREE.BufferGeometry();
  const front=-13.607,back=-35.5,high=8.801;
  const a=[10.25,0,front], b=[15.25,0,front], c=[15.25,high,back], d=[10.25,high,back];
  const e=[10.25,0,back], f=[15.25,0,back];
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    ...a,...b,...c,...a,...c,...d,...a,...d,...e,...b,...f,...c,...e,...d,...c,...e,...c,...f,
  ],3));
  geometry.computeVertexNormals();
  probeDestination(group.position,12.75,front);
  probeDestination(group.position,12.75,back);
  const ramp = new THREE.Mesh(geometry,concrete);
  ramp.receiveShadow=true; physics.add(ramp);
  for (const x of [10.33,15.17]) for (let z=-14.5;z>back;z-=1.1) {
    const post=add(trim,x,(front-z)*high/(front-back)+.46,z,.075,.92,.075);
    post.userData.wallOnly=true;
  }
  for (const x of [10.33,15.17]) {
    const rail=part(group,trim,x,high/2+.93,(front+back)/2,.08,.1,Math.hypot(high,front-back));
    rail.rotation.x=Math.atan2(high,front-back);
  }

  for (const side of [-1,1]) {
    add(green,side*17.15,1.42,0,.9,2.84,1.16);
    add(charcoal,side*16.45,3.24,0,1.7,.27,.3);
    add(new THREE.MeshStandardMaterial({color:0xbad5cd,transparent:true,opacity:.48,roughness:.24}),
      side*15.57,3.57,0,.1,1.05,1.85);
    part(group,trim,side*15.5,3.18,0,.2,.1,1.95);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(.23,.021,6,24),finish(0xd65724));
    hoop.rotation.x=Math.PI/2; hoop.position.set(side*15.1,3.05,0); group.add(hoop);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(.22,.13,.43,12,3,true),
      new THREE.MeshBasicMaterial({color:0xffedcf,wireframe:true,transparent:true,opacity:.66}));
    net.position.set(side*15.1,2.82,0); group.add(net);
  }

  for (const z of [-39,-25,-11,0,11,25,39]) {
    roof.push([0,24.6,z,116,.75,.5],[0,27.2,z,116,.34,.36]);
    for (let x=-52;x<=52;x+=4) {
      roof.push([x,26,z,.18,3,.18]);
    }
  }
  const wallBands = [], wallPilasters = [];
  for (const side of [-1,1]) {
    part(group,concrete,side*59.5,14.4,0,1,28.8,108);
    part(group,concrete,0,14.4,side*53.5,118,28.8,1);
    for (const y of [8.5,17.8,22.8]) {
      wallBands.push([side*58.94,y,0,.22,.52,107],[0,y,side*52.94,118,.52,.22]);
    }
    for (let z=-48;z<=48;z+=8) wallPilasters.push([side*58.7,20,z,.56,7,.5]);
    for (let x=-52;x<=52;x+=8) wallPilasters.push([x,20,side*52.7,.5,7,.56]);
  }
  batchParts(group,green,wallBands);
  batchParts(group,trim,wallPilasters);
  part(group,charcoal,0,29,0,125,.9,109);
  part(group,charcoal,0,13.15,.85,8.7,3.5,7.9);
  part(group,green,0,11.34,.85,8.9,.29,8.1);
  part(group,green,0,15.02,.85,9.1,.34,8.3);
  for (const [x,z,yaw,w] of [[0,4.82,0,8],[0,-3.12,Math.PI,8],[4.37,.85,Math.PI/2,7.2],[-4.37,.85,-Math.PI/2,7.2]]) {
    const sign=enamel(group,{title:'BOSTON',subtitle:'TD GARDEN   /   PARQUET LEVEL',
      ink:'#16362b',trim:'#7ac7a3',width:w,height:2.9});
    sign.position.set(x,13.2,z); sign.rotation.y=yaw;
  }
  for (const x of [-8,-5.7,-3.4,3.4,5.7,8]) {
    const banner=enamel(group,{title:'BOSTON',subtitle:'RAISE THE BANNERS',
      ink:x<0?'#1e5339':'#582c21',width:1.7,height:3.4});
    banner.position.set(x,19.8,-12);
    const backFace=banner.clone(); backFace.rotation.y=Math.PI;
    backFace.position.z-=.025;group.add(backFace);
  }
  batchParts(group,burgundy,seats);
  batchParts(group,green,backs);
  batchParts(group,trim,rails);
  batchParts(group,charcoal,roof);
  batchParts(group,trim,riserTrim);
  return physics;
}

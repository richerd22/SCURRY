import * as THREE from 'three';
import { batchParts, enamel, finish, part, probeDestination } from './destination-craft.js';

// Left field, 37 feet of green sheet steel, with the hand-operated scoreboard
// at its foot. Slates hang in the innings already played.
function monsterFace() {
  const cv=document.createElement('canvas'); cv.width=2048; cv.height=512;
  const c=cv.getContext('2d');
  c.fillStyle='#2c6349'; c.fillRect(0,0,2048,512);
  for (let x=0;x<2048;x+=64) for (let y=0;y<512;y+=128) {
    c.fillStyle=(x/64+y/128)%2 ? 'rgba(255,255,255,.028)' : 'rgba(0,0,0,.035)'; c.fillRect(x,y,64,128);
    c.fillStyle='rgba(8,30,20,.5)'; c.fillRect(x,y,2,128); c.fillRect(x,y,64,2);
    c.fillStyle='rgba(200,225,205,.2)'; c.fillRect(x+2,y+2,1,124);
  }
  c.fillStyle='#1d4a35'; c.fillRect(0,0,2048,14);
  c.fillStyle='#e9d9a0'; c.fillRect(0,14,2048,4);
  c.textBaseline='middle';
  const text=(word,x,y,px,align='center',fill='#f1ead2')=>{
    c.font=`700 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`; c.textAlign=align; c.fillStyle=fill; c.fillText(word,x,y);
  };
  const slate=(word,x,y,w,h,fill)=>{
    c.fillStyle='#0f2a1d'; c.fillRect(x,y,w,h); c.strokeStyle='#cfc7a4'; c.lineWidth=2; c.strokeRect(x+1,y+1,w-2,h-2);
    if (word!=='') text(word,x+w/2,y+h/2+2,h*.82,'center',fill);
  };
  const L=300,T=258,W=1240,H=226;
  c.fillStyle='#143a28'; c.fillRect(L,T,W,H); c.strokeStyle='#e6dcb4'; c.lineWidth=5; c.strokeRect(L,T,W,H);
  for (let i=1;i<=9;i++) text(String(i),L+286+(i-1)*62,T+28,34);
  ['R','H','E'].forEach((k,i)=>text(k,L+880+i*74,T+28,34,'center','#f3cf6b'));
  [['VISITORS',[0,1,0,0,2,0,0],[3,7,1]],['BOSTON',[1,0,0,3,0,0,''],[4,9,0]]].forEach(([team,innings,total],r)=>{
    const y=T+52+r*62; text(team,L+22,y+27,46,'left');
    for (let i=0;i<9;i++) slate(innings[i]===undefined?'':String(innings[i]),L+260+i*62,y,52,54);
    total.forEach((n,i)=>slate(String(n),L+850+i*74,y,60,54,'#f3cf6b'));
  });
  text('AT BAT',L+22,T+200,30,'left'); slate('7',L+116,T+180,46,38);
  [['BALL',4,2,'#6fce7b'],['STRIKE',3,1,'#f3cf6b'],['OUT',3,2,'#e2604c']].reduce((x,[word,n,on,lit])=>{
    text(word,x,T+200,30,'left'); x+=c.measureText(word).width+20;
    for (let i=0;i<n;i++) { c.beginPath(); c.arc(x+12,T+199,12,0,7); c.fillStyle=i<on?lit:'#0c2116'; c.fill(); x+=34; }
    return x+36;
  },L+210);
  // the operator's door and slots
  c.fillStyle='#0d2418'; c.fillRect(L+1120,T+70,84,150); c.strokeStyle='#cfc7a4'; c.lineWidth=3; c.strokeRect(L+1120,T+70,84,150);
  c.fillStyle='#e9c46a'; c.beginPath(); c.arc(L+1190,T+150,5,0,7); c.fill();
  text('GREEN MONSTER',1024,120,92,'center','#e9dfb8'); text('FENWAY PARK   LEFT FIELD',1024,190,34,'center','#c9c39b');
  text('310',1900,430,96,'center','#f1ead2');
  const map=new THREE.CanvasTexture(cv); map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=8;
  return map;
}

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
  // The climb is the wall: unroll its slope so the scoreboard is painted on the
  // surface players see. Anything standing behind it is buried.
  const uv=ramp.attributes.uv,rows=v.count/2,run=[0];
  for (let i=rows-2;i>=0;i--) // from the warning track up
    run.push(run.at(-1)+Math.hypot(v.getY(i*2)-v.getY(i*2+2),v.getZ(i*2)-v.getZ(i*2+2)));
  const crest=run[rows-1-Array.from({length:rows},(_,i)=>i).findLast(i=>v.getZ(i*2)<=monster.faceZ)];
  for (let i=0;i<rows;i++) for (const s of [0,1])
    uv.setXY(i*2+s,s,Math.min(.995,run[rows-1-i]/crest));
  ramp.computeVertexNormals();
  const deck=new THREE.Mesh(ramp,new THREE.MeshStandardMaterial({map:monsterFace(),roughness:.86}));
  deck.receiveShadow=true; group.add(deck);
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

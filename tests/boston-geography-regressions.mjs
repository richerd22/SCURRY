import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
const from=(path)=>import('data:text/javascript;base64,'+
 Buffer.from(readFileSync(new URL(path,import.meta.url),'utf8')).toString('base64'));
const {BREWER_FOUNTAIN,PARK_ST_HEADHOUSE,PARK_ST_ENTRY,BOYLSTON_ENTRY,ARLINGTON_ENTRY,STATE_HOUSE}=
  await from('../js/world/boston-landmark-layout.js');
const {MBTA_STATIONS}=await from('../js/systems/mbta-rules.js');
const {LANDMARKS}=await from('../js/systems/discovery-rules.js');
test('Brewer and Park Street are at the EAST/northeast Common entrance, not Charles Street',()=>{
 assert.ok(PARK_ST_HEADHOUSE.x>165 && PARK_ST_HEADHOUSE.z< -20);
 assert.ok(BREWER_FOUNTAIN.x>130 && BREWER_FOUNTAIN.z< -50);
 assert.ok(BREWER_FOUNTAIN.x<PARK_ST_HEADHOUSE.x);
 assert.ok(Math.hypot(BREWER_FOUNTAIN.x-PARK_ST_HEADHOUSE.x,
  BREWER_FOUNTAIN.z-PARK_ST_HEADHOUSE.z)>12);
});
test('all three surface station E spots match actual neighborhoods',()=>{
 const by=Object.fromEntries(MBTA_STATIONS.map(s=>[s.id,s]));
 const matching=(s,p)=>assert.deepEqual([s.surfaceX,s.surfaceZ],[p.x,p.z]);
 matching(by.park,PARK_ST_ENTRY);
 matching(by.boylston,BOYLSTON_ENTRY);
 matching(by.arlington,ARLINGTON_ENTRY);
 assert.ok(BOYLSTON_ENTRY.x>170&&BOYLSTON_ENTRY.z>75,
   'Boylston Green Line is at Tremont/Boylston, not Charles/Boylston');
 assert.ok(ARLINGTON_ENTRY.x<-170&&ARLINGTON_ENTRY.z>70);
 assert.ok(Math.abs(PARK_ST_HEADHOUSE.x+PARK_ST_HEADHOUSE.openStairDX-
  PARK_ST_ENTRY.x)<.01,'real open staircase is the actual E trigger');
});
test('Park Street headhouse and stair clear the State House foundation',()=>{
 const south=STATE_HOUSE.z+STATE_HOUSE.halfDepth;
 assert.ok(PARK_ST_HEADHOUSE.z-2.6>south+30,'the station stands at Tremont, not in the hill');
 assert.ok(PARK_ST_ENTRY.z-2.2>south+30);
});
test('Park Street headhouse plinth reaches downhill terrain without moving its top',()=>{
 const art=readFileSync(new URL('../js/world/landmarks.js',import.meta.url),'utf8');
 const groundHeight=(x,z)=>6+(x-PARK_ST_HEADHOUSE.x)*.4+(z-PARK_ST_HEADHOUSE.z)*.1;
 const visibleGroundHeight=(x,z)=>groundHeight(x,z)-.05;
 const foundation=art.slice(art.indexOf('function plinthBottom('),art.indexOf('  // the stairwell inside the glass'));
 let plinth;
 runInNewContext(foundation+'\n}\nbuildParkStStation();',{
  THREE:{Group:class{}}, PARK_ST_HEADHOUSE, S:{}, granite:{},
  groundHeight, visibleGroundHeight,
  box:(w,h,d,mat,x,y,z)=>{plinth={w,h,d,x,y,z};},
 });
 const {x,z}=PARK_ST_HEADHOUSE, gy=groundHeight(x,z);
 assert.equal(plinth.y+plinth.h/2,.5);
 assert.equal(plinth.w,7.2);
 assert.equal(plinth.d,5.2);
 assert.ok(gy+plinth.y-plinth.h/2<=visibleGroundHeight(x-plinth.w/2,z-plinth.d/2));
});
test('Brewer atlas discovery follows the moved physical fountain',()=>{
 const b=LANDMARKS.find(l=>l.id==='fountain');
 assert.deepEqual([b.x,b.z],[BREWER_FOUNTAIN.x,BREWER_FOUNTAIN.z]);
});

test('rendered plaza paint, wet paving, terrain contact and fountain props never diverge',()=>{
 const world=readFileSync(new URL('../js/world/world.js',import.meta.url),'utf8');
 const art=readFileSync(new URL('../js/world/landmarks.js',import.meta.url),'utf8');
 assert.doesNotMatch(world,/-25\s*,\s*-58/,
   'old west-Common Brewer ghost must not remain in any paint layer');
 assert.match(world,/terrainDisc\(BREWER_FOUNTAIN\.x,BREWER_FOUNTAIN\.z,10,wetPathMat\)/);
 assert.match(world,/terrainDisc\(BREWER_FOUNTAIN\.x,BREWER_FOUNTAIN\.z,BREWER_FOUNTAIN\.plazaRadius,pathBorderMat/);
 assert.match(world,/\[BREWER_FOUNTAIN\.x,BREWER_FOUNTAIN\.z,10\]/);
 assert.match(world,/PLAZA_TOPS = .*BREWER_FOUNTAIN\.x/);
 assert.match(art,/const \{ x,z \} = BREWER_FOUNTAIN, gy = groundHeight/);
});

test('no path runs under the State House, and the station stands on level ground',()=>{
 const world=readFileSync(new URL('../js/world/world.js',import.meta.url),'utf8');
 const PATHS=runInNewContext(world.match(/export const PATHS = (\[[\s\S]*?\n\]);/)[1],{PARK_ST_HEADHOUSE});
 const {x,z,halfWidth,halfDepth}=STATE_HOUSE;
 for(const line of PATHS)for(let i=1;i<line.length;i++)for(let k=0;k<=200;k++){
  const px=line[i-1][0]+(line[i][0]-line[i-1][0])*k/200,pz=line[i-1][1]+(line[i][1]-line[i-1][1])*k/200;
  assert.ok(Math.abs(px-x)>halfWidth+1||Math.abs(pz-z)>halfDepth+1,'path under the building at '+px+','+pz);
 }
 // The terrace and the Brewer rise have both died away here.
 assert.ok(PARK_ST_HEADHOUSE.z-3> -50 && Math.hypot(PARK_ST_HEADHOUSE.x-BREWER_FOUNTAIN.x,PARK_ST_HEADHOUSE.z-BREWER_FOUNTAIN.z)>42);
});

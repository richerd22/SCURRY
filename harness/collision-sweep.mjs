import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.SCURRY_BASE_URL || 'http://127.0.0.1:8000';
const out = '.ci/browser-smoke';
const results = [];
const approaches = [];
const arenaGrid = [];
const browser = await chromium.launch({headless:true,args:[
  '--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox',
]});
mkdirSync(out,{recursive:true});

try {
  const page = await browser.newPage({viewport:{width:640,height:400}});
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(base+'/?qa=1&diag=1&lowq=1&nolock=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => !!window.__scurryCollisionSweep,null,{timeout:120000});
  // Canopy limbs are built on the fitted trees, so wait for those models.
  await page.evaluate(async () => {
    const { whenModelsSettled } = await import('/js/systems/models.js');
    await whenModelsSettled();
  });
  await page.locator('#play-game').click();

  const portal = async (label,flag) => {
    await page.evaluate(label => {
      const qa = window.__scurryQA, item = qa.interactions().find(i => i.label.includes(label));
      if (!item) throw Error('Missing portal: '+label);
      qa.place(item.x,item.y,item.z);
      if (!qa.state().prompt?.includes(label)) throw Error('Wrong portal prompt: '+qa.state().prompt);
    },label);
    await page.keyboard.press('e');
    await page.waitForFunction(flag => window.__scurryQA.state()[flag],flag,{timeout:30000});
  };
  const sweep = async realm => {
    await page.waitForFunction(realm => window.__scurryCollisionSweep.inventory(realm).length,
      realm,{timeout:120000});
    const inventory = await page.evaluate(realm => window.__scurryCollisionSweep.inventory(realm),realm);
    for (const [index] of inventory.entries()) {
      for (const reverse of [false,true]) {
        await page.evaluate(args => window.__scurryCollisionSweep.prepare(...args),[realm,index,reverse]);
        await page.keyboard.down('w');
        let result;
        try { result = await page.evaluate(() => window.__scurryCollisionSweep.run()); }
        finally { await page.keyboard.up('w'); }
        results.push(result);
        writeFileSync(out+'/collision-sweep.json',JSON.stringify({results,errors},null,2));
        console.log(realm,result.name,reverse ? 'reverse' : 'forward',
          `${result.distance.toFixed(2)}/${result.length.toFixed(2)}m`,JSON.stringify(result.first));
      }
    }
    await page.evaluate(() => window.__scurryCollisionSweep.finish());
  };

  const approach = async (name,x,z,yaw,steps,check,seedY=0,jump=false,walk=true,perch=false) => {
    await page.evaluate(({x,z,yaw,seedY,perch}) => {
      const qa=window.__scurryQA;
      qa.place(x,seedY,z,yaw);
      window.__scurryCollisionSweep.prepareApproach(x,perch ? seedY : qa.state().floor,z,yaw);
    },{x,z,yaw,seedY,perch});
    if (walk) await page.keyboard.down('w');
    if (jump) await page.keyboard.down(' ');
    let trace;
    try { trace=await page.evaluate(steps=>window.__scurryCollisionSweep.approach(steps),steps); }
    finally {
      if (jump) await page.keyboard.up(' ');
      if (walk) await page.keyboard.up('w');
      await page.evaluate(()=>window.__scurryCollisionSweep.finish());
    }
    approaches.push({name,...trace});
    writeFileSync(out+'/collision-sweep.json',JSON.stringify({results,approaches,errors},null,2));
    console.log('COLLISION APPROACH',name,JSON.stringify(trace));
    check(trace);
  };

  const probeArena = async () => {
    const rows = [
      ...[-6,0,6].map(z=>['parquet',[-4,0,z],[4,0,z],true,true]),
      ...[-12,0,12].map(x=>['court cross',[x,0,-4],[x,0,4],true,true]),
      ['east backboard',[13,0,0],[15,0,0],true,true],
      ['west backboard',[-13,0,0],[-16,0,0],true,true],
      ['east basket support',[13,0,0],[22,0,0],false,false],
      ['west basket support',[-13,0,0],[-23,0,0],false,false],
      ['northeast ramp',[12.75,7.394,-32],[12.75,8.198,-34],true,true],
      ['west seating stairs',[-6,0,-9],[-6,1.26,-12.6],true,true],
      ['northeast ramp rail post',[14.5,3,-21.1],[15.55,3,-21.1],false,false],
      ['southwest bowl seats',[-30,6.10,-24],[-31,0,-24],true,false],
      ['southwest seat wall',[-34.2,5.46,-24],[-30,0,-24],false,false],
      ['southwest tier',[-34.2,5.46,-24],[-36,0,-24],false,false],
      ['southeast bowl',[10,0,8],[27,0,25],false,false],
      ['northwest bowl',[-10,0,-7],[-27,0,-24],false,false],
      ['north bowl',[0,0,-6],[0,0,-20],false,false],
      ['south bowl',[0,0,6],[0,0,22],false,false],
    ];
    const world=([x,y,z])=>[x-6000,y,z+6000];
    for (const [label,a,b,clear,both] of rows) {
      for (const [from,to] of both ? [[a,b],[b,a]] : [[a,b]]) {
        await page.evaluate(([from,to])=>window.__scurryCollisionSweep.prepareArenaProbe(from,to),[world(from),world(to)]);
        await page.keyboard.down('w');
        let row;
        try { row=await page.evaluate(()=>window.__scurryCollisionSweep.arenaProbe()); }
        finally { await page.keyboard.up('w'); }
        const length=Math.hypot(to[0]-from[0],to[2]-from[2]);
        arenaGrid.push({label,from,to,length,clear,...row});
        console.log('ARENA GRID',JSON.stringify(arenaGrid.at(-1)));
      }
    }
    await page.evaluate(()=>window.__scurryCollisionSweep.finish());
    writeFileSync(out+'/collision-sweep.json',JSON.stringify({results,approaches,arenaGrid,errors},null,2));
    for (const row of arenaGrid) {
      assert.deepEqual(row.first,{},row.label);
      if (row.clear) assert.ok(row.distance>=row.length*.99,row.label+' should be traversable');
      else assert.ok(row.distance>0 && row.distance<row.length*.99 && row.wallAhead,
        row.label+' should stop at a visible wall');
    }
  };

  await sweep('park');
  await approach('State House west foundation',158,-103,Math.PI,160,({start,end,maxRise})=>{
    assert.ok(end.z>start.z+1.5,'the Beacon Street approach must reach the granite');
    assert.ok(end.z<=-101.22+1e-6 && maxRise<=1.3,'the squirrel must stop outside the foundation');
  });
  await approach('State House front steps',186,-77,0,260,({start,end})=>{
    assert.ok(end.z<-83.3,'the middle arch must let the squirrel through to the doors');
    assert.ok(Math.abs(end.y-start.y-2)<.12,'the doors stand on the portico floor');
  });
  // The centre and south gates: across Charles Street from park to park, both ways.
  for (const [name,z0,z1] of [['centre',-15,-18],['south',30,30]])
    for (const [way,x0,x1,za,zb] of [['east',-70,-31,z0,z1],['west',-31,-70,z1,z0]])
      await approach(`Charles Street ${name} gates ${way}`,x0,za,Math.atan2(x0-x1,za-zb),2400,({end,maxRise})=>{
        assert.ok((end.x-x1)*Math.sign(x1-x0)>=0,'the crossing must run gate to gate, stopped at '+end.x);
        assert.ok(maxRise<=.1,'the crossing must not pop the squirrel: '+maxRise);
      });
  // A gate leaf is solid iron, and its top rail holds a squirrel.
  await approach('Gate leaf from the side',-36.6,-23,0,200,({start,end})=>{
    assert.ok(end.z<start.z-1&&end.z>-25.47,'the open leaf must stop the squirrel, ended at '+end.z);
  });
  const leaf=await page.evaluate(async()=>{
    const {makeGateLeaves}=await import('/js/world/entrance-layout.js');
    const {groundHeight}=await import('/js/world/world.js');
    return makeGateLeaves(groundHeight).find(l=>l.id==='common-charles-centre');
  });
  await approach('Gate leaf top rail',leaf.x0+.8,leaf.z0+.1,Math.atan2(leaf.x0-leaf.x1,leaf.z0-leaf.z1),40,({start,end})=>{
    assert.ok(Math.abs(start.y-leaf.rail.y0)<.25,'the hinge end must hold the squirrel: '+start.y);
    assert.ok(end.x>start.x+.5&&end.y<start.y&&end.y>leaf.rail.y1-.02,'the rail must carry it toward the latch');
  },leaf.rail.y0,false,true,true);
  await portal('dive into the burrow','inBurrow');
  for (const [realm,label,flag] of [
    ['fenway','long west run','inFenway'],['garden','north run','inGarden'],
    ['cityhall','east run','inCityHall'],['esplanade','river run','inEsplanade'],
  ]) {
    await portal(label,flag);
    await sweep(realm);
    if (realm==='garden') {
      await approach('TD Garden lower bowl',-6034.2,5976,Math.PI/2,90,({start,end,maxRise})=>{
        assert.ok(end.x<start.x-.5,'the bowl approach must reach the tier');
        assert.ok(end.x>-6035.1 && maxRise<=1.3,'the bowl must block the stride, not lift the player onto the tier');
      },5.46);
      await probeArena();
    } else if (realm==='esplanade') {
      await approach('Hatch Shell riser standing jump',-3000,-5987.21,Math.PI,6,({start,end})=>{
        assert.ok(end.y>start.y && Math.hypot(end.x-start.x,end.z-start.z)<1e-6,
          'jumping in place outside the stage must not move the squirrel sideways');
      },1.17,true,false);
      await approach('Hatch Shell riser low jump',-3000,-5987.21,Math.PI,6,({end})=>{
        assert.ok(end.y>1.17 && end.y<1.59 && end.z<=-5987.2,
          'a low jump must not enter the stage before clearing the riser');
      },1.17,true);
      await approach('Hatch Shell side ledge',-2986,-5982,-Math.PI/2,70,({end})=>{
        assert.ok(end.x>-2985.3 && Math.abs(end.y-2.67)<.01,'the ledge must support the squirrel on top');
      },1.84);
    }
    await portal('dive back to the burrows','inBurrow');
  }
  const counts = Object.fromEntries(['penetration','snag','fallThrough'].map(metric =>
    [metric,results.filter(row => row.first[metric]).length]));
  const incomplete = results.filter(row => !row.completed || row.meshSamples === 0).length;
  writeFileSync(out+'/collision-sweep.json',JSON.stringify({counts,incomplete,results,approaches,arenaGrid,errors},null,2));
  console.log('COLLISION SWEEP '+JSON.stringify({legs:results.length,incomplete,...counts}));
  const canopy = results.filter(row => row.kind === 'canopy').length;
  assert.equal(results.length-canopy,68,'every roof, ledge and stage route must be walked both ways');
  assert.equal(canopy,88,'all 44 limbs between the fitted crowns must be walked both ways');
  assert.deepEqual(errors,[]);
  assert.deepEqual({incomplete,...counts},{incomplete:0,penetration:0,snag:0,fallThrough:0});
} finally {
  await browser.close();
}

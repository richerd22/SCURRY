import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.SCURRY_BASE_URL || 'http://127.0.0.1:8000';
const out = '.ci/browser-smoke';
const results = [];
const approaches = [];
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
  await page.locator('#title').click();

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

  const approach = async (name,x,z,yaw,steps,check,seedY=0) => {
    await page.evaluate(({x,z,yaw,seedY}) => {
      const qa=window.__scurryQA;
      qa.place(x,seedY,z,yaw);
      window.__scurryCollisionSweep.prepareApproach(x,qa.state().floor,z,yaw);
    },{x,z,yaw,seedY});
    await page.keyboard.down('w');
    let trace;
    try { trace=await page.evaluate(steps=>window.__scurryCollisionSweep.approach(steps),steps); }
    finally {
      await page.keyboard.up('w');
      await page.evaluate(()=>window.__scurryCollisionSweep.finish());
    }
    approaches.push({name,...trace});
    writeFileSync(out+'/collision-sweep.json',JSON.stringify({results,approaches,errors},null,2));
    console.log('COLLISION APPROACH',name,JSON.stringify(trace));
    check(trace);
  };

  await sweep('park');
  await approach('State House west foundation',158,-103,Math.PI,160,({start,end,maxRise})=>{
    assert.ok(end.z>start.z+1.5,'the Beacon Street approach must reach the granite');
    assert.ok(end.z<=-101.22+1e-6 && maxRise<=1.3,'the squirrel must stop outside the foundation');
  });
  await portal('dive into the burrow','inBurrow');
  for (const [realm,label,flag] of [
    ['fenway','long west run','inFenway'],['garden','north run','inGarden'],
    ['cityhall','east run','inCityHall'],['esplanade','river run','inEsplanade'],
  ]) {
    await portal(label,flag);
    if (realm === 'garden') {
      await page.waitForFunction(() => ['ready','deferred-floor'].includes(window.__scurryQA.state().gardenAssetStatus),
        null,{timeout:120000});
      if (await page.evaluate(() => window.__scurryQA.state().gardenAssetStatus === 'deferred-floor')) {
        await portal('dive back to the burrows','inBurrow');
        await portal(label,flag);
      }
    }
    await sweep(realm);
    if (realm==='garden') {
      await approach('TD Garden lower bowl',-6034.2,5976,Math.PI/2,90,({start,end,maxRise})=>{
        assert.ok(end.x<start.x-.5,'the bowl approach must reach the tier');
        assert.ok(end.x>-6035.1 && maxRise<=1.3,'the bowl must block the stride, not lift the player onto the tier');
      },5.46);
    }
    await portal('dive back to the burrows','inBurrow');
  }
  const counts = Object.fromEntries(['penetration','snag','fallThrough'].map(metric =>
    [metric,results.filter(row => row.first[metric]).length]));
  const incomplete = results.filter(row => !row.completed || row.meshSamples === 0).length;
  writeFileSync(out+'/collision-sweep.json',JSON.stringify({counts,incomplete,results,approaches,errors},null,2));
  console.log('COLLISION SWEEP '+JSON.stringify({legs:results.length,incomplete,...counts}));
  assert.deepEqual(errors,[]);
  assert.deepEqual({incomplete,...counts},{incomplete:0,penetration:0,snag:0,fallThrough:0});
} finally {
  await browser.close();
}

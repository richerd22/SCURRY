// SCURRY real-browser smoke test. CI-only Playwright, no in-game dependency.
// Serves the existing static main branch and checks WebGL + screenshot
// pose readiness, desktop map hotkey, mobile touch map, runtime errors.
// Not a substitute for a physical iPhone or visual acceptance.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { checkParkGrounding } from './park-grounding.mjs';

const base = process.env.SCURRY_BASE_URL || 'http://127.0.0.1:8000';
const suite = process.env.SCURRY_TEST_MODE || 'all';
if (!['gameplay','visuals','all'].includes(suite))
  throw new RangeError('SCURRY_TEST_MODE must be gameplay, visuals, or all');
const out = '.ci/browser-smoke';
mkdirSync(out, { recursive: true });
const faults = [];
const retiredModel = /\/assets\/models\/(?:garden|fenway|fenway-neighborhood|cityhall|hatchshell)\.glb$/;
const results = [];
const launch = () => chromium.launch({
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-gpu-sandbox',
  ],
});
const browser = await launch();
async function checkScene(browser, pose, mobile = false, eye = 0.25, hour = 17.6) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } :
      pose === 'seat-chairs' ? { width: 800, height: 560 } : { width: 1024, height: 720 },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await context.newPage();
  const retiredRequests = [];
  page.on('request',request => {
    if(retiredModel.test(new URL(request.url()).pathname))retiredRequests.push(request.url());
  });
  const title = (mobile ? 'mobile-' : 'desktop-') + pose +
    (eye!==0.25 ? '-human-eye' : '')+(hour===0?'-midnight':'');
  page.on('pageerror', e => faults.push(title + ': JS ' + (e.stack || e.message)));
  page.on('console', m => {
    if(m.type()==='error')faults.push(title + ': console ' + m.text());
  });
  try {
    const url = base + '/?shot=' + encodeURIComponent(pose) + '&lowq=1&t=' + hour +
      '&eye=' + eye +
      (mobile ? '&touch=1' : '')+
      (pose.startsWith('tdgarden')?'&qa=1':'');
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    assert.equal(response?.status(), 200, title + ': static page must load');
    await page.waitForFunction(() => window.__scurryReady === true, null,
      { timeout: 120000, polling: 400 });
    const info = await page.evaluate(() => {
      const canvas = document.querySelector('#app canvas');
      let context = null;
      try { context = canvas?.getContext('webgl2') || canvas?.getContext('webgl'); }
      catch { /* surface missing is a test failure below */ }
      const version = document.querySelector('meta[name="scurry-version"]')?.content;
      return {
        canvas: !!canvas, webgl: !!context,
        width: canvas?.width, height: canvas?.height,
        hud: !!document.getElementById('hud-stash'),
        version,
        map: !!document.getElementById('map-panel'),
        touch: getComputedStyle(document.getElementById('touchui')).display !== 'none',
        arenaFloor:window.__scurryQA?.state()?.floor??null,
      };
    });
    assert.ok(info.canvas && info.webgl, title + ': missing WebGL canvas');
    assert.ok(info.width > 0 && info.height > 0, title + ': invalid drawing buffer');
    assert.ok(info.hud && info.map && info.version, title + ': HUD/map or version missing');
    assert.equal(info.touch, mobile, title + ': touch controls do not match device');
    assert.deepEqual(retiredRequests,[],'retired destination models must never be fetched');
    if(pose==='tdgarden')assert.ok(Math.abs(info.arenaFloor??Infinity)<.001,
      'procedural parquet must be the playable y=0 floor');
    if(pose==='tdgardenbowl')assert.ok(info.arenaFloor>0,
      'the procedural lower-bowl pose must stand on seating, not the arena floor');
    if(pose==='spawn'){
      const grassPixels = await page.evaluate(async () => {
        const { S } = await import('/js/state.js');
        const { image } = S.grassTufts[0].material.map;
        const { data } = image.getContext('2d').getImageData(0, 0, image.width, image.height);
        let opaque = 0, green = 0, transparent = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] === 0) transparent++;
          if (data[i + 3] !== 255) continue;
          opaque++;
          if (data[i + 1] > data[i] && data[i + 1] > data[i + 2]) green++;
        }
        return { opaque, green, transparent };
      });
      assert.ok(grassPixels.opaque > 0 && grassPixels.green === grassPixels.opaque,
        'opaque blades on the instanced grass cards must have a green albedo');
      assert.ok(grassPixels.transparent > 0, 'grass cards must retain transparent cutouts');
      const mallHits = await page.evaluate(async () => {
        const { S } = await import('/js/state.js');
        const { Raycaster, Vector3 } = await import('three');
        const ribbons = S.scene.children.filter(mesh => mesh.geometry?.type === 'BufferGeometry' &&
          ['gravel-detail', 'sett-detail'].includes(mesh.material?.customProgramCacheKey?.()));
        return [-18, -12.95].map(z => {
          const ray = new Raycaster(new Vector3(2.4, 20, z), new Vector3(0, -1, 0));
          return ray.intersectObjects(ribbons, false)[0]?.face.normal.y ?? 0;
        });
      });
      assert.ok(mallHits[0] > 0, 'the Mall gravel apron must face up and render from above');
      assert.ok(mallHits[1] > 0, 'the Mall sett edging must face up and render from above');
    }
    if (pose === 'lamps' && hour === 0) {
      const lighting = await page.evaluate(async () => {
        const { S } = await import('/js/state.js');
        const { ShaderLib } = await import('three');
        const { postLampLevel } = await import('/js/world/post-lamps.js');
        const { updateDaycycle } = await import('/js/systems/daycycle.js');
        const pond = S.frogPondMat;
        const hemi = S.scene.children.find(light => light.isHemisphereLight);
        const fill = () => hemi.intensity * (0.2126 * hemi.color.r + 0.7152 * hemi.color.g + 0.0722 * hemi.color.b);
        const hour = S.timeHours;
        const midnight = {
          fill: fill(),
          poolLevel: postLampLevel.value,
          separatePond: pond !== S.waterMat && S.waterMeshes.some(mesh => mesh.material === pond),
          coolPond: pond.emissive.b > pond.emissive.r,
          subduedPond: pond.emissiveIntensity < S.waterMat.emissiveIntensity,
        };
        const materials = [...new Set(S.scene.children.map(mesh => mesh.material).filter(material =>
          ['lawn-detail', 'gravel-detail', 'sett-detail'].includes(material?.customProgramCacheKey?.())))];
        const combinedMaterials = materials.filter(material => {
          const shader = { ...ShaderLib.standard, uniforms: {} };
          material.onBeforeCompile(shader);
          const channel = material.customProgramCacheKey() === 'lawn-detail' ? '0.5).r' : '0.8).g';
          return shader.uniforms.uPostLampMap?.value?.isTexture &&
            shader.uniforms.uPostLampLevel === postLampLevel &&
            shader.fragmentShader.includes('texture2D(uDetail, vGroundXZ * ' + channel) &&
            shader.fragmentShader.includes('texture2D(uPostLampMap, vPostLampUv)');
        }).length;
        S.timeHours = 19.55;
        updateDaycycle(0);
        const duskFill = fill();
        S.timeHours = hour;
        updateDaycycle(0);
        return { ...midnight, duskFill, combinedMaterials };
      });
      assert.ok(lighting.separatePond && lighting.coolPond && lighting.subduedPond,
        'Frog Pond must use a separate, subdued cool grade at midnight');
      assert.ok(lighting.poolLevel > 0, 'post-lamp ground pools must be lit at midnight');
      assert.equal(lighting.combinedMaterials, 3,
        'lawn, gravel and setts must retain their surface detail under the post lamps');
      assert.ok(lighting.fill < lighting.duskFill * 0.65,
        'midnight hemisphere fill must leave the ground noticeably darker than dusk');
    }
    // SwiftShader screenshots occasionally need >30s when other WebGL
    // CI workers share a saturated runner. Keep the actual screenshot
    // mandatory; only extend the I/O deadline, never skip visual proof.
    await page.screenshot({ path: out + '/' + title + '.png',
      animations: 'disabled', timeout: 180000 });
    if (mobile) {
      await page.locator('#map-toggle').tap();
      assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'), 'true');
      assert.equal(await page.locator('#map-panel').getAttribute('aria-hidden'), 'false');
      assert.ok(await page.locator('#map-legend button').count() >= 6,
        'numbered landmark legend must be visible on the phone');
      assert.equal(await page.locator('#map-legend [data-note-id="duck-island"]').count(),1,
        'Duck Island is an explicitly navigable map destination');
      assert.equal(await page.locator('#map-legend [data-transit="true"]').count(),3,
        'all three real MBTA station entrances must be on the park atlas');
      await page.locator('#map-guide-toggle').tap();
      assert.equal(await page.locator('#map-guide').isVisible(),true,
        'Field Notes must open in map panel');
      assert.equal(await page.locator('#map-guide [role="listitem"]').count(),15);
      await page.screenshot({path:out+'/'+title+'-field-notes.png'});
      await page.locator('#map-overview-toggle').tap();
      assert.equal(await page.locator('#map-canvas').isVisible(),true,
        'Field Notes must return to the atlas');
      await page.screenshot({ path: out + '/' + title + '-atlas.png' });
      await page.locator('#map-legend button').first().tap();
      assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'),'false');
      assert.equal(await page.locator('#map-route').getAttribute('aria-hidden'),'false');
      assert.match(await page.locator('#map-route').innerText(),/garden bridge/i);
      await page.locator('#map-route').tap();
      assert.equal(await page.locator('#map-route').getAttribute('aria-hidden'),'true');
    } else {
      await page.keyboard.press('KeyG');
      assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('KeyG');
      assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'), 'false');
    }
    results.push({ title, status: 'PASS', ...info });
    console.log(title + ': PASS ' + JSON.stringify(info));
  } catch (error) {
    faults.push(title + ': ' + (error.stack || error));
    console.log(title + ': FAIL ' + error.message);
    results.push({ title, status: 'FAIL' });
    try { await page.screenshot({ path: out + '/' + title + '-failure.png' }); }
    catch { /* no screenshot possible after an unavailable page */ }
  } finally {
    await context.close();
  }
}

async function checkCanopyWalk(page, touch) {
  await page.evaluate(async () => {
    await (await import('/js/systems/models.js')).whenModelsSettled(); // limbs join the fitted trees
    const { surfaceAt } = await import('/js/systems/player.js');
    const { visibleGroundHeight } = await import('/js/world/world.js');
    // Open-air middle of the Common-to-Charles snag limb, toward the street.
    const x = -35.8, z = -38.94;
    const y = surfaceAt(x, z, Infinity);
    if (y - visibleGroundHeight(x, z) < 4.5) throw Error('missing Charles snag branch');
    window.__scurryQA.place(x, y, z, Math.PI / 2);
  });
  if (touch) {
    await page.evaluate(() => {
      const stick = document.getElementById('stick-base'), r = stick.getBoundingClientRect();
      stick.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles:true, cancelable:true, pointerType:'touch', pointerId:46,
        clientX:r.left + r.width/2, clientY:r.top + r.height/2 - 52,
      }));
    });
  } else await page.keyboard.down('w');
  let walk;
  try {
    walk = await page.evaluate(() => window.__scurryQA.traceTerrainWalk(100, true));
  } finally {
    if (touch) {
      await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles:true, pointerType:'touch', pointerId:46,
      })));
    } else await page.keyboard.up('w');
  }
  assert.ok(walk.horizontalDistance > 2.5, 'squirrel must run along the branch');
  assert.ok(walk.start.y - walk.end.y > .2, 'squirrel must follow the sag in the wood');
  assert.equal(walk.nonGround, 0, 'squirrel must stay grounded on the branch');
  assert.equal(walk.climbs, 0, 'squirrel must not grab a trunk in the open span');
  assert.ok(walk.minMeshClear >= -.02 && walk.maxMeshClear <= .02,
    'squirrel feet must track rendered bark: ' + JSON.stringify(walk));
  console.log('CANOPY ' + (touch ? 'touch' : 'desktop') + ': PASS ' +
    walk.horizontalDistance.toFixed(2) + 'm on rendered bark');
}

async function checkCanopyJoins(page) {
  const report = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { walkSurface } = await import('/js/systems/collision.js');
    const strips = S.platformSegments.filter(s => s.branchTop && !s.isBandstandRoof);
    // Consecutive strips of a limb share their ring vertices.
    const routes = [];
    for (const strip of strips) {
      const last = routes.at(-1)?.at(-1);
      if (!last || last.branchTop[2][2] !== strip.branchTop[2][0]) routes.push([]);
      routes.at(-1).push(strip);
    }
    let worst = { step:0 };
    for (const route of routes) {
      const ends = [route[0].branchTop[2][1], route.at(-1).branchTop[3][2]];
      const discs = ends.map(p => S.platforms.find(d =>
        Math.hypot(p.x-d.x,p.z-d.z)<.001 &&
        Math.abs(p.y-d.y)<.001));
      if (!discs.every(Boolean)) throw Error('branch has no matching crown discs');
      for (const shoulder of [-.6,0,.6]) {
        let prev;
        for (const { branchTop } of route) {
          const near = branchTop[2][1], far = branchTop[3][2];
          const [nearSide,farSide] = shoulder < 0
            ? [branchTop[2][0],branchTop[3][0]] : [branchTop[4][1],branchTop[5][2]];
          const mix = (p,q,t) => ({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t});
          const a = mix(near,nearSide,Math.abs(shoulder)), b = mix(far,farSide,Math.abs(shoulder));
          const n = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.065);
          for (let i=0;i<=n;i++) {
            const {x,z} = mix(a,b,i/n);
            const y = walkSurface(x,z,Infinity,0,-100,discs,[],route);
            const step = prev === undefined ? 0 : Math.abs(y-prev);
            if (step>worst.step) worst={step,x,z,y,prev,ends,shoulder};
            prev=y;
          }
        }
      }
    }
    return {routes:routes.length,worst};
  });
  assert.ok(report.routes > 0 && report.worst.step < .2, 'canopy join step: '+JSON.stringify(report));
  console.log('CANOPY JOINS: PASS '+report.routes+' limbs, max footstep '+report.worst.step.toFixed(3)+'m');
}

async function checkParkContact(page, touch) {
  if (!touch) {
    const probe = await page.evaluate(async () => {
      const {S,MAP}=await import('/js/state.js');
      const {Vector3,Raycaster}=await import('three');
      const {surfaceAt,interactionLineClear,updatePlayer}=await import('/js/systems/player.js');
      const {groundHeight,visibleGroundHeight}=await import('/js/world/world.js');
      const {resolveHorizontal}=await import('/js/systems/collision.js');
      const {sfx}=await import('/js/systems/audio.js');
      const band=S.scene.children.find(o=>o.isGroup && o.position.x===140 && o.position.z===42 &&
        o.children.some(m=>m.geometry?.parameters?.thetaLength===1.36));
      const dome=band.children.find(m=>m.geometry?.parameters?.thetaLength===1.36);
      const roofErrors=[[140,42],[144.3,42],[145.8,46.5],[S.respawnPoint.x,S.respawnPoint.z]].map(([x,z])=>{
        const ray=new Raycaster(new Vector3(x,30,z),new Vector3(0,-1,0));
        return surfaceAt(x,z,30,0)-ray.intersectObject(dome)[0].point.y;
      });
      const gy=groundHeight(140,42);
      const stage=[surfaceAt(147,49,gy+1.2,0)-visibleGroundHeight(147,49),surfaceAt(143,46,gy+1.2,0)-gy];
      const columns=Array.from({length:8},(_,i)=>{
        const a=i*Math.PI/4+Math.PI/8, x=140+6.4*Math.cos(a), z=42+6.4*Math.sin(a);
        const p={x,y:gy+2,z};
        resolveHorizontal(p,S.solids,S.solidBoxes,S.walls,.22);
        return Math.hypot(p.x-x,p.z-z);
      });
      const wall=S.walls.find(w=>Math.abs(w.x0+62)<.1 && w.z0<-85);
      const mx=(wall.x0+wall.x1)/2, mz=(wall.z0+wall.z1)/2;
      const y=wall.maxY-.35;
      const throughFence=interactionLineClear({x:mx-.5,y,z:mz},mx+.5,y+.25,mz);
      const overFence=interactionLineClear({x:mx-.5,y:y+2,z:mz},mx+.5,y+2.25,mz);
      const qa=window.__scurryQA, save=qa.state();
      const land=sfx.land;
      let splashes=0;
      sfx.land=wet=>{ if (wet) splashes++; };
      try {
        const drop=(x,z)=>{
          qa.place(x,visibleGroundHeight(x,z)+.08,z);
          S.player.grounded=false;S.player.vel.y=-10;
          updatePlayer(.01,S.camera);
          if(!S.player.grounded)throw new Error('landing fixture did not contact the ground');
          return splashes;
        };
        return {roofErrors,stage,columns,throughFence,overFence,
          drySplashes:drop(21,51),wetSplashes:drop(MAP.frogPond.x,MAP.frogPond.z)};
      } finally {
        sfx.land=land;
        qa.place(save.pos.x,save.pos.y,save.pos.z,save.yaw);
      }
    });
    assert.ok(probe.roofErrors.every(e=>Math.abs(e)<1e-5),JSON.stringify(probe));
    assert.ok(Math.abs(probe.stage[0])<1e-5 && Math.abs(probe.stage[1]-1.1)<1e-5,JSON.stringify(probe));
    assert.ok(probe.columns.every(d=>d>=.439),JSON.stringify(probe));
    assert.equal(probe.throughFence,false);
    assert.equal(probe.overFence,true);
    assert.equal(probe.drySplashes,0);
    assert.equal(probe.wetSplashes,1);
  }
  const prior=await page.evaluate(()=>window.__scurryQA.state());
  try {
    const blocked=await page.evaluate(()=>{
      const qa=window.__scurryQA;
      const sign=qa.interactions().find(i=>i.label==='E - read Public Garden plaque');
      qa.place(-63.4,sign.y,sign.z,-Math.PI/2);
      return qa.state().prompt;
    });
    assert.doesNotMatch(blocked||'',/Public Garden plaque/,'pier hides the plaque from the back');
    const high=await page.evaluate(()=>{
      const qa=window.__scurryQA;
      const band=qa.interactions().find(i=>i.label==='E - inspect Parkman Bandstand');
      qa.place(141,band.y+8.4,42);
      return qa.state().prompt;
    });
    assert.doesNotMatch(high||'',/Parkman Bandstand/,'roof is out of reach of the stage interaction');
    for(const [id,pose,label,fact] of [
      ['bandstand',[140,50.8,0,.56],'inspect Parkman Bandstand','George F. Parkman'],
      ['monument',[60,-37.4,0,.52],'inspect Soldiers and Sailors Monument','Martin Milmore'],
      ['gate-plaque',[-59.95,-75.8,Math.PI/2,.47],'read Public Garden plaque','America’s first public botanical garden'],
    ]){
      await page.evaluate(async ([x,z,yaw,pitch])=>{
        const {S}=await import('/js/state.js');
        window.__scurryQA.placeOnTerrain(x,z,yaw);
        S.player.pitch=pitch;
      },pose);
      const hud=page.locator('#hud-act');
      await page.waitForFunction(label=>{
        const hud=document.getElementById('hud-act');
        return !hud.hidden && hud.textContent.includes(label);
      },label,{timeout:20000});
      assert.equal(await hud.locator('kbd').textContent(),touch?'ACT':'E');
      if(id!=='gate-plaque') {
        await page.waitForFunction(id =>
          JSON.parse(localStorage.getItem('scurry-field-notes-v1') || 'null')?.ids?.includes(id),id);
      }
      // The live park keeps moving, so an NPC's message or approach can take
      // the slot. Press again like a player would, and record what got in first.
      for(let attempt=1;;attempt++){
        if(touch)await page.locator('#btn-act').tap();
        else await page.keyboard.press('e');
        const read=await page.waitForFunction(fact=>document.getElementById('hud-toast').textContent.includes(fact),
          fact,{timeout:10000}).catch(()=>null);
        if(read)break;
        const state=await page.evaluate(()=>({toast:document.getElementById('hud-toast').textContent,...window.__scurryQA.state()}));
        console.log('LANDMARK RETRY '+id+' '+JSON.stringify(state));
        assert.ok(attempt<4,id+' never showed its landmark text');
        await page.evaluate(([x,z,yaw])=>window.__scurryQA.placeOnTerrain(x,z,yaw),pose);
      }
      if(process.env.SCURRY_CONTACT_SHOTS){
        await page.screenshot({path:process.env.SCURRY_CONTACT_SHOTS+'/'+(touch?'touch':'desktop')+'-'+id+'.png',timeout:180000});
      }
    }
  } finally {
    await page.evaluate(async p=>{
      const {S}=await import('/js/state.js');
      S.player.pitch=0;S.message=null;
      window.__scurryQA.place(p.pos.x,p.pos.y,p.pos.z,p.yaw);
    },prior);
  }
  console.log((touch?'touch':'desktop')+'-park-contact: PASS support, reach and landmark actions');
}

// Unlike screenshot poses, this scenario clicks PLAY and drives the live
// squirrel with real keyboard input. Local-only QA data gives a stable
// assertion surface without exposing player coordinates in production.
async function checkGameplay() {
  const context = await browser.newContext({viewport:{width:800,height:560}});
  const page = await context.newPage();
  const retiredRequests=[];
  page.on('request',request=>{
    if(retiredModel.test(new URL(request.url()).pathname))retiredRequests.push(request.url());
  });
  const title = 'desktop-live-play';
  page.on('pageerror', e => faults.push(title + ': JS ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error') faults.push(title + ': console ' + m.text()); });
  const get = () => page.evaluate(() => window.__scurryQA.state());
  try {
    const response = await page.goto(base + '/?qa=1&lowq=1&nolock=1', {waitUntil:'domcontentloaded',timeout:60000});
    assert.equal(response?.status(),200);
    await page.waitForFunction(() => !!window.__scurryQA && !!window.__scurryQA.state().pos,
      null,{timeout:120000});
    const seatConflicts = await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      const { seatSlots } = await import('/js/systems/seating.js');
      const { seatPlacementConflicts } = await import('/js/systems/seat-placement.js');
      return seatPlacementConflicts(seatSlots, { circles: S.solids, boxes: S.solidBoxes, walls: S.walls,
        burrows: S.interactables.filter(item => item.burrowEntrance) });
    });
    assert.deepEqual(seatConflicts, [], 'registered seat footprints must stay clear of park obstacles');
    assert.equal((await get()).started,false,'title should not auto-play');
    assert.deepEqual(retiredRequests,[],'Common boot must not fetch retired destination models');
    await checkParkGrounding(page);
    await page.screenshot({path:out+'/desktop-title.png'});
    await page.locator('#play-game').press('Enter', {timeout:30000});
    await page.waitForFunction(() => window.__scurryQA.state().started, null, {timeout:15000});
    const start = await get();
    await page.waitForFunction(() => /gold marker/.test(document.getElementById('forage-note').textContent));
    await page.screenshot({path:out+'/desktop-first-forage.png'});
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(() => /take acorn/.test(window.__scurryQA.state().prompt), null,
        {timeout:20000,polling:50});
    } finally { await page.keyboard.up('w'); }
    await page.keyboard.press('e');
    await page.waitForFunction(() => /Bury it/.test(document.getElementById('forage-step').textContent));
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.getElementById('pantry-meter').value === 1 &&
      document.getElementById('first-forage').hidden);
    const savedForage = await page.evaluate(() => JSON.parse(localStorage.getItem('scurry-save-v1')));
    assert.equal(savedForage.firstForageDone,true,'first burial permanently completes the guide');
    assert.equal(savedForage.stash,1,'first burial saves a real pantry snack');
    const fleet=await page.evaluate(()=>window.__scurryQA.surveySwanFleet());
    assert.equal(fleet.length,6,'the real six-boat fleet');
    const traffic=await page.evaluate(()=>window.__scurryQA.surveySwanTraffic());
    console.log('SWAN TRAFFIC '+JSON.stringify(traffic));
    assert.deepEqual(traffic.ids,['ride','west','east-1','east-2','north-east','north']);
    assert.ok(traffic.outsideBox<=0,'a drawn part leaves the proven hull box '+traffic.outsideBox);
    assert.equal(traffic.pairs,15);
    assert.ok(traffic.closest>=.15&&traffic.bank>=.35,'live boats too close '+JSON.stringify(traffic));
    for(const b of fleet){
      assert.equal(b.seats,5);assert.equal(b.backs,15,'three slats on each of five benches');
      assert.equal(b.hulls,2,'two pontoons');
      assert.equal(b.seated,20,'every rider sits on a drawn bench');
      assert.equal(b.passengers,20,'real five benches have four rider silhouettes each');
      assert.equal(b.passengerHeads,20,'every rendered torso has a visible head');
      assert.equal(b.pedalFeet,2,'stern operator has both real pedal shoe geometries');
      assert.ok(b.pedalSeparation>.2,
        'two pedals should oppose instead of both hovering in one static pose');
      assert.equal(b.seatColor,0xa93529);assert.equal(b.hullColor,0x1f6a4c);
      // Ranges bracket the photographs measured in docs/GARDEN-PHOTO-RATIOS.md.
      assert.ok(b.swanToRider>1.19&&b.swanToRider<1.38,'swan crown to seated heads '+b.swanToRider);
      assert.ok(b.operatorToSwan>.86&&b.operatorToSwan<1.02,'operator cap to swan crown '+b.operatorToSwan);
      assert.ok(b.operatorBehindNeck>.8,'the operator sits behind the neck '+b.operatorBehindNeck);
      assert.ok(b.freeboard<.45,'the deck rides low on its pontoons '+b.freeboard);
      assert.ok(b.drawCalls<=6,'a boat stays cheap to draw '+b.drawCalls);
    }
    const lagoon=await page.evaluate(()=>window.__scurryQA.surveyGardenLagoon());
    assert.ok(lagoon.count>1600,'lagoon 3D water/island sampling density');
    assert.ok(lagoon.waterHits>250&&lagoon.islandHits>8,'island hole and lake sampled');
    assert.ok(lagoon.islandHeight>.18&&lagoon.islandSolids>=4,
      'real island tree, boulders, and walkable raised terrain required: '+JSON.stringify(lagoon));
    assert.ok(lagoon.drySamples>120&&lagoon.minDryMeshY>=-.001,
      'coarse real island terrain triangles dipped below waterline: '+JSON.stringify(lagoon));
    assert.equal(lagoon.mismatches,0,
      'painted lagoon vs real water triangles disagree: '+JSON.stringify(lagoon));
    // Landfall is a physical state, not a fixed number of W keyframes.
    // Swim east from the lagoon, walk UP the island's graded bank and
    // stop as soon as real grounded feet are on the island soil.
    await page.evaluate(()=>window.__scurryQA.placeOnTerrain(-146,-29,-Math.PI/2));
    await page.keyboard.down('w');
    let landed=false,islandEnd=null,walkedSteps=0,lowestMesh=Infinity;
    const traversed=[];
    for(let i=0;i<22;i++){
      const walk=await page.evaluate(()=>window.__scurryQA.traceTerrainWalk(40));
      walkedSteps+=walk.steps;
      lowestMesh=Math.min(lowestMesh,walk.minMeshClear);
      assert.equal(walk.penetrations,0,'island wading must not penetrate terrain');
      assert.ok(walk.minMeshClear>=-.03,'island feet below real terrain triangles');
      traversed.push(...walk.samples);
      islandEnd=await get();
      if(islandEnd.grounded&&islandEnd.floor>.12&&
        islandEnd.pos.x>-138&&islandEnd.pos.x<-131&&
        Math.abs(islandEnd.pos.z+29)<1){
        landed=true;break;
      }
    }
    await page.keyboard.up('w');
    console.log('ISLAND PHYSICAL WALK '+JSON.stringify({landed,walkedSteps,
      end:islandEnd?.pos,grounded:islandEnd?.grounded,floor:islandEnd?.floor,
      lowestMesh,lastSamples:traversed.slice(-8)}));
    assert.ok(landed,'actual island landfall was not reached before crossing away');
    await page.waitForFunction(()=>{
      try{return JSON.parse(localStorage.getItem('scurry-field-notes-v1'))?.ids?.includes('duck-island');}
      catch{return false;}
    },null,{timeout:16000});
    console.log('ISLAND LANDFALL '+JSON.stringify({end:islandEnd.pos,
      steps:walkedSteps,lowestMesh}));
    const dock=await page.evaluate(()=>window.__scurryQA.surveySwanDock());
    assert.deepEqual(dock,{solids:14,posts:8,bollards:2,crate:1,signposts:2,deckY:.45},
      'physical dock posts, bollards, coil, crate and signposts must stay registered');
    const underpass=await page.evaluate(()=>window.__scurryQA.surveySwanBridgePassage());
    assert.ok(underpass.vertexCount>1800&&underpass.sweeps>90&&
      underpass.closeVertices>900,'insufficient real boat/underbridge vertex sweep: '+JSON.stringify(underpass));
    assert.ok(underpass.rayDiff<.015,'boat scan uses fake underside rather than true mesh: '+JSON.stringify(underpass));
    assert.deepEqual(underpass.crossings.map(c=>[c.from,c.to]),[[1,-1],[-1,1]],
      'Swan Boat must genuinely go under bridge SOUTH to NORTH and back again');
    assert.ok(underpass.crossings.every(c=>Math.abs(c.x+132)<2),
      'Swan Boat crossed water outside the centre of the real bridge');
    assert.ok(underpass.minMargin>=.15,
      'real rendered boat intersects physical arched bridge: '+JSON.stringify(underpass));
    assert.ok(underpass.triangleFaces>100&&underpass.triangleProbes>1000&&
      underpass.triangleBoundaryProbes>100,
      'face-level clipping missed real boat/bridge surfaces: '+JSON.stringify(underpass));
    assert.ok(underpass.minTriangleMargin>=.15,
      'boat TRIANGLE intersects bridge strip between original mesh vertices: '+
        JSON.stringify(underpass));
    assert.ok(underpass.routeMinBank>5,
      'full Swan Boat route is less than one hull length from physical bank: '+JSON.stringify(underpass));
    assert.ok(underpass.hullVertices>=5&&underpass.footprintProbes>20000&&
      underpass.actualHullMinBank>.35,
      'ACTUAL visible boat footprint touches an island or outside shore: '+JSON.stringify(underpass));
    console.log('GARDEN ACTUAL SWAN UNDERPASS AND HULL',
      JSON.stringify(underpass));
    const piers=await page.evaluate(()=>window.__scurryQA.surveyGardenBridgePiers());
    assert.equal(piers.meshes,4,'four visible granite bridge pylons');
    assert.equal(piers.solids,4,'each granite pylon must be fully physical');
    assert.equal(piers.stemMeshes,4,'four real iron globe-lamp stems');
    assert.equal(piers.stemSolids,4,'each lamp stem is physical at squirrel height');
    assert.ok(piers.minStemLength>.6&&piers.maxStemYDiff<.001,
      'visible stem and pole collision heights disagree: '+JSON.stringify(piers));
    assert.ok(piers.maxYDiff<.001&&piers.maxXZDiff<.001&&piers.deepest<-.9&&
      piers.minLakebedEmbed>.12,
      'bridge pylons must root into ACTUAL rendered lakebed, not float: '+JSON.stringify(piers));
    const lampRatio=(piers.lampRelativeHeight+.23)/piers.pierRelativeHeight;
    assert.ok(lampRatio>1.65&&lampRatio<1.95&&piers.pierRelativeHeight<2.75,
      'lamp and pier heights left the photographed ratio '+lampRatio);
    const lattice=await page.evaluate(()=>window.__scurryQA.surveyGardenBridgeLattice());
    assert.equal(lattice.instances,192,'two physically backed Victorian X bars per rail panel');
    assert.equal(lattice.railWalls,96,'all 48 panels × both rail sides registered');
    assert.equal(lattice.unsupported,0,'decorative X bars without physical walls');
    assert.ok(lattice.maxVerticalExcess<.015&&lattice.maxZDeviation<.001,
      'Victorian iron infill misses real physical railing: '+JSON.stringify(lattice));
    const bridge=await page.evaluate(()=>window.__scurryQA.surveyGardenBridge());
    assert.equal(bridge.count,225,'bridge deck + both ramps at 75 × 3 positions');
    assert.ok(bridge.maxAbsDiff<.015,
      'real rendered bridge differs from registered support: '+JSON.stringify(bridge));
    assert.ok(bridge.maxSolverDiff<.015,
      'real player support disagrees with registered bridge: '+JSON.stringify(bridge));

    // Two complete crossings, both shores, using the *actual* player
    // movement solver and browser-held W/Shift. Goose logic is tested by
    // the normal game loop; this tight synchronous traversal isolates
    // player contact/support so a goose charge cannot conceal a bad ramp.
    for(const fromWest of [true,false]){
      const x=fromWest?-163:-101;
      const yaw=fromWest?-Math.PI/2:Math.PI/2;
      await page.evaluate(({x,yaw})=>
        window.__scurryQA.placeOnTerrain(x,0,yaw),{x,yaw});
      await page.keyboard.down('Shift');
      await page.keyboard.down('w');
      const crossing=await page.evaluate(()=>window.__scurryQA.traceTerrainWalk(1000));
      await page.keyboard.up('w');
      await page.keyboard.up('Shift');
      assert.ok(crossing.horizontalDistance>57,
        'physical bridge route blocked: '+JSON.stringify(crossing.end));
      assert.ok(fromWest?crossing.end.x>-104:crossing.end.x<-159,
        'squirrel failed to reach opposite dry shore: '+JSON.stringify(crossing.end));
      assert.ok(crossing.minClear>-.03&&crossing.minMeshClear>-.03,
        'feet clipped visible terrain while crossing: '+JSON.stringify(crossing));
      assert.ok(crossing.nonGround<80,
        'approach ramp launches squirrel into air: '+JSON.stringify(crossing));
      const onDeck=crossing.samples.filter(s=>s.x>-147&&s.x<-117);
      assert.ok(onDeck.length>8&&onDeck.every(s=>s.feet>1.07)&&
        onDeck.some(s=>s.feet>3.1),
        'squirrel did not walk to real 3.20m bridge crest: '+JSON.stringify(onDeck));
    }
    await page.evaluate(()=>window.__scurryQA.placeOnTerrain(24,30,-2.2));
    await page.keyboard.down('w');
    await page.waitForFunction(initial => {
      const p=window.__scurryQA.state().pos;
      return Math.hypot(p.x-initial.x,p.z-initial.z)>0.12;
    },start.pos,{timeout:18000,polling:200});
    await page.keyboard.up('w');
    const afterWalk=await get();
    assert.ok(afterWalk.started&&!afterWalk.paused,'must remain in live play');
    // Explicit fallback mode: no pointer lock, but ordinary mouse dragging
    // must rotate the live squirrel camera (without causing a bite).
    await page.mouse.move(260,250);
    const yawBefore=(await get()).yaw;
    await page.mouse.down();
    await page.mouse.move(370,255,{steps:5});
    await page.mouse.up();
    const yawAfter=(await get()).yaw;
    assert.ok(Math.abs(yawAfter-yawBefore)>.1,'desktop mouse-drag fallback must rotate camera');
    // A mouse click on MAP is interface interaction, never a squirrel BITE.
    await page.locator('#map-toggle').click();
    assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'),'true');
    await page.locator('#map-close').click();
    assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'),'false');
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'CANVAS',
      'closing the atlas in mouse-drag mode restores keyboard focus to play');
    assert.ok((await get()).biteCooldown < .01,'UI clicks must not fire bite');
    // On a low-FPS software renderer a press-and-release in one browser
    // event task could be over before the next physics frame sees Space.
    await page.keyboard.down('Space');
    await page.waitForFunction(initialY => window.__scurryQA.state().pos.y>initialY+.04,
      afterWalk.pos.y,{timeout:10000,polling:100});
    await page.keyboard.up('Space');
    assert.equal(await page.locator('#map-toggle').getAttribute('aria-expanded'),'false',
      'Space jumps without reopening the atlas');
    // Land first: a jump rightly keeps its momentum through a pause.
    await page.waitForFunction(() => window.__scurryQA.state().grounded, null, {timeout:60000});

    // A held movement key must be discarded on pause/resume even when its
    // physical keyup was never delivered to the game.
    await page.keyboard.down('w');
    await page.keyboard.press('p');
    assert.equal((await get()).paused,true);
    assert.equal((await get()).audioPaused,true,'pause must silence procedural audio');
    await page.locator('#resume-game').click();
    assert.equal((await get()).paused,false);
    assert.equal((await get()).audioPaused,false,'resume must unpause audio');
    const resumed=await get();
    await page.waitForTimeout(650);
    const stopped=await get();
    assert.ok(Math.hypot(stopped.pos.x-resumed.pos.x,stopped.pos.z-resumed.pos.z)<.16,
      'pause must clear W instead of moving the squirrel after resume');
    await page.keyboard.up('w');

    // Portal transit uses the actual E handler and the live interactable
    // registry. QA may position feet, but never calls enterBurrow directly.
    const choose=async term => page.evaluate(term => {
      const item=window.__scurryQA.interactions().find(i=>i.label.includes(term));
      if(!item)throw Error('Missing interaction '+term);
      window.__scurryQA.place(item.x,item.y,item.z);
      return window.__scurryQA.state().prompt;
    },term);
    assert.match(await choose('dive into the burrow'), /burrow/i);
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.__scurryQA.state().inBurrow, null,{timeout:10000});
    assert.ok((await get()).grounded,'burrow arrival should be grounded');
    assert.match(await choose('pop back up'), /pop back up/i);
    await page.keyboard.press('e');
    await page.waitForFunction(() => !window.__scurryQA.state().inBurrow,null,{timeout:10000});
    assert.ok((await get()).grounded,'surface return must be grounded');

    // Every off-map destination must be reachable through its burrow door.
    for (const [entry,flag,note,marker,description] of [
      ['long west run','inFenway','fenway','home plate',/60 feet/],
      ['north run','inGarden','tdgarden','parquet',/Alternating grain/],
      ['east run','inCityHall','cityhall','city hall plaza',/opened in 1969/],
      ['river run','inEsplanade','esplanade','the hatch shell',/opened in 1940/]]) {
      await choose('dive into the burrow');
      await page.keyboard.press('e');
      await page.waitForFunction(() => window.__scurryQA.state().inBurrow,null,{timeout:10000});
      assert.match(await choose(entry), /run/i);
      await page.keyboard.press('e');
      await page.waitForFunction(flag => window.__scurryQA.state()[flag],flag,{timeout:10000});
      const destination=await get();
      assert.ok(destination.grounded,'arrival at '+flag+' must be grounded');
      assert.ok(Math.abs(destination.pos.y-destination.floor)<.1,
        'portal feet must meet sampled floor in '+flag+': '+JSON.stringify(destination));
      assert.ok(!destination.inBurrow,'portal must leave burrow');
      assert.deepEqual(retiredRequests,[],'visited destinations must not fetch retired models');
      // Let the first-visit Field Note toast finish dispatching before reading.
      await page.waitForFunction(id =>
        JSON.parse(localStorage.getItem('scurry-field-notes-v1'))?.ids?.includes(id),
        note,{timeout:15000});
      assert.match(await choose('read '+marker),new RegExp(marker,'i'));
      await page.keyboard.press('e');
      await page.waitForFunction(pattern =>
        new RegExp(pattern).test(document.getElementById('hud-toast').textContent),
        description.source,{timeout:10000});
      assert.match(await choose('dive back to the burrows'), /burrow/i);
      await page.keyboard.press('e');
      await page.waitForFunction(() => window.__scurryQA.state().inBurrow,null,{timeout:10000});
      // Return to surface, then re-enter normally for the next route.
      assert.match(await choose('pop back up'), /pop back up/i);
      await page.keyboard.press('e');
      await page.waitForFunction(() => !window.__scurryQA.state().inBurrow,null,{timeout:10000});
    }

    // Park crowd truth: night workers exist, but picnics/bench crowds/dogs
    // vanish in the middle of the night; noon restores the same pooled
    // actors without allocating new models or breaking E-prompt lifecycles.
    await page.evaluate(()=>window.__scurryQA.setTime(3));
    await page.waitForFunction(()=>{
      const p=window.__scurryQA.population();
      return p.picnics===0&&p.bench===0&&p.dogs===0&&p.nightWorker;
    },null,{timeout:30000,polling:100});
    const night=await page.evaluate(()=>window.__scurryQA.population());
    assert.equal(night.picnics,0,'3 AM must not have six unattended picnics');
    assert.equal(night.bench,0,'3 AM park benches must not be full of beg targets');
    assert.equal(night.dogs,0,'3 AM off-leash dog pack should be sleeping');
    assert.equal(night.nightWorker,true,'night-shift staff should be nearby');
    await page.evaluate(()=>window.__scurryQA.setTime(12));
    await page.waitForFunction(()=>window.__scurryQA.seats().some(s=>s.stage==='approach'),
      null,{timeout:12000,polling:50});
    await page.waitForFunction(()=>{
      const p=window.__scurryQA.population();
      const seats=window.__scurryQA.seats().filter(s=>s.stage==='sitting');
      return p.picnics>=4&&p.bench>=9&&p.dogs>=4&&!p.nightWorker &&
        ['garden-chairs','brewer-fountain','state-house-steps','soldiers-and-sailors-steps']
          .every(venue=>seats.some(s=>s.venue===venue));
    },null,{timeout:90000,polling:100});
    const noon=await page.evaluate(()=>window.__scurryQA.population());
    assert.ok(noon.picnics>=4 && noon.bench>=9 && noon.dogs>=4,
      'daytime must restore real park actors: '+JSON.stringify(noon));
    assert.equal(noon.nightWorker,false);

    const blanketFloorsMatch = await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      const { playerGroundHeight, surfaceAt } = await import('/js/systems/player.js');
      const { Vector3 } = await import('three');
      return S.blankets.every(b => {
        // The cloth is draped, so measure its drawn corner vertices.
        const cloth = b.mesh.getObjectByName('picnic-cloth');
        const vertices = cloth.geometry.attributes.position;
        const { widthSegments: w, heightSegments: h } = cloth.geometry.parameters;
        return [0, w, h * (w + 1), h * (w + 1) + w].every(i => {
          const p = cloth.localToWorld(new Vector3().fromBufferAttribute(vertices, i));
          const x = p.x + (b.x - p.x) * .005, z = p.z + (b.z - p.z) * .005;
          return Math.abs(surfaceAt(x, z, playerGroundHeight(x, z), .08) - p.y) < .005;
        });
      });
    });
    assert.equal(blanketFloorsMatch, true, 'walking support must reach every visible picnic cloth corner');

    const furniture = await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      const { seatSlots } = await import('/js/systems/seating.js');
      const { visibleGroundHeight } = await import('/js/world/world.js');
      const { whenModelsSettled } = await import('/js/systems/models.js');
      const { Box3, Vector3 } = await import('three');
      await whenModelsSettled();
      const benches = S.scene.children.filter(node => node.name === 'park-bench').map(group => {
        const footLevels = [];
        const point = new Vector3();
        group.traverseVisible(mesh => {
          if (!mesh.isMesh) return;
          const vertices = mesh.geometry.attributes.position;
          for (let i = 0; i < vertices.count; i++) {
            mesh.localToWorld(point.fromBufferAttribute(vertices, i));
            const gap = point.y - visibleGroundHeight(point.x, point.z);
            if (Math.abs(gap + .015) < .001) footLevels.push(point.y);
          }
        });
        const slot = seatSlots.find(slot => slot.kind === 'bench' &&
          Math.hypot(slot.x - group.position.x, slot.z - group.position.z) < .02);
        const rail = seatSlots.find(candidate => candidate.kind === 'backrest' && candidate.parentSeatId === slot?.id);
        return { contacts: footLevels.length, grade: Math.max(...footLevels) - Math.min(...footLevels),
          seat: slot?.y - group.position.y, rail: rail?.y - group.position.y };
      });
      const picnics = S.blankets.flatMap(b => [b.owner0, b.owner1]).map(({ mesh }) => {
        mesh.updateMatrixWorld(true);
        const bounds = new Box3();
        for (const c of mesh.children) if (c.visible) bounds.expandByObject(c, true);
        const { y } = mesh.userData.blanketSeat;
        return { gap: bounds.min.y - y, height: bounds.max.y - y, rigged: mesh.userData.actor.model };
      });
      return { benches, picnics };
    });
    assert.equal(furniture.benches.length, 22);
    assert.ok(furniture.benches.some(b => b.grade > .15), 'bench footing must cover a real slope');
    for (const b of furniture.benches) {
      assert.ok(b.contacts >= 16, JSON.stringify(b));
      assert.ok(Math.abs(b.seat - .545) < 1e-6 && Math.abs(b.rail - 1.18) < 1e-6, JSON.stringify(b));
    }
    assert.equal(furniture.picnics.length, 12);
    for (const pose of furniture.picnics) {
      assert.ok(pose.rigged && pose.gap >= -.001 && pose.gap < .015, JSON.stringify(pose));
      assert.ok(pose.height < 1.35, 'blanket owners must stay in a floor-sitting pose');
    }

    const seated = await page.evaluate(() => window.__scurryQA.seats().filter(s => s.stage === 'sitting'));
    for (const kind of ['bench', 'chair', 'rim', 'step'])
      assert.ok(seated.some(s => s.kind === kind), 'visitors must use ' + kind + ' seats');
    const hips = await page.evaluate(async () => {
      const { seatSlots } = await import('/js/systems/seating.js');
      const { Vector3 } = await import('three');
      return seatSlots.filter(s => seatedVisitor(s)).map(s => {
        const mesh = s.occupant.mesh;
        const joint = name => (mesh.getObjectByName(name + 'L') || mesh.getObjectByName(name + '.L'))
          .getWorldPosition(new Vector3());
        const hip = joint('UpperLeg');
        const knee = joint('LowerLeg');
        const right = mesh.getObjectByName('UpperLegR') || mesh.getObjectByName('UpperLeg.R');
        hip.lerp(right.getWorldPosition(new Vector3()), .5);
        const forwardX = Math.sin(s.rotY), forwardZ = Math.cos(s.rotY);
        const dx = hip.x - s.x, dz = hip.z - s.z;
        return { kind: s.kind, side: dx * forwardZ - dz * forwardX, depth: dx * forwardX + dz * forwardZ,
          heading: Math.cos(mesh.rotation.y - s.rotY),
          kneeForward: (knee.x - hip.x) * forwardX + (knee.z - hip.z) * forwardZ };
      });
      function seatedVisitor(s) {
        return s.kind !== 'blanket' && s.occupant?.stage === 'sitting' && s.occupant.mesh.userData.actor.model;
      }
    });
    for (const [kind, halfDepth] of [['bench', .30], ['chair', .245], ['rim', .17], ['step', .26]]) {
      const poses = hips.filter(h => h.kind === kind);
      assert.ok(poses.length, 'missing rigged ' + kind + ' sitter');
      for (const h of poses) {
        assert.ok(Math.abs(h.side) < .25 && Math.abs(h.depth) < halfDepth, JSON.stringify(h));
        assert.ok(h.heading > .999 && h.kneeForward > .20, JSON.stringify(h));
        if (kind === 'chair') assert.ok(Math.abs(h.depth) < .06, JSON.stringify(h));
      }
    }
    const sitter = seated.find(s=>s.venue==='garden-chairs');
    await page.evaluate(s => window.__scurryQA.placeOnTerrain(
      s.x + Math.sin(s.rotY) * .85, s.z + Math.cos(s.rotY) * .85, s.rotY), sitter);
    await page.waitForFunction(()=>/beg from sitter/.test(window.__scurryQA.state().prompt || ''));
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__scurryQA.state().begging > 0);
    await page.waitForFunction(()=>window.__scurryQA.state().begging <= 0,null,{timeout:90000});
    await page.evaluate(s=>window.__scurryQA.place(s.x,s.y,s.z), sitter);
    await page.waitForFunction(id=>!window.__scurryQA.seats()[id].stage, sitter.id,{timeout:60000});

    const backrest = await page.evaluate(()=>window.__scurryQA.seats().find(s=>s.kind==='backrest' && s.x > 69 && s.x < 71));
    await page.evaluate(s=>window.__scurryQA.place(s.x,s.y,s.z), backrest);
    await page.waitForFunction(()=>/perch on backrest/.test(window.__scurryQA.state().prompt || ''));
    await page.keyboard.press('e');
    await page.waitForFunction(s=>window.__scurryQA.state().perch===s.id, backrest);
    await page.keyboard.down('Space');
    try {
      await page.waitForFunction(s=>window.__scurryQA.state().pos.y>s.y+.2 &&
        window.__scurryQA.state().perch===null, backrest);
    } finally { await page.keyboard.up('Space'); }
    await page.waitForFunction(s=>window.__scurryQA.state().grounded &&
      Math.abs(window.__scurryQA.state().pos.y-s.y)<.03, backrest,{timeout:60000});

    // Real-keyboard MBTA flow: enter Park Street from the Common, inspect
    // separate subway realm, hide under bench and meet a harmless staff
    // shooing. Check the alternate burrow-market connection both ways.
    assert.match(await choose('enter PARK STREET station'),/PARK STREET/i);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__scurryQA.state().inMBTA,null,{timeout:8000});
    let transit=await get();
    assert.equal(transit.inBurrow,false,'street entrance is not a rat hole');
    assert.ok(Math.abs(transit.pos.y-transit.floor)<.1,'MBTA floor must be supported');
    assert.equal(await page.evaluate(()=>window.__scurryQA.mbta().inMBTA),true);
    assert.match(await choose('hide beneath the station bench'),/hide beneath/i);
    await page.keyboard.press('e');
    assert.equal(await page.evaluate(()=>window.__scurryQA.mbta().hidden),true);
    assert.match(await choose('come out from under the bench'),/come out/i);
    await page.keyboard.press('e');
    assert.equal(await page.evaluate(()=>window.__scurryQA.mbta().hidden),false);
    // Fast-forward *the real updateMBTA simulation* in localhost QA,
    // not its relocation action. SwiftShader can render only ~1fps.
    await page.evaluate(()=>window.__scurryQA.advanceMBTA(3.6));
    await page.evaluate(()=>window.__scurryQA.place(8000+76,0,-8000+0));
    await page.evaluate(()=>window.__scurryQA.advanceMBTA(2.5));
    await page.waitForFunction(()=>!window.__scurryQA.state().inMBTA,
      null,{timeout:10000,polling:120});
    const escorted=await get();
    assert.ok(escorted.grounded&&!escorted.inBurrow);
    assert.ok(Math.abs(escorted.pos.y-escorted.floor)<.1);
    // At the moment of dismissal the portal cooldown prevents immediately
    // re-entering. Exercise the old burrow entry first while it expires.
    assert.match(await choose('dive into the burrow'),/burrow/i);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__scurryQA.state().inBurrow,
      null,{timeout:8000});
    await page.evaluate(()=>window.__scurryQA.advanceMBTA(3.6));
    await page.waitForFunction(()=>
      window.__scurryQA.wildlife().filter(a=>a.underground&&a.visible).length>2,
      null,{timeout:30000,polling:200});
    const beforeResidents=await page.evaluate(()=>window.__scurryQA.wildlife()
      .filter(a=>a.underground&&a.visible));
    assert.ok(beforeResidents.length>2,'shared underground must have living NPCs');
    assert.match(await choose('take the rat passage'),/rat passage/i);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__scurryQA.state().inMBTA,
      null,{timeout:8000});
    assert.equal((await get()).inBurrow,false);
    await page.evaluate(()=>window.__scurryQA.advanceMBTA(3.6));
    assert.match(await choose('return to the rat market'),/rat market/i);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__scurryQA.state().inBurrow,
      null,{timeout:8000});
    assert.ok(Math.abs((await get()).pos.y)<.05,
      'MBTA to rat market must land precisely on the tunnel floor');
    assert.match(await choose('pop back up'),/pop back up/i);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>!window.__scurryQA.state().inBurrow,
      null,{timeout:8000});

    // The real dock and real E prompt must mount the actual moving boat;
    // peeking/hiding and safe landing also run through E, not direct
    // internal action calls. Local QA only fast-forwards the tour clock.
    await page.evaluate(()=>window.__scurryQA.place(-140.5,.45,47.9));
    assert.match((await get()).prompt,/sneak aboard the Swan Boat/i);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__scurryQA.state().onSwanBoat,
      null,{timeout:5000});
    const aboard0=await get();
    assert.equal(aboard0.swan.stage,'moving');
    assert.equal(aboard0.swan.hidden,true);
    await page.evaluate(()=>window.__scurryQA.advanceSwanRide(2));
    const aboard1=await get();
    assert.ok(Math.hypot(aboard1.pos.x-aboard0.pos.x,
      aboard1.pos.z-aboard0.pos.z)>.15,
      'stowaway must travel with an actually moving boat');
    // Measured against the drawn planks and the drawn water, not a fixed height.
    const footing=await page.evaluate(async()=>{
      const {S}=await import('/js/state.js'),THREE=await import('three');
      const feet=S.player.pos,down=new THREE.Vector3(0,-1,0);
      S.scene.updateMatrixWorld(true);
      // A paw-sized patch: a single ray can fall between two planks.
      let deck=-Infinity;
      for(const dx of [-.08,0,.08])for(const dz of [-.08,0,.08]){
        const ray=new THREE.Raycaster(new THREE.Vector3(feet.x+dx,feet.y+.3,feet.z+dz),down);
        deck=Math.max(deck,ray.intersectObjects(S.boats,true)[0]?.point.y??-Infinity);
      }
      const lagoon=S.waterMeshes.filter(m=>m.userData.scurryLagoonWater);
      return {feet:feet.y,deck,lagoons:lagoon.length,
        water:lagoon[0].getWorldPosition(new THREE.Vector3()).y};
    });
    console.log('SWAN FOOTING '+JSON.stringify(footing));
    assert.ok(Math.abs(footing.feet-footing.deck)<.06,
      'the stowaway stands on the drawn deck '+JSON.stringify(footing));
    assert.ok(footing.lagoons===1&&footing.feet-footing.water>.2,
      'feet ride above the water, not below the lagoon '+JSON.stringify(footing));
    await page.keyboard.press('e');
    assert.equal((await get()).swan.hidden,false,'E peeks over the boat benches');
    await page.keyboard.press('e');
    assert.equal((await get()).swan.hidden,true,'E hides from operator again');
    assert.equal(await page.evaluate(()=>window.__scurryQA.finishSwanRide()),true);
    assert.equal((await get()).swan.stage,'docked');
    await page.keyboard.press('e');
    assert.equal((await get()).onSwanBoat,false,'E returns to the real dock');
    assert.ok(Math.abs((await get()).pos.y-.45)<.01,
      'boat exit must meet existing dock physics deck');

    // New historical Garden E actions must be reachable just outside the
    // corresponding real colliders, not floating off by the old monument.
    await page.evaluate(()=>window.__scurryQA.placeOnTerrain(-81.8,-80,0));
    await page.waitForFunction(()=>/count the Ducklings/i.test(
      window.__scurryQA.state().prompt||''),null,{timeout:30000,polling:200});
    await page.keyboard.press('e');
    await page.evaluate(()=>window.__scurryQA.placeOnTerrain(-188,0,0));
    await page.waitForFunction(()=>/inspect Washington statue/i.test(
      window.__scurryQA.state().prompt||''),null,{timeout:30000,polling:200});
    await page.keyboard.press('e');

    // At least one real squirrel interaction is rendered and keyboard
    // reachable; the same E handler handles passengers and wildlife.
    // A burrow squirrel is not a surface squirrel. Start beside an
    // authored surface resident, then wait for the real updateWildlife
    // tick to make that realm visible before testing the actual E prompt.
    const resident=await page.evaluate(()=>window.__scurryQA.wildlife()
      .find(a=>a.kind==='squirrel'&&!a.underground));
    assert.ok(resident,'a surface squirrel must exist');
    await page.evaluate(a=>window.__scurryQA.place(a.x,a.y,a.z),resident);
    await page.waitForFunction(()=>window.__scurryQA.wildlife().some(a=>
      a.kind==='squirrel'&&!a.underground&&a.visible&&
      Math.hypot(a.x-window.__scurryQA.state().pos.x,
        a.z-window.__scurryQA.state().pos.z)<2),
      null,{timeout:30000,polling:200});
    const critter=await page.evaluate(()=>window.__scurryQA.wildlife()
      .find(a=>a.kind==='squirrel'&&!a.underground&&a.visible&&
        Math.hypot(a.x-window.__scurryQA.state().pos.x,
          a.z-window.__scurryQA.state().pos.z)<2));
    assert.ok(critter,'living surface squirrel must appear after real update');
    await page.evaluate(a=>window.__scurryQA.place(a.x,a.y,a.z),critter);
    await page.waitForFunction(()=>/chatter with squirrel|share your food with squirrel/i
      .test(window.__scurryQA.state().prompt||''),
      null,{timeout:30000,polling:200});
    await page.keyboard.press('e');
    await page.waitForFunction(id=>window.__scurryQA.wildlife().some(a=>a.id===id&&a.friendly>0),
      critter.id,{timeout:15000});

    // A passerby stops and faces the player for the actual keyboard beg.
    const passerby=await page.evaluate(()=>{
      const qa=window.__scurryQA;
      for(const w of qa.passersby()){
        if(!w.visible||w.cooldown>0)continue;
        qa.place(w.x+.75,w.y,w.z);
        if(/beg from passerby/i.test(qa.state().prompt))return w;
      }
      return null;
    });
    assert.ok(passerby,'a moving passerby must have a reachable E prompt');
    await page.keyboard.press('e');
    await page.waitForFunction(id=>{
      const w=window.__scurryQA.passersby().find(a=>a.id===id);
      return w.begging&&w.role==='idle';
    },passerby.id,{timeout:15000,polling:100});
    const stoppedBeg=await page.evaluate(id=>window.__scurryQA.passersby().find(a=>a.id===id),passerby.id);
    await page.waitForFunction(({id,x,yaw,z})=>{
      const qa=window.__scurryQA,w=qa.passersby().find(a=>a.id===id);
      const p=qa.state().pos,dx=p.x-w.x,dz=p.z-w.z;
      return w.begging&&w.cooldown<25.8&&Math.hypot(w.x-x,w.z-z)<.01&&
        Math.cos(w.yaw-Math.atan2(dx,dz))>.99&&Math.cos(w.yaw-yaw)>.99;
    },stoppedBeg,{timeout:15000,polling:100});
    await page.waitForFunction(id=>!window.__scurryQA.passersby().find(a=>a.id===id).begging,
      passerby.id,{timeout:20000,polling:100});

    // Independent *rendered* sidewalk wedge parity, not merely shared
    // formula agreement between the layout and platform collision.
    const curbs=await page.evaluate(()=>window.__scurryQA.surveySidewalkSurfaces());
    writeFileSync(out+'/sidewalk-visual-collision.json',JSON.stringify(curbs,null,2));
    assert.equal(curbs.count,168,'full Charles Street sidewalk visual sample grid');
    assert.ok(curbs.maxAbsDiff<.005,
      'concrete mesh not aligned to actual player support: '+JSON.stringify(curbs.worst));
    console.log('CURB VISUAL PARITY '+JSON.stringify(curbs));
    // World-wide independent mesh-vs-ground survey before actual movement:
    // 651 spatial points detect a miss between collision math and the
    // triangulated terrain even where no chosen path happened to go.
    const survey=await page.evaluate(()=>window.__scurryQA.surveyGroundTriangles());
    writeFileSync(out+'/terrain-triangle-survey.json',JSON.stringify(survey,null,2));
    assert.equal(survey.count,651);
    assert.equal(survey.negative,0,'world-wide feet sample below visible mesh');
    assert.ok(survey.min>=-.015,'terrain math below mesh '+JSON.stringify(survey.worstLow));
    assert.ok(survey.max<=.2,'terrain collision sits far above visible mesh '+JSON.stringify(survey.worstHigh));
    console.log('TERRAIN SURVEY '+JSON.stringify(survey));
    // Continuous open-world traversals. Real keyboard W is held through
    // the actual player movement substeps, not simulated by teleporting
    // between samples. Raycast against the REAL Three.js terrain triangles.
    const routes=[
      ['Common Mall',-18,-18,-Math.PI/2,620],
      ['Garden north path',-188,-70,-Math.PI/2,620],
      ['Frog Pond south path',66,42,-Math.PI/2,620],
      ['Charles St Garden gate',-48,-66,Math.PI/2,470],
      ['State House grade',170,-85,Math.PI/2,680],
      // Reverse-direction travel catches path-side and slope contact cases
      // that a single west/east route cannot exercise.
      ['Mall reverse',156,-18,Math.PI/2,500],
      ['Common north fence run',-24,-94,-Math.PI/2,580],
      ['Common south fence run',-14,94,-Math.PI/2,580],
      ['Common east spine',158,76,0,560],
      ['Common central spine',60,72,0,560],
      ['Garden bridge south approach',-132,72,0,330],
      ['Garden south lagoon loop',-180,34,0,310],
    ];
    const traversals=[];
    for(const [name,x,z,yaw,steps] of routes){
      await page.evaluate(a=>window.__scurryQA.placeOnTerrain(a.x,a.z,a.yaw),{x,z,yaw});
      await page.keyboard.down('w');
      const walk=await page.evaluate(steps=>window.__scurryQA.traceTerrainWalk(steps),steps);
      await page.keyboard.up('w');
      traversals.push({name,...walk});
      // Persist BEFORE assertions: a failing walk still leaves its exact
      // world-coordinate trace in the uploaded failure artifact.
      writeFileSync(out+'/terrain-traversal.json',JSON.stringify(traversals,null,2));
      assert.ok(walk.horizontalDistance>1, name+' player must move through world');
      assert.ok(walk.minClear>=-.03, name+' feet penetrated support '+walk.minClear);
      assert.ok(walk.minMeshClear>=-.03,name+' feet under rendered mesh '+walk.minMeshClear);
      assert.ok(walk.penetrations===0,name+' had terrain penetrations');
      assert.ok(walk.nonGround<steps*.02,name+' left terrain while walking: '+walk.nonGround);
      if(name==='Charles St Garden gate')
        assert.ok(walk.maxStepY<.05,
          'curb transition snapped vertically in one 90Hz frame: '+walk.maxStepY);
      assert.equal(walk.climbs,0,name+' unintentionally grabbed a tree');
      console.log('TERRAIN '+name+' '+JSON.stringify({metres:+walk.horizontalDistance.toFixed(1),
        minClear:+walk.minClear.toFixed(4),minMeshClear:+walk.minMeshClear.toFixed(4),
        maxStepY:+walk.maxStepY.toFixed(4),airborne:walk.nonGround,meshSamples:walk.meshSamples}));
    }
    // Elevated topology is part of the same ground-clipping complaint:
    // check real canopy/bridge/fence registries with the same solver.
    const targets=await page.evaluate(()=>window.__scurryQA.supportTargets());
    await page.evaluate(async () => {
      const [{ S }, { gardenBridgeDeck }] = await Promise.all([
        import('/js/state.js'), import('/js/world/garden-lagoon-layout.js'),
      ]);
      const fadeCatch = S.fadeCatch;
      window.supportCatch = null;
      S.fadeCatch = (lost, opts) => {
        const accepted = fadeCatch(lost, opts);
        if (accepted) window.supportCatch = { message: opts?.message ?? 'ranger',
          pos: S.player.pos.toArray(), lost, carried: S.carried,
          deckFoods: S.foods.filter(({ mesh: { position: p } }) => gardenBridgeDeck(p.x,p.z,p.y))
            .map(({ type, x, z, floorY }) => ({ type, x, z, floorY })) };
        return accepted;
      };
    });
    for(const target of targets){
      // Like the shore-to-shore support check, isolate the solver from live
      // geese. Don't leave the player on a goose's post between CDP calls.
      const walk=await page.evaluate(({name,x,y,z,yaw,steps})=>{
        const qa=window.__scurryQA;
        const before = qa.state();
        qa.place(x,y,z,yaw);
        document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
        try { return qa.traceTerrainWalk(steps); }
        catch (error) {
          const {started,paused,relocating,catchGrace,pos} = qa.state();
          throw new Error(error.message+' '+JSON.stringify({name,started,paused,relocating,catchGrace,pos,catch:window.supportCatch}));
        } finally {
          document.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}));
          qa.place(before.pos.x,before.pos.y,before.pos.z,before.yaw);
        }
      },target);
      traversals.push({name:target.name,kind:'elevated',...walk});
      writeFileSync(out+'/terrain-traversal.json',JSON.stringify(traversals,null,2));
      assert.ok(walk.horizontalDistance>.1,target.name+' was stuck');
      assert.ok(walk.minMeshClear>=-.03,target.name+' clipped below terrain mesh');
      assert.equal(walk.penetrations,0,target.name+' penetrated ground');
      assert.equal(walk.nonGround,0,target.name+' lost its registered walk surface');
      assert.equal(walk.climbs,0,target.name+' unexpectedly reentered climbing');
      assert.ok(Math.abs(walk.end.y-target.y)<.25,
        target.name+' height popped off its registered support: '+walk.end.y);
      console.log('ELEVATED '+target.name+' '+JSON.stringify({metres:+walk.horizontalDistance.toFixed(2),
        minMeshClear:+walk.minMeshClear.toFixed(3),ungrounded:walk.nonGround}));
    }
    writeFileSync(out+'/terrain-traversal.json',JSON.stringify(traversals,null,2));
    await checkCanopyJoins(page);
    await checkCanopyWalk(page, false);
    // Actual climb-controller adversarial case: with no elevated support,
    // reaching canopy height must NOT snap all the way down to the lawn.
    const missingCanopy=await page.evaluate(()=>window.__scurryQA.probeMissingCanopy());
    assert.ok(missingCanopy.climbing&&!missingCanopy.grounded,
      'missing canopy must leave squirrel attached, not falsely grounded');
    assert.ok(missingCanopy.feetY>7,
      'missing canopy must never teleport a 7m climber to 0m lawn');
    // Use the real wide trunk, which used to be wider than the grab range.
    const hollow = await page.evaluate(() => window.__scurryQA.hollowClimbTarget());
    await page.evaluate(t => window.__scurryQA.placeOnTerrain(t.x,t.z-t.contact-.45,Math.PI),hollow);
    const barkDistance = p => Math.hypot(p.x-hollow.x,p.z-hollow.z);
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(() => window.__scurryQA.state().climbing,null,{timeout:15000});
      assert.ok(Math.abs(barkDistance((await get()).pos)-hollow.contact)<.01);
      await page.waitForFunction(() => {
        const {pos,floor}=window.__scurryQA.state();
        return pos.y > floor+.35;
      },null,{timeout:15000});
    } finally { await page.keyboard.up('w'); }
    assert.match(await page.locator('#hud-climb').innerText(), /Space leap/);
    const beforeLook = await get();
    await page.mouse.move(420,275);
    await page.mouse.down();
    await page.mouse.move(640,275,{steps:5});
    await page.mouse.up();
    await page.waitForFunction(yaw => Math.abs(window.__scurryQA.state().yaw-yaw)>.4,beforeLook.yaw,{timeout:15000});
    const looked = await get();
    await page.keyboard.down('d');
    try {
      await page.waitForFunction(x => Math.abs(window.__scurryQA.state().pos.x-x)>.25,looked.pos.x,{timeout:15000});
    } finally { await page.keyboard.up('d'); }
    const orbit = await get();
    const offset = s => s.yaw - Math.atan2(s.pos.x-hollow.x,s.pos.z-hollow.z);
    assert.ok(Math.abs(Math.sin(offset(orbit)-offset(looked)))<.01,'orbit must preserve look offset');
    assert.ok(Math.abs(barkDistance(orbit.pos)-hollow.contact)<.01,'orbit must stay on the bark');
    // Looking away does not change the direction of the climb controls.
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(y => window.__scurryQA.state().pos.y > y+.5,orbit.pos.y,{timeout:15000});
    } finally { await page.keyboard.up('w'); }
    const beforeJumpFromBark = await get();
    await page.keyboard.down('Space');
    try {
      await page.waitForFunction(y => {
        const p=window.__scurryQA.state();
        return !p.climbing && !p.grounded && p.pos.y>y+.15;
      },beforeJumpFromBark.pos.y,{timeout:15000});
    } finally { await page.keyboard.up('Space'); }
    assert.ok(barkDistance((await get()).pos)>hollow.contact+.08,'leap must clear the trunk');
    await page.evaluate(t => window.__scurryQA.placeOnTerrain(t.x,t.z-t.contact-.45,Math.PI),hollow);
    await page.keyboard.down('w');
    try {
      const approach = await page.evaluate(() => window.__scurryQA.traceTerrainWalk(40));
      assert.ok(approach.climbs > 0);
      await page.keyboard.down('Space');
      try {
        const leap = await page.evaluate(() => window.__scurryQA.traceTerrainWalk(48));
        assert.equal(leap.climbs,0,'holding forward must not re-grab during the leap');
        assert.equal(leap.nonGround,leap.steps,'the takeoff trunk must not absorb the leap');
      } finally { await page.keyboard.up('Space'); }
    } finally { await page.keyboard.up('w'); }
    await page.evaluate(t => window.__scurryQA.placeOnTerrain(t.x,t.z-t.contact-.45,Math.PI),hollow);
    await page.keyboard.down('w');
    try {
      const ascent = await page.evaluate(() => window.__scurryQA.traceTerrainWalk(370));
      const top = await get();
      assert.ok(ascent.climbs>250 && !top.climbing && top.grounded);
      assert.ok(top.pos.y>=hollow.canopyY-.6,'canopy exit must end on elevated support');
      assert.ok(ascent.maxStepY<.05,'canopy exit must not pop vertically');
    } finally { await page.keyboard.up('w'); }
    await page.locator('#hud-climb').waitFor({state:'hidden',timeout:15000});
    assert.equal(await page.locator('#hud-climb').isHidden(),true);
    console.log('TREE CLIMB PASS: Hollow grab, look, orbit, jump and canopy exit');
    // Actual shared fade code, not just relocation.js pure state tests.
    const transitions = await page.evaluate(() => {
      const started = window.__scurryQA.tryRelocation();
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
      return [started,window.__scurryQA.tryRelocation()];
    });
    assert.deepEqual(transitions,[true,false], 'two catches may not start two teleports');
    assert.equal((await get()).relocating,true);
    await page.waitForFunction(() => !window.__scurryQA.state().relocating,
      null,{timeout:15000,polling:100});
    const landing = await get();
    assert.ok(landing.grounded && Math.abs(landing.pos.y-landing.floor)<.1,
      'single catch must land on visible supported terrain');
    assert.ok(landing.catchGrace>0, 'landing must grant catch immunity');
    assert.equal(await page.evaluate(() => window.__scurryQA.tryRelocation()),false,
      'landing grace must refuse immediate catch');
    const movement = await page.evaluate(async () => {
      const before = window.__scurryQA.state().pos;
      for (let i=0;i<4;i++) await new Promise(requestAnimationFrame);
      const after = window.__scurryQA.state().pos;
      return Math.hypot(after.x-before.x,after.z-before.z);
    });
    await page.keyboard.up('w');
    assert.ok(movement < .03,'a movement press during the fade must not move the squirrel after landing');
    await page.screenshot({path:out+'/'+title+'.png',animations:'disabled',timeout:60000});
    await checkParkContact(page,false);
    results.push({title,status:'PASS',routes:'walk/jump/pause + destinations + terrain + Hollow climb + relocation'});
    console.log(title+': PASS walk, jump, pause, burrow and destination return routes');
  } catch(e) {
    faults.push(title+': '+(e.stack||e));
    results.push({title,status:'FAIL'});
    try { await page.screenshot({path:out+'/'+title+'-failure.png'}); } catch {}
  } finally { await context.close(); }
}


// Live mobile scenario (not a debug screenshot): actual pointer handlers,
// real animation/physics, and E-equivalent ACT portal transitions.
async function checkTouchGameplay() {
  const context = await browser.newContext({
    viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,
  });
  const page = await context.newPage();
  const title='mobile-live-play';
  page.on('pageerror', e => faults.push(title+': JS '+(e.stack||e.message)));
  page.on('console', m => {if(m.type()==='error')faults.push(title+': console '+m.text());});
  const get=()=>page.evaluate(()=>window.__scurryQA.state());
  try {
    const response=await page.goto(base+'/?qa=1&lowq=1&touch=1',
      {waitUntil:'domcontentloaded',timeout:60000});
    assert.equal(response?.status(),200);
    await page.waitForFunction(()=>!!window.__scurryQA&&!!document.getElementById('stick-base'),
      null,{timeout:120000});
    assert.equal((await get()).started,false,'mobile title must wait for a tap');
    await page.screenshot({path:out+'/mobile-title.png'});
    await page.locator('#play-game').tap();
    await page.waitForFunction(()=>window.__scurryQA.state().started,null,{timeout:15000});
    await page.waitForFunction(() => /gold marker/.test(document.getElementById('forage-note').textContent));
    assert.equal(await page.locator('#first-forage button').evaluate(button => {
      const { left, top, width, height } = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    }), true, 'the right-side look surface must not intercept Hide');
    await page.screenshot({path:out+'/mobile-first-forage.png'});
    await page.evaluate(() => {
      const stick=document.getElementById('stick-base'),r=stick.getBoundingClientRect();
      stick.dispatchEvent(new PointerEvent('pointerdown',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:40,isPrimary:true,
        clientX:r.left+r.width/2,clientY:r.top+r.height/2-50,
      }));
    });
    try {
      await page.waitForFunction(() => {
        const act=document.getElementById('hud-act');
        return !act.hidden && act.textContent.includes('take acorn');
      },null,{timeout:45000,polling:50});
    } catch (cause) {
      throw new Error('touch acorn approach did not reach pickup range: '+JSON.stringify(await get()),{cause});
    } finally {
      await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup',{pointerId:40})));
    }
    assert.equal(await page.locator('#hud-act kbd').textContent(),'ACT');
    await page.locator('#btn-act').tap();
    await page.waitForFunction(() => document.getElementById('forage-step').textContent.includes('Bury it'));
    assert.equal(await page.locator('#hud-bury kbd').textContent(),'BURY');
    await page.locator('#btn-bury').tap();
    await page.waitForFunction(() => document.getElementById('pantry-meter').value === 1 &&
      document.getElementById('first-forage').hidden);
    const beforeChair = await get();
    const chair = await page.evaluate(()=>{
      const s=window.__scurryQA.seats().find(s=>s.kind==='chair'&&!s.stage);
      window.__scurryQA.place(s.x,s.y,s.z);
      return s;
    });
    await page.waitForFunction(()=>/perch on seat/.test(window.__scurryQA.state().prompt || ''));
    await page.locator('#btn-act').tap();
    await page.waitForFunction(id=>window.__scurryQA.state().perch===id,chair.id);
    await page.locator('#btn-act').tap();
    await page.waitForFunction(()=>window.__scurryQA.state().perch===null);
    await page.evaluate(({pos,yaw}) => window.__scurryQA.place(pos.x,pos.y,pos.z,yaw),beforeChair);
    await page.locator('#pause-game').tap();
    assert.equal((await get()).paused,true,'touch has an explicit pause control');
    await page.locator('#resume-game').tap();
    assert.equal((await get()).paused,false);
    const start=await get();
    // Keep touch #41 held while triggering touch #42 on JUMP.
    await page.evaluate(()=>{
      const base=document.getElementById('stick-base'),r=base.getBoundingClientRect();
      const x=r.left+r.width/2,y=r.top+r.height/2-38;
      base.dispatchEvent(new PointerEvent('pointerdown',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:41,isPrimary:true,clientX:x,clientY:y
      }));
    });
    await page.waitForFunction(()=>window.__scurryQA.state().touch.y < -.4,null,
      {timeout:8000});
    await page.waitForFunction(begin=>{
      const p=window.__scurryQA.state().pos;
      return Math.hypot(p.x-begin.x,p.z-begin.z)>.15;
    },start.pos,{timeout:20000,polling:150});
    const beforeJump=await get();
    await page.evaluate(()=>{
      const btn=document.getElementById('btn-jump'),r=btn.getBoundingClientRect();
      btn.dispatchEvent(new PointerEvent('pointerdown',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:42,isPrimary:false,
        clientX:r.left+r.width/2,clientY:r.top+r.height/2
      }));
    });
    await page.waitForFunction(y=>window.__scurryQA.state().pos.y>y+.04,
      beforeJump.pos.y,{timeout:12000,polling:150});
    await page.evaluate(()=>{
      window.dispatchEvent(new PointerEvent('pointerup',{
        bubbles:true,pointerType:'touch',pointerId:41
      }));
      document.getElementById('btn-jump').dispatchEvent(new PointerEvent('pointerup',{
        bubbles:true,pointerType:'touch',pointerId:42
      }));
    });
    await page.waitForFunction(()=>{
      const t=window.__scurryQA.state().touch;
      return Math.abs(t.x)<.001&&Math.abs(t.y)<.001;
    },null,{timeout:8000});
    // A second pointer looking on the right must change yaw without stick.
    const originalYaw=(await get()).yaw;
    await page.evaluate(()=>{
      const zone=document.getElementById('lookzone');
      const x=innerWidth*.78,y=innerHeight*.46;
      zone.dispatchEvent(new PointerEvent('pointerdown',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:43,
        clientX:x,clientY:y
      }));
      window.dispatchEvent(new PointerEvent('pointermove',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:43,
        clientX:x+90,clientY:y+12
      }));
      window.dispatchEvent(new PointerEvent('pointerup',{
        bubbles:true,pointerType:'touch',pointerId:43
      }));
    });
    assert.ok(Math.abs((await get()).yaw-originalYaw)>.2,
      'mobile look-zone drag must rotate camera');
    await page.evaluate(() => {
      const qa = window.__scurryQA, t = qa.hollowClimbTarget();
      qa.placeOnTerrain(t.x,t.z-t.contact-.45,Math.PI);
      const stick = document.getElementById('stick-base'), r = stick.getBoundingClientRect();
      stick.dispatchEvent(new PointerEvent('pointerdown',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:44,
        clientX:r.left+r.width/2,clientY:r.top+r.height/2-50
      }));
    });
    try {
      await page.waitForFunction(() => {
        const p=window.__scurryQA.state();
        return p.climbing && p.pos.y>p.floor+.35;
      },null,{timeout:15000});
    } finally {
      await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup',{
        bubbles:true,pointerType:'touch',pointerId:44
      })));
    }
    assert.match(await page.locator('#hud-climb').innerText(), /JUMP to leap/);
    await page.evaluate(() => {
      const jump = document.getElementById('btn-jump');
      jump.dispatchEvent(new PointerEvent('pointerdown',{
        bubbles:true,cancelable:true,pointerType:'touch',pointerId:45
      }));
    });
    try {
      await page.waitForFunction(() => {
        const p=window.__scurryQA.state();
        return !p.climbing && !p.grounded && p.velY>0;
      },null,{timeout:15000});
    } finally {
      await page.evaluate(() => document.getElementById('btn-jump').dispatchEvent(
        new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',pointerId:45})
      ));
    }
    await checkCanopyWalk(page, true);
    await page.locator('#btn-sprint').tap();
    assert.equal((await get()).touch.sprint,true,'sprint toggles on');
    await page.locator('#btn-sprint').tap();
    assert.equal((await get()).touch.sprint,false,'sprint toggles off');
    await page.locator('#btn-sprint').tap();
    assert.equal(await page.evaluate(() => window.__scurryQA.tryRelocation()),true);
    assert.equal((await get()).touch.sprint,false,'a catch resets the sprint toggle');
    await page.waitForFunction(() => !window.__scurryQA.state().relocating);
    assert.equal(await page.locator('#btn-sprint').evaluate(el => el.classList.contains('on')),false);
    // Positioning is QA-only; entering burrow must still use ACT's
    // pointerdown callback as the real phone UI would.
    const prompt=await page.evaluate(()=>{
      const it=window.__scurryQA.interactions().find(item=>
        item.label.includes('dive into the burrow'));
      if(!it)throw Error('no surface burrow entrance registered');
      window.__scurryQA.place(it.x,it.y,it.z);
      return window.__scurryQA.state().prompt;
    });
    assert.match(prompt,/burrow/i);
    await page.locator('#btn-act').tap();
    await page.waitForFunction(()=>window.__scurryQA.state().inBurrow,
      null,{timeout:10000});
    assert.equal((await get()).inBurrow,true);
    await page.waitForFunction(()=>{
      try{ return JSON.parse(localStorage.getItem('scurry-field-notes-v1'))?.ids?.includes('burrows'); }
      catch{return false;}
    },null,{timeout:15000});
    await page.screenshot({path:out+'/'+title+'.png'});
    // Reload is essential: a passed in-memory Set alone does not prove
    // persistence. The same browser context must restore discovered ids.
    await page.reload({waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>!!window.__scurryQA,null,{timeout:120000});
    await page.locator('#play-game').tap();
    await page.waitForFunction(() => document.getElementById('pantry-meter').value === 1);
    assert.equal(await page.locator('#first-forage').isHidden(),true,'completed guide stays dismissed after reload');
    await page.locator('#pantry-forage').tap();
    await page.getByRole('button',{name:'Track Acorn patch'}).tap();
    assert.match(await page.locator('#map-route').innerText(),/acorn patch/i);
    await page.locator('#map-route').tap();
    await page.locator('#map-toggle').tap();
    await page.locator('#map-guide-toggle').tap();
    const saved=page.locator('#map-guide [data-note-id="burrows"]');
    assert.equal(await saved.getAttribute('data-found'),'true',
      'Field Notes burrow discovery must survive a full reload');
    await page.screenshot({path:out+'/'+title+'-saved-notes.png'});
    await page.locator('#map-close').tap();
    await page.evaluate(() => window.__scurryQA.place(140,0,42));
    await page.waitForFunction(() => {
      try { return JSON.parse(localStorage.getItem('scurry-field-notes-v1'))?.ids?.includes('bandstand'); }
      catch { return false; }
    },null,{timeout:15000});
    await page.locator('#map-toggle').tap();
    await page.waitForFunction(() => document.querySelector(
      '#map-legend [data-note-id="bandstand"]')?.dataset.found==='true',
      null,{timeout:10000});
    assert.match(await page.locator('#map-legend [data-note-id="bandstand"]')
      .getAttribute('aria-label'),/visited/i);
    await page.screenshot({path:out+'/'+title+'-visited-atlas.png'});
    await page.locator('#map-close').tap();
    await checkParkContact(page,true);
    results.push({title,status:'PASS',
      routes:'live joystick + simultaneous jump + look + sprint + ACT burrow + persisted notes'});
    console.log(title+': PASS joystick, dual-touch jump, look, sprint, ACT portal');
  } catch(e) {
    faults.push(title+': '+(e.stack||e));
    results.push({title,status:'FAIL'});
    try{await page.screenshot({path:out+'/'+title+'-failure.png'});}catch{}
  } finally {await context.close();}
}

async function checkPantryEnding() {
  const title = 'pantry-ending';
  const context = await browser.newContext({ viewport: { width: 960, height: 640 } });
  const page = await context.newPage();
  page.on('pageerror', e => faults.push(title + ': JS ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error') faults.push(title + ': console ' + m.text()); });
  try {
    // Seed before the first load rather than canceling in-flight model requests.
    await context.addInitScript(() => {
      const key = 'scurry-save-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ v:1, stash:56 }));
    });
    await page.goto(base + '/?qa=1&lowq=1', { waitUntil:'domcontentloaded', timeout:60000 });
    await page.locator('#play-game').click({ timeout:120000 });
    await page.waitForFunction(() => document.getElementById('pantry-meter').value === 56);
    const openForage = async () => {
      await page.keyboard.press('g');
      await page.waitForFunction(() => !document.pointerLockElement);
      await page.locator('#map-forage-toggle').click();
    };
    const picnic = page.getByRole('button',{name:'Track Picnic lawn'});
    const cart = page.getByRole('button',{name:'Track Pretzel cart'});
    await page.evaluate(() => window.__scurryQA.setTime(3));
    await openForage();
    assert.equal(await page.locator('#forage-destinations button').count(),3);
    assert.equal(await picnic.isDisabled(),true);
    assert.match(await picnic.innerText(),/Closed · opens 10 AM/);
    assert.equal(await cart.isDisabled(),true);
    assert.match(await cart.innerText(),/Closed · opens 9 AM/);
    assert.match(await page.getByRole('button',{name:'Track Acorn patch'}).innerText(),/acorns ready/);
    await page.locator('#map-close').click();
    await page.evaluate(() => {
      window.__scurryQA.setTime(12);
      window.__scurryQA.placeOnTerrain(127.6,57.05,0);
    });
    await openForage();
    assert.equal(await picnic.isEnabled(),true);
    assert.match(await cart.innerText(),/Vendor ready/);
    await cart.click();
    assert.doesNotMatch((await page.evaluate(() => window.__scurryQA.state().prompt)) || '',
      /beg \(vendor\)/,'the cart must block interaction from the opposite side');
    await page.evaluate(() => window.__scurryQA.placeOnTerrain(127.6,54.05,Math.PI));
    await page.waitForFunction(() => /beg \(vendor\)/.test(window.__scurryQA.state().prompt || ''));
    await page.waitForFunction(() => /Pretzel cart.*ARRIVED/.test(document.getElementById('map-route').textContent));
    await openForage();
    await page.getByRole('button',{name:'Track Acorn patch'}).click();
    assert.match(await page.locator('#map-route').innerText(),/Acorn patch/);
    assert.equal(await page.evaluate(() => window.__scurryQA.state().paused),false,
      'the atlas releasing mouse lock must not pause gameplay');
    for (const [i, [x,z]] of [[30,35], [32,38], [29,40]].entries()) {
      await page.evaluate(([x,z]) => window.__scurryQA.placeOnTerrain(x,z,-2.2), [x,z]);
      await page.waitForFunction(() => /take acorn/i.test(window.__scurryQA.state().prompt || ''));
      await page.keyboard.press('e');
      await page.waitForFunction(n => document.getElementById('hud-carried').textContent ===
        'Cheeks ' + n + '/3 · +' + n, i + 1);
    }
    await page.waitForFunction(() => /bury 3 nuts/i.test(window.__scurryQA.state().bury || ''));
    assert.equal(await page.locator('#pantry-count').innerText(),'56 / 60','collecting alone does not bank food');
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.getElementById('pantry-meter').value === 59);
    assert.equal(await page.locator('#hud-carried').innerText(),'Paws empty');
    await page.evaluate(() => window.__scurryQA.placeOnTerrain(21.5,56.5,0));
    await openForage();
    await picnic.click();
    await page.waitForFunction(() => /Picnic lawn.*ARRIVED/.test(document.getElementById('map-route').textContent));
    await page.waitForFunction(() => /snatch it/i.test(window.__scurryQA.state().prompt || ''));
    await page.keyboard.press('e');
    await page.waitForFunction(() => /Pretzel/.test(document.getElementById('hud-carried').textContent));
    assert.equal((await page.evaluate(() => window.__scurryQA.state())).bury,null,
      'the picnic cloth must not offer burial');
    await page.evaluate(() => window.__scurryQA.placeOnTerrain(22.4,55.7,0));
    await page.waitForFunction(() => /swap for sandwich/i.test(window.__scurryQA.state().prompt || ''));
    await page.keyboard.press('e');
    await page.waitForFunction(() => /Sandwich/.test(document.getElementById('hud-carried').textContent));
    assert.equal((await page.evaluate(() => window.__scurryQA.state())).bury,null);
    await page.evaluate(() => window.__scurryQA.placeOnTerrain(22.4,54.5,0));
    await page.waitForFunction(() => window.__scurryQA.state().bury?.includes('sandwich'));
    await page.waitForFunction(() => /Picnic lawn.*[2-9]\d+m/.test(document.getElementById('map-route').textContent));
    assert.match(await page.locator('#hud-carried').innerText(), /Sandwich scrap · \+2/);
    await page.keyboard.press('f');
    const finish = page.getByRole('dialog', { name: 'Ready for winter.' });
    await finish.waitFor();
    assert.equal(await page.evaluate(() => window.__scurryQA.state().paused),true);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('scurry-save-v1')).stash),61);
    await page.screenshot({ path: out + '/' + title + '.png' });
    await page.getByRole('button', { name: 'Keep exploring' }).click();
    await page.locator('#pantry-award').waitFor();
    // The ending is the first snow, and the pause drawer can turn it off.
    await page.waitForFunction(async () => (await import('/js/state.js')).S.snowLevel > .01);
    await page.keyboard.press('p');
    await page.locator('#settings summary').click();
    await page.locator('[data-setting="snow"]').uncheck();
    await page.locator('#resume-game').click();
    await page.waitForFunction(async () => (await import('/js/state.js')).S.snowLevel === 0);
    await page.keyboard.press('p');
    await page.locator('[data-setting="snow"]').check();
    await page.locator('#resume-game').click();
    await page.keyboard.press('g');
    await page.locator('#map-deeds-toggle').click();
    assert.equal(await page.locator('#map-deeds li').count(), 12);
    await page.locator('#map-close').click();
    assert.equal(await page.evaluate(() => window.__scurryQA.state().paused),false);
    assert.equal(await finish.isHidden(),true);
    await page.reload({ waitUntil:'domcontentloaded', timeout:60000 });
    await page.locator('#play-game').click({ timeout:120000 });
    await page.locator('#pantry-award').waitFor();
    assert.equal(await finish.isHidden(),true,'the finish should not reopen on reload');
    await page.waitForFunction(async () => (await import('/js/state.js')).S.snowLevel === 1);
    assert.equal(await page.locator('#pantry-count').innerText(),'61 / 60');
    await page.evaluate(() => {
      const [x,,z] = window.__scurryQA.state().rangerPosition;
      window.__scurryQA.placeOnTerrain(x,z,0);
    });
    await page.waitForFunction(() => document.getElementById('hud-toast').classList.contains('catch-recovery'));
    assert.match(await page.locator('#hud-toast').innerText(),/Netted · Bandstand roof\s+The ranger took 15 pantry snacks\. Climb a tree/);
    assert.ok(await page.evaluate(async () => {
      const { S }=await import('/js/state.js');
      return S.player.grounded && S.player.pos.distanceTo(S.respawnPoint)<.001;
    }),'net catch settles on the dome mesh');
    assert.equal(await page.locator('#pantry-count').innerText(),'46 / 60');
    assert.equal(await page.locator('#pantry-award').isVisible(),true);
    results.push({title,status:'PASS'});
    console.log(title+': PASS forage routes, winter finish, saved badge and ranger recovery');
  } catch (e) {
    faults.push(title+': '+(e.stack||e));
    results.push({title,status:'FAIL'});
    try { await page.screenshot({ path: out + '/' + title + '-failure.png' }); } catch {}
  } finally { await context.close(); }
}

async function checkBootRecovery() {
  const title='boot-error-recovery';
  const context=await browser.newContext();
  const page=await context.newPage();
  try {
    await page.route('**/js/main.js', route => route.abort());
    await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:60000});
    await page.locator('#retry-game').waitFor({state:'visible'});
    assert.match(await page.locator('#boot-status').textContent(), /Couldn’t start the park/);
    assert.equal(await page.locator('#play-game').isHidden(),true);
    results.push({title,status:'PASS'});
    console.log(title+': PASS actionable module-load failure');
  } catch(e) {
    faults.push(title+': '+(e.stack||e));
    results.push({title,status:'FAIL'});
  } finally { await context.close(); }
}

try {
  // Each CI worker is independent: one performs actual gameplay, the other
  // renders visual references. The default all still runs both in one call.
  if (suite==='all'||suite==='gameplay') {
    await checkGameplay();
    await checkTouchGameplay();
    await checkPantryEnding();
    await checkBootRecovery();
  }
  if (suite==='all'||suite==='visuals') {
    // Every scene is its own page and its own checks, so two browsers
    // share them; one after another they brushed CI's fifteen-minute limit.
    const scenes = [
      ['spawn'],
      ['garden'],
      ['lamps', false, 0.25, 0],
      ['bench',false,1.7],
      ['seat-chairs',false,1.7],
      ['tdgarden'],
      ['tdgardenbowl'],
      ['fenway'],
      ['fenwaycitgo'],
      ['cityhallfacade'],
      ['esplanadeshell'],
      ['fenwayhood'],
      ['gardenisland'],
      ['swanunderpass'],
      ['bridge'],
      ['swanclose'],
      ['geese'],
      ['charles'],
      ['charles',false,1.7],
      ['spawn',true],
    ];
    const second = await launch();
    try {
      await Promise.all([browser, second].map(async own => {
        while (scenes.length) await checkScene(own, ...scenes.shift());
      }));
    } finally { await second.close(); }
  }
} finally {
  await browser.close();
}
writeFileSync(out + '/report.json', JSON.stringify({ suite,results,faults }, null, 2));
if (faults.length) {
  console.error('SCURRY '+suite+' browser smoke FAILED:\n' + faults.join('\n\n'));
  process.exitCode = 1;
} else console.log('SCURRY '+suite+' browser smoke passed.');

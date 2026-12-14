import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const [baseline, candidate] = process.argv.slice(2);
assert.ok(baseline && candidate, 'usage: node harness/park-frame-pacing.mjs <baseline URL> <candidate URL>');
const rounds = Number(process.env.SCURRY_PERF_ROUNDS || 8);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const samples = { baseline: [], candidate: [] };

async function measure(base) {
  const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const held = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/assets\/models\/(?:Man|Bench|PostLantern|Dog|ShibaInu)\.glb$|\/assets\/models\/Tree[1-5]\.gltf$/, async route => {
    held.push(route.request().url());
    await gate;
    await route.continue();
  });
  try {
    await page.goto(base + '/?qa=1&lowq=1&nolock=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__scurryQA, null, { timeout: 90000 });
    await page.locator('#title').click();
    await page.evaluate(() => {
      const frames = [], tasks = [];
      const observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) tasks.push(entry); });
      observer.observe({ type: 'longtask' });
      function tick(time) { frames.push(time); requestAnimationFrame(tick); }
      requestAnimationFrame(tick);
      window.perfProbe = {
        start: () => ({ frame: frames.length, time: performance.now() }),
        frames: count => new Promise(resolve => {
          function next() { if (--count === 0) resolve(); else requestAnimationFrame(next); }
          requestAnimationFrame(next);
        }),
        read: ({ frame, time }) => {
          const gaps = frames.slice(frame+1).map((end,i) => end - frames[frame+i]);
          const durations = tasks.filter(entry => entry.startTime >= time).map(entry => entry.duration);
          return { frames: gaps.length, maxFrameMs: Math.max(0,...gaps),
            framesAt50Ms: gaps.filter(gap => gap >= 50).length, longTasks: durations.length,
            maxTaskMs: Math.max(0,...durations) };
        },
      };
    });
    await page.evaluate(() => window.perfProbe.frames(5));
    assert.ok(held.length >= 8, 'park requests must still be waiting');
    const start = await page.evaluate(() => window.perfProbe.start());
    release();
    const result = await page.evaluate(async start => {
      const { whenModelsSettled } = await import('/js/systems/models.js');
      const p = window.perfProbe, qa = window.__scurryQA;
      await whenModelsSettled();
      await p.frames(8);
      const coldLoad = p.read(start);
      qa.setTime(3);
      await p.frames(8);
      if (qa.population().picnics) throw new Error('overnight crowd did not clear');
      const eventStart = p.start();
      qa.setTime(13);
      await p.frames(15);
      if (qa.population().picnics !== 6) throw new Error('midday crowd did not appear');
      return { coldLoad, middayCrowd: p.read(eventStart) };
    }, start);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    release();
    await page.close();
  }
}

try {
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 ? ['candidate','baseline'] : ['baseline','candidate'];
    for (const build of order) {
      const sample = await measure(build === 'baseline' ? baseline : candidate);
      samples[build].push(sample);
      console.log(build,round+1,JSON.stringify(sample));
    }
  }
  const median = values => {
    const sorted = values.sort((a,b) => a-b);
    return (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
  };
  for (const [build,rows] of Object.entries(samples)) {
    const summarize = phase => Object.fromEntries(['maxFrameMs','framesAt50Ms','longTasks','maxTaskMs']
      .map(metric => [metric,median(rows.map(row => row[phase][metric]))]));
    console.log('MEDIANS',build,JSON.stringify({ coldLoad: summarize('coldLoad'), middayCrowd: summarize('middayCrowd') }));
  }
} finally {
  await browser.close();
}

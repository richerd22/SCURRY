import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const [baseline, candidate] = process.argv.slice(2);
assert.ok(baseline && candidate, 'usage: node harness/park-frame-pacing.mjs <baseline URL> <candidate URL>');
const rounds = Number(process.env.SCURRY_PERF_ROUNDS || 8);
const coldMs = 20000;
const steadyMs = 5000;
const settleLimitMs = 40000;
const profileRun = process.env.SCURRY_PERF_PROFILE === '1';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const samples = { baseline: [], candidate: [] };

async function measure(base) {
  const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
  const errors = [];
  const cdp = profileRun ? await page.context().newCDPSession(page) : null;
  page.on('pageerror', error => errors.push(error.message));
  const held = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/assets\/models\/[^/]+\.(?:glb|gltf)$/, async route => {
    held.push(route.request().url());
    await gate;
    await route.continue();
  });
  try {
    await page.goto(base + '/?qa=1&lowq=1&nolock=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__scurryQA, null, { timeout: 90000 });
    // v0.8 replaced the click-anywhere title with a Play button.
    await page.locator(await page.locator('#play-game').count() ? '#play-game' : '#title').click();
    await page.evaluate(() => {
      const frames = [], tasks = [];
      const observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) tasks.push(entry); });
      observer.observe({ type: 'longtask' });
      function tick(time) { frames.push(time); requestAnimationFrame(tick); }
      requestAnimationFrame(tick);
      window.perfProbe = {
        start: () => performance.now(),
        frames: count => new Promise(resolve => {
          function next() { if (--count === 0) resolve(); else requestAnimationFrame(next); }
          requestAnimationFrame(next);
        }),
        until: end => new Promise(resolve => {
          function next(time) { if (time >= end) resolve(); else requestAnimationFrame(next); }
          requestAnimationFrame(next);
        }),
        read: (start, end) => {
          const gaps = frames.slice(1).flatMap((time,i) =>
            time > start && frames[i] < end ? [time - frames[i]] : []);
          tasks.push(...observer.takeRecords());
          const overlapping = tasks.filter(entry =>
            entry.startTime < end && entry.startTime + entry.duration > start);
          const worstTask = overlapping.reduce((best, task) =>
            !best || task.duration > best.duration ? task : best, null);
          const longFrames = gaps.filter(gap => gap >= 50).length;
          return { frames: gaps.length, maxFrameMs: Math.max(0,...gaps),
            framesAt50Ms: longFrames, longFramesPerSecond: longFrames * 1000 / (end - start),
            longTasks: overlapping.length, maxTaskMs: worstTask?.duration ?? 0,
            worstTaskStart: worstTask?.startTime ?? null };
        },
      };
    });
    await page.evaluate(() => window.perfProbe.frames(5));
    assert.ok(held.length >= 8, 'park requests must still be waiting');
    if (cdp) {
      await cdp.send('Performance.enable');
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 2000 });
      await cdp.send('Profiler.start');
    }
    const start = await page.evaluate(() => window.perfProbe.start());
    release();
    const result = await page.evaluate(async ({ start, coldMs, steadyMs, settleLimitMs }) => {
      const { whenModelsSettled } = await import('/js/systems/models.js');
      const p = window.perfProbe, qa = window.__scurryQA;
      let settledAt;
      const ready = whenModelsSettled().then(() => { settledAt = p.start(); });
      await p.until(start + coldMs);
      const coldLoad = p.read(start, start + coldMs);
      const settledInWindow = settledAt !== undefined && settledAt <= start + coldMs;
      if (settledAt === undefined) await Promise.race([ready, p.until(start + settleLimitMs)]);
      if (settledAt === undefined || settledAt > start + settleLimitMs) {
        return { coldLoad, settledInWindow, settleMs: null, steady: null, middayCrowd: null };
      }
      await p.frames(2);
      const steadyStart = p.start();
      await p.until(steadyStart + steadyMs);
      const steady = p.read(steadyStart, steadyStart + steadyMs);
      qa.setTime(3);
      await p.frames(8);
      if (qa.population().picnics) throw new Error('overnight crowd did not clear');
      const eventStart = p.start();
      qa.setTime(13);
      await p.until(eventStart + steadyMs);
      if (qa.population().picnics !== 6) throw new Error('midday crowd did not appear');
      return { coldLoad, settledInWindow, settleMs: settledAt - start,
        steady, middayCrowd: p.read(eventStart, eventStart + steadyMs) };
    }, { start, coldMs, steadyMs, settleLimitMs });
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop');
      const { metrics } = await cdp.send('Performance.getMetrics');
      const navigationStart = metrics.find(metric => metric.name === 'NavigationStart')?.value;
      const taskStart = navigationStart * 1000 + result.coldLoad.worstTaskStart;
      const taskEnd = taskStart + result.coldLoad.maxTaskMs;
      const nodes = new Map(profile.nodes.map(node => [node.id, node.callFrame]));
      const totals = new Map();
      let time = profile.startTime / 1000;
      for (const [i,id] of profile.samples.entries()) {
        const next = time + profile.timeDeltas[i] / 1000;
        const inside = Math.max(0, Math.min(next, taskEnd) - Math.max(time, taskStart));
        time = next;
        if (!(inside > 0)) continue;
        const { functionName, url } = nodes.get(id);
        const name = functionName + ' ' + url.split('/').at(-1);
        totals.set(name, (totals.get(name) ?? 0) + inside);
      }
      console.log('WORST COLD TASK PROFILE sampled milliseconds', JSON.stringify([...totals]
        .sort((a,b) => b[1]-a[1]).slice(0,20)));
    }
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
    if (!values.length) return null;
    const sorted = values.sort((a,b) => a-b);
    return (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
  };
  for (const [build,rows] of Object.entries(samples)) {
    const summarize = phase => {
      const measured = rows.flatMap(row => row[phase] ? [row[phase]] : []);
      return { samples: measured.length, ...Object.fromEntries(
        ['maxFrameMs','framesAt50Ms','longFramesPerSecond','longTasks','maxTaskMs']
          .map(metric => [metric,median(measured.map(row => row[metric]))])) };
    };
    console.log('MEDIANS',build,JSON.stringify({ coldLoad: summarize('coldLoad'),
      settledInWindow: rows.filter(row => row.settledInWindow).length,
      notSettledByLimit: rows.filter(row => row.settleMs === null).length,
      settleLimitMs, settleMs: median(rows.flatMap(row => row.settleMs ?? [])),
      steady: summarize('steady'), middayCrowd: summarize('middayCrowd') }));
  }
} finally {
  await browser.close();
}

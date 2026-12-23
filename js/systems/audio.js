// SCURRY - tiny procedural WebAudio. Everything synthesized, nothing loaded.
// All calls are fire-and-forget and wrapped so audio can never break the game.

let ctx = null;
let master = null;
let muted = false;
let gameAudioPaused = false;
let volume = 1;
let sampleZones = null;
let landscape = null;
let room = null;

function changeContextState(action) {
  if (!ctx || typeof ctx[action] !== 'function') return;
  try {
    const operation = ctx[action]();
    if (operation && operation.catch) operation.catch(() => {});
  } catch (_) { /* browser audio policy cannot break movement */ }
}
function resumeAudio() {
  if (ctx?.state === 'suspended' || ctx?.state === 'interrupted') changeContextState('resume');
}
export function isGameAudioPaused() { return gameAudioPaused; }
export function setGameAudioPaused(paused) {
  gameAudioPaused = !!paused;
  if (gameAudioPaused) stopAmbience();
  if (!ctx) return;
  if (gameAudioPaused && ctx.state === 'running') changeContextState('suspend');
  if (!gameAudioPaused) resumeAudio();
  if (!gameAudioPaused && !muted) startAmbience();
}

export function initAudio(readZones) {
  if (readZones) sampleZones = readZones;
  if (ctx) {
    if (!gameAudioPaused) resumeAudio();
    if (!gameAudioPaused && !muted) startAmbience();
    return;
  }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5 * volume;
    master.connect(ctx.destination);
    if (gameAudioPaused) changeContextState('suspend');
    else {
      resumeAudio();
      if (!muted) startAmbience();
    }
  } catch (e) { ctx = null; }
}

export function setMuted(m) {
  muted = !!m;
  if (master) master.gain.value = muted ? 0 : 0.5 * volume;
  if (muted) stopAmbience();
  else if (ctx && !gameAudioPaused) startAmbience();
}
export function isMuted() { return muted; }
export function setVolume(v) {
  volume = v;
  if (master && !muted) master.gain.value = 0.5 * volume;
}
// For the music layer: null whenever nothing should be scheduled.
export const audioOutput = () => ctx && !muted && !gameAudioPaused ? { ctx, master } : null;

function env(gainNode, t0, a, peak, d) {
  const g = gainNode.gain;
  g.setValueAtTime(0.0001, t0);
  g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + a);
  g.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function tone(freqA, freqB, dur, type, peak, when = 0, output = room?.filter || master) {
  if (!ctx || muted || gameAudioPaused) return;
  try {
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freqA, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(freqB, 1), t0 + dur);
    env(g, t0, 0.012, peak || 0.2, dur);
    o.connect(g); g.connect(output);
    o.start(t0); o.stop(t0 + dur + 0.1);
  } catch (e) {}
}

function noiseBurst(dur, filterFreq, peak, when = 0, type = 'bandpass') {
  if (!ctx || muted || gameAudioPaused) return;
  try {
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq; f.Q.value = 0.9;
    const g = ctx.createGain();
    env(g, t0, 0.01, peak || 0.15, dur);
    src.connect(f); f.connect(g); g.connect(room?.filter || master);
    src.start(t0);
  } catch (e) {}
}

// --- game sounds ---
export const sfx = {
  squeak() { tone(1400, 2100, 0.09, 'sine', 0.22); tone(1800, 2400, 0.07, 'sine', 0.12, 0.05); },
  chomp() { noiseBurst(0.06, 900, 0.25); noiseBurst(0.05, 700, 0.2, 0.09); },
  dig() { for (let i = 0; i < 4; i++) noiseBurst(0.07, 500 + Math.random() * 300, 0.16, i * 0.09); },
  boop() { tone(500, 180, 0.12, 'square', 0.16); },
  yelp() { tone(900, 1500, 0.1, 'sawtooth', 0.14); tone(1200, 800, 0.12, 'sawtooth', 0.12, 0.09); },
  bark() { noiseBurst(0.09, 800, 0.3); tone(300, 160, 0.09, 'square', 0.18); noiseBurst(0.09, 750, 0.28, 0.16); tone(280, 150, 0.09, 'square', 0.16, 0.16); },
  toss() { tone(600, 900, 0.15, 'sine', 0.06); },
  splash() { noiseBurst(0.25, 1200, 0.12, 0, 'lowpass'); },
  land(wet, speed) {
    const force = Math.max(0.45, Math.min(1, speed / 13));
    if (wet) {
      noiseBurst(0.19, 1700, 0.16 * force);
      noiseBurst(0.25, 890, 0.15 * force, 0.045, 'lowpass');
    } else {
      tone(105, 48, 0.105, 'triangle', 0.15 * force);
      noiseBurst(0.09, 710, 0.18 * force, 0, 'lowpass');
    }
  },
  caught() { tone(800, 200, 0.5, 'triangle', 0.25); },
  screech() {
    // Hawk Dua: harsh descending FM cry - a carrier screamed down from
    // ~2.6kHz with a rasping modulator, plus a noise layer for the rasp.
    if (!ctx || muted || gameAudioPaused) return;
    try {
      const t0 = ctx.currentTime;
      const dur = 0.7;
      const carrier = ctx.createOscillator(); carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(2600, t0);
      carrier.frequency.exponentialRampToValueAtTime(620, t0 + dur);
      const mod = ctx.createOscillator(); mod.type = 'square';
      mod.frequency.setValueAtTime(880, t0);
      mod.frequency.exponentialRampToValueAtTime(280, t0 + dur);
      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(750, t0);
      modGain.gain.exponentialRampToValueAtTime(90, t0 + dur);
      mod.connect(modGain); modGain.connect(carrier.frequency);
      const g = ctx.createGain();
      env(g, t0, 0.015, 0.2, dur);
      carrier.connect(g); g.connect(room?.filter || master);
      carrier.start(t0); carrier.stop(t0 + dur + 0.1);
      mod.start(t0); mod.stop(t0 + dur + 0.1);
    } catch (e) {}
    noiseBurst(0.5, 2100, 0.13);
    tone(3100, 750, 0.55, 'sawtooth', 0.07, 0.02);
  },
  gossip() { tone(1100, 1300, 0.06, 'sine', 0.08); tone(1300, 1500, 0.06, 'sine', 0.08, 0.08); },
  fanfare() { [0, .11, .22, .37].forEach((when, i) => tone([660, 830, 990, 1320][i], [660, 830, 990, 1320][i], .3, 'sine', .12, when)); },
  clink() { tone(3400, 2900, 0.05, 'square', 0.07); tone(4300, 3800, 0.07, 'square', 0.05, 0.045); },
  honk() { tone(340, 260, 0.16, 'sawtooth', 0.2); tone(330, 250, 0.14, 'sawtooth', 0.14, 0.05); },
  caw() { tone(1150, 700, 0.13, 'sawtooth', 0.13); noiseBurst(0.1, 1800, 0.08); tone(1050, 650, 0.11, 'sawtooth', 0.1, 0.16); },
};

// --- ambience: a quiet spatial bed with sparse calls keyed to the park clock ---
export function ambienceProfile(hour) {
  const h = ((Number.isFinite(hour) ? hour : 17.6) % 24 + 24) % 24;
  if (h >= 5.25 && h < 7.25) return 'dawn';
  if (h >= 7.25 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19.5) return 'golden';
  if (h >= 19.5 && h < 22.5) return 'evening';
  return 'night';
}

export function ambienceDelay(profile, random = Math.random) {
  const draw = random();
  const r = Math.max(0, Math.min(1, Number.isFinite(draw) ? draw : 0.5));
  // In milliseconds. Dawn gets a little more activity; deep night breathes.
  const range = profile === 'dawn' ? [2300, 3300] :
    profile === 'day' ? [3800, 5200] :
      profile === 'golden' ? [4800, 6200] :
        profile === 'evening' ? [3900, 5300] : [5200, 7000];
  return range[0] + (range[1] - range[0]) * r;
}

function playAmbience(profile, out) {
  const chirp = (a, b, dur, type, peak, when) => tone(a, b, dur, type, peak, when, out);
  if (profile === 'dawn') {
    // A few high, tentative calls before the busy park wakes up.
    const base = 2500 + Math.random() * 850;
    for (let i = 0; i < 3; i++) chirp(base * (1 + i * 0.07), base * (0.92 + i * 0.08), 0.09, 'sine', 0.033, i * 0.18);
  } else if (profile === 'day') {
    // Daytime song is present but deliberately not constant.
    const base = 2200 + Math.random() * 1400;
    const n = 2 + (Math.random() * 3 | 0);
    for (let i = 0; i < n; i++) chirp(base, base * (0.8 + Math.random() * 0.5), 0.07, 'sine', 0.035, i * 0.11);
  } else if (profile === 'golden') {
    // Fewer, lower calls as the daytime flock settles down.
    const base = 1700 + Math.random() * 900;
    for (let i = 0; i < 2; i++) chirp(base * (1 + i * 0.1), base * (0.76 + i * 0.05), 0.11, 'triangle', 0.024, i * 0.2);
  } else if (profile === 'evening') {
    // The first crickets arrive under the last small bird calls.
    chirp(3550, 3550, 0.035, 'sine', 0.012);
    chirp(3720, 3720, 0.035, 'sine', 0.012, 0.09);
    if (Math.random() < 0.45) chirp(1850, 1510, 0.1, 'triangle', 0.018, 0.22);
  } else {
    // Night is intentionally the quietest profile: a sparse insect trio,
    // not an exhausting wall of crickets.
    const base = 3950 + Math.random() * 500;
    for (let i = 0; i < 3; i++) chirp(base * (1 + i * 0.025), base, 0.03, 'sine', 0.014, i * 0.075);
  }
}

let bedBuffer = null;
function buildLandscape() {
  if (!bedBuffer) {
    bedBuffer = ctx.createBuffer(1, 36000, 12000);
    const data = bedBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) *
      Math.min(1, i / 120, (data.length - 1 - i) / 120);
  }
  const source = ctx.createBufferSource();
  source.buffer = bedBuffer;
  source.loop = true;
  const bus = ctx.createGain();
  const wildlife = ctx.createStereoPanner?.() || ctx.createGain();
  wildlife.connect(bus);
  const bed = (type, hz, spatial) => {
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = hz; filter.Q.value = 0.55;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = spatial ? ctx.createStereoPanner?.() : null;
    source.connect(filter); filter.connect(gain);
    if (panner) { gain.connect(panner); panner.connect(bus); }
    else gain.connect(bus);
    return {filter, gain, panner};
  };
  const wind = bed('bandpass', 460, false);
  const water = bed('bandpass', 1260, true);
  const street = bed('lowpass', 210, true);
  const train = bed('lowpass', 100, true);
  const tunnel = bed('bandpass', 145, false);
  bus.connect(master);
  source.start();
  return {source, bus, wildlife, wind, water, street, train, tunnel,
    nextCall: ctx.currentTime, trainStart: -16, nextTrain: ctx.currentTime + 2};
}

function updateRoom(k, lowQ, t) {
  if (!room && k > 0) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 16000;
    const delay = ctx.createDelay(0.25);
    delay.delayTime.value = 0.094;
    const echo = ctx.createGain();
    echo.gain.value = 0;
    filter.connect(master);
    filter.connect(delay); delay.connect(echo); echo.connect(master);
    room = {filter, echo};
  }
  if (!room) return;
  room.filter.frequency.setTargetAtTime(16000 * 0.12 ** k, t, 0.11);
  room.echo.gain.setTargetAtTime((lowQ ? 0.12 : 0.21) * k, t, 0.11);
}

function mixLandscape(zones) {
  if (!landscape) landscape = buildLandscape();
  const mix = landscape;
  const t = ctx.currentTime;
  const profile = ambienceProfile(zones.hour);
  const daylight = profile === 'night' ? 0.52 : profile === 'evening' ? 0.72 : 1;
  const set = (layer, gain, pan = 0) => {
    layer.gain.gain.setTargetAtTime(gain, t, 0.21);
    layer.panner?.pan.setTargetAtTime(pan * 0.72, t, 0.16);
  };
  const gust = 0.64 + 0.36 * Math.sin(t * 0.41) * Math.sin(t * 0.19 + 1);
  const ripple = 0.63 + 0.37 * Math.sin(t * 2.1) * Math.sin(t * 0.71 + 0.6);
  set(mix.wind, zones.wind * gust * daylight * 0.30);
  set(mix.water, zones.water * ripple * 0.25, zones.waterPan);
  set(mix.street, zones.street * (0.65 + 0.35 * Math.sin(t * 0.51 + 2)) * daylight * 0.36, zones.streetPan);
  set(mix.tunnel, zones.enclosed * gust * 0.25);

  if (zones.transit > 0 && t >= mix.nextTrain) {
    mix.trainStart = t;
    mix.nextTrain = t + 13 + Math.random() * 9;
  }
  const pass = Math.max(0, Math.sin(Math.PI * Math.min(1, (t - mix.trainStart) / 7)));
  const wheels = 0.82 + 0.18 * Math.sin(t * 8.9);
  set(mix.train, zones.transit * (0.03 + pass * wheels * 0.60), zones.transitPan);
  mix.train.filter.frequency.setTargetAtTime((zones.undergroundT ? 155 : 90) + pass * 85, t, 0.16);
  updateRoom(zones.enclosed, zones.lowQ, t);

  if (t >= mix.nextCall) {
    mix.nextCall = t + ambienceDelay(profile) / 1000;
    if (zones.enclosed < 0.5) {
      mix.wildlife.pan?.setValueAtTime((Math.random() - 0.5) * 1.3, t);
      playAmbience(profile, mix.wildlife);
    }
  }
}

let ambienceTimer = null;
function stopAmbience() {
  if (ambienceTimer !== null) {
    clearTimeout(ambienceTimer);
    ambienceTimer = null;
  }
  if (landscape) {
    landscape.source.stop();
    landscape.bus.disconnect();
    landscape = null;
  }
}
function startAmbience() {
  if (ambienceTimer !== null || !ctx || muted || gameAudioPaused) return;
  const tick = () => {
    ambienceTimer = null;
    let delay = 250;
    if (ctx && !muted && !gameAudioPaused) {
      try {
        if (ctx.state === 'running' && sampleZones) {
          const zones = sampleZones();
          mixLandscape(zones);
          if (zones.lowQ) delay = 350;
        }
      } catch (e) {}
    }
    // Never leave a recurring timer armed behind a pause/mute. Scheduling is
    // intentionally outside the synthesis try block: one failed oscillator
    // must not silence the rest of the session.
    if (ctx && !muted && !gameAudioPaused)
      ambienceTimer = setTimeout(tick, delay);
  };
  ambienceTimer = setTimeout(tick, 1500);
}

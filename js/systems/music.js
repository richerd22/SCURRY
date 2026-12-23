// SCURRY - music: a few soft plucked notes that come and go with the hour.
// Synthesised like everything else. The game loop drives it, so it can never
// play behind a pause, and long rests leave room for the park.
const SCALES = { // semitones above the root
  dawn: [0, 2, 4, 7, 9, 12, 14, 16], day: [0, 2, 4, 7, 9, 12, 14, 16],
  golden: [0, 4, 7, 9, 11, 14, 16, 19], evening: [0, 3, 5, 7, 10, 12, 15, 17],
  night: [0, 3, 7, 10, 12, 14, 15, 19], under: [0, 1, 5, 7, 8, 12, 13, 17],
};
const ROOTS = { dawn: 57, day: 60, golden: 53, evening: 57, night: 50, under: 45 };
const CHORDS = [0, -3, 5, -5];
export const BAR_STEPS = 8, PLAY_BARS = 8, REST_BARS = 5;

// Which notes sound on this step? Pure, so the shape can be tested.
export function musicStep(step, mood, random = Math.random) {
  const bar = Math.floor(step / BAR_STEPS) % (PLAY_BARS + REST_BARS), beat = step % BAR_STEPS;
  if (bar >= PLAY_BARS) return [];
  const root = ROOTS[mood] + CHORDS[bar >> 1], scale = SCALES[mood], notes = [];
  if (beat === 0) notes.push({ midi: root - 12, gain: .5, long: true });
  if (beat === 0 && bar % 2 === 0) notes.push({ midi: root + scale[2], gain: .3, long: true });
  const chance = [.55, .12, .5, .3, .4, .15, .45, .22][beat] * (bar === PLAY_BARS - 1 ? .4 : 1);
  if (random() < chance)
    notes.push({ midi: ROOTS[mood] + 12 + scale[Math.floor(random() * scale.length)], gain: .55 + random() * .3 });
  return notes;
}

let bus = null, owner = null, step = 0, nextAt = 0;
function connect({ ctx, master }) {
  if (owner === ctx) return;
  owner = ctx; nextAt = 0; step = 0;
  bus = ctx.createGain();
  const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2600;
  const delay = ctx.createDelay(1); delay.delayTime.value = .39;
  const back = ctx.createGain(); back.gain.value = .34;
  bus.connect(soft); soft.connect(master);
  soft.connect(delay); delay.connect(back); back.connect(delay); back.connect(master);
}
function pluck(ctx, { midi, gain, long }, at, bells) {
  const hz = 440 * 2 ** ((midi + (bells && !long ? 12 : 0) - 69) / 12), length = long ? 4.2 : bells ? 2.6 : 1.7;
  for (const [ratio, level, life] of [[1, 1, 1], [bells ? 3.01 : 2, .22, .4]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = long ? 'triangle' : 'sine'; o.frequency.value = hz * ratio;
    g.gain.setValueAtTime(.0001, at);
    g.gain.exponentialRampToValueAtTime(gain * level * .16, at + (long ? .5 : .012));
    g.gain.exponentialRampToValueAtTime(.0001, at + length * life);
    o.connect(g); g.connect(bus);
    o.start(at); o.stop(at + length * life + .05);
  }
}
export function updateMusic(audio, volume, mood, bells) {
  if (!audio || audio.ctx.state !== 'running') return;
  try {
    connect(audio);
    const { ctx } = audio, now = ctx.currentTime;
    bus.gain.setTargetAtTime(volume, now, .15);
    if (nextAt < now) nextAt = now + (nextAt ? .05 : 2.5); // after a pause, pick up here
    while (nextAt < now + .25) {
      if (volume > 0) for (const note of musicStep(step, mood)) pluck(ctx, note, nextAt, bells);
      step++; nextAt += .39;
    }
  } catch (_) { /* music can never break the game */ }
}

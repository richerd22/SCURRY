// SCURRY - main: wires the world, the systems, the loop, and the keys.
// You are a squirrel. Boston Common + Public Garden is the whole world.

import * as THREE from 'three';
import { S } from './state.js';
import { buildWorld } from './world/world.js';
import { buildTrees } from './world/trees.js';
import { buildLandmarks } from './world/landmarks.js';
import { buildProps } from './world/props.js';
import { initDaycycle, updateDaycycle, setSunShadows } from './systems/daycycle.js';
import { initPlayer, updatePlayer, syncPlayerCamera, clearPlayerInput, playerTrunkContact, playerGroundHeight, interactionLineClear, surfaceAt } from './systems/player.js';
import { buildHumans, updateHumans, passerbyDebugState } from './systems/humans.js';
import { leavePerch, seatSlots } from './systems/seating.js';
import { initFood, updateFood, nearestFoodAction, buryAction } from './systems/food.js';
import { buildDogs, updateDogs, biteDogs, nearestDogThreatDist } from './systems/dogs.js';
import { buildRanger, updateRanger, carryNet, biteRanger } from './systems/ranger.js';
import { buildHawk, updateHawk, biteHawk } from './systems/hawk.js';
import { buildHollow, initHollowInteractables, updateHollow } from './systems/hollow.js';
import { buildBurrows, initBurrows, updateBurrows, debugEnterBurrow } from './systems/burrows.js';
import { buildFenway, initFenway, updateFenway, debugEnterFenway } from './systems/fenway.js';
import { buildFenwayHood, updateFenwayHood } from './systems/fenwayhood.js';
import { buildGarden, initGarden, updateGarden, debugEnterGarden } from './systems/garden.js';
import { buildCityHall, initCityHall, updateCityHall, debugEnterCityHall } from './systems/cityhall.js';
import { buildEsplanade, initEsplanade, updateEsplanade, debugEnterEsplanade } from './systems/esplanade.js';
import { buildGeese, updateGeese } from './systems/geese.js';
import { buildCrows, updateCrows, biteCrow } from './systems/crows.js';
import { updateCanopy } from './systems/canopy.js';
import { initSwanRide, updateSwanRide, qaFinishSwanRide, qaAdvanceSwanRide, swanRideStatus } from './systems/swan-ride.js';
import { buildWildlife, updateWildlife, biteWildlife } from './systems/wildlife.js';
import { buildMBTA, initMBTA, updateMBTA, mbtaDebugState, qaAdvanceMBTA } from './systems/mbta.js';
import { initAudio, setMuted, isMuted, setGameAudioPaused, isGameAudioPaused, audioOutput, ambienceProfile, sfx } from './systems/audio.js';
import { sampleAudioZones } from './systems/audio-zones.js';
import { initHUD, showDeed, showCatchRecap, dismissCatchRecap, updateHUD, toast } from './ui/hud.js';
import { initTouch } from './ui/touch.js';
import { initParkMap, updateParkMap, closeParkMap, isParkMapOpen } from './ui/park-map.js';
import { startFirstForage, updateFirstForage, dismissFirstForage } from './systems/first-forage.js';
import { observeSave } from './systems/save.js';
import { initDiscoveries, updateDiscoveries, discoveryProgress } from './systems/discoveries.js';
import { initDeeds, updateDeeds, deedProgress } from './systems/deeds.js';
import { loadSettings } from './systems/settings.js';
import { initSettingsPanel } from './ui/settings-panel.js';
import { closeTitle, openTitle, rollTitle, titleIsMoving, updateTitle } from './ui/title-sequence.js';
import { updateMusic } from './systems/music.js';
import { buildActors, updateWinter } from './world/winter.js';
import { createContactRecorder } from './systems/contact-recorder.js';
import { createCollisionSweep } from './world/qa-collision-sweep.js';
import { boxSurfaceHeight, walkSurface } from './systems/collision.js';
import { beginRelocation, completeRelocation, advanceRelocation, catchRecap } from './systems/relocation.js';
import { createMobileQualityState, advanceMobileQuality } from './systems/mobile-quality.js';
import { advanceParkModelWork, whenModelsSettled } from './systems/models.js';
import { groundHeight, visibleGroundHeight } from './world/world.js';
import { BREWER_FOUNTAIN, PARK_ST_HEADHOUSE, PARK_ST_ENTRY } from './world/boston-landmark-layout.js';
import { GARDEN_BRIDGE,GARDEN_BRIDGE_PIER,GARDEN_DOCK,gardenBridgeHeight,gardenBridgeUnderClearance,lagoonContains,isGardenIsland,lagoonWaterClearance } from './world/garden-lagoon-layout.js';
import { SWAN_HULL, swanHullGap, swanHullPoints } from './world/swan-fleet.js';
import {swanRidePose,SWAN_RIDE_SECONDS} from './systems/swan-ride-rules.js';

// ---------- device class ----------
// Touch = coarse pointer, a touch screen, or ?touch=1 (verification hook).
const Q = new URLSearchParams(location.search);
// Diagnostic placement controls must never appear on the public site.
const qaLocal = Q.has('qa') && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const sweepLocal = qaLocal && Q.has('diag');
S.isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches)
  || 'ontouchstart' in window || Q.has('touch');
const appleTouch = S.isTouch && (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, S.isTouch ? 1.5 : 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 2000);
scene.add(camera);
S.scene = scene; S.camera = camera; S.renderer = renderer;

// ---------- build the park ----------
buildWorld(scene);
buildTrees(scene);
buildLandmarks(scene);
buildProps(scene);
buildActors(scene, buildHumans);
buildActors(scene, buildDogs);
buildActors(scene, buildRanger);
buildActors(scene, buildHawk);
buildHollow(scene);
buildActors(scene, buildGeese);
buildActors(scene, buildCrows);
buildActors(scene, buildWildlife);
buildBurrows(scene);
buildFenway(scene);
buildFenwayHood(scene);
buildGarden(scene);
buildCityHall(scene);
buildEsplanade(scene);
buildMBTA(scene);
initFood();
initHollowInteractables();
initBurrows();
initSwanRide();
initFenway();
initGarden();
initCityHall();
initEsplanade();
initMBTA();
initDaycycle(scene);
initPlayer(scene, camera);
loadSettings();
initHUD();
initDiscoveries();
initDeeds((done, count) => { sfx.fanfare(); showDeed(done, count, deedProgress().total); });
initSettingsPanel();

// ---------- interaction plumbing ----------
let currentE = null;   // {label, action}
let currentF = null;
function scanInteractions() {
  const P = S.player.pos;
  let bestLabel = null, bestAction = null, bd = 1e9;
  for (const it of S.interactables) {
    const d = Math.hypot(P.x - it.x, P.z - it.z);
    if (d >= it.r || d >= bd) continue;
    const y = Number.isFinite(it.y) ? it.y : playerGroundHeight(it.x,it.z);
    if (Math.abs(P.y - y) >= (it.heightRange ?? 1.8)) continue;
    const label = it.label();
    if (!label) continue;
    const seen = it.sightAt?.(P) ?? it;
    if (!interactionLineClear(P,seen.x,it.sightY ?? y+.25,seen.z)) continue;
    bd = d; bestLabel = label; bestAction = it.action;
  }
  const fa = nearestFoodAction();
  if (fa) {
    // Use actual food distance. A snack 1m away must not steal a closer
    // door, sitter or perch interaction by pretending to be at 0.5m.
    if (fa.distance < bd) { bestLabel = fa.label; bestAction = fa.action; }
  }
  currentE = bestAction ? { label: bestLabel, action: bestAction } : null;
  currentF = buryAction();
}

// Rebuild the prompt on the actual input event, not a frame-old snapshot.
// Portals, flying food, and rapid multitouch can change world state between
// the last requestAnimationFrame and the next E/F/ACT/BURY action.
function interactNow() {
  if (!S.started || S.paused || S.relocating || isParkMapOpen()) return;
  scanInteractions();
  if (currentE) { dismissCatchRecap(); currentE.action(); }
}
function buryNow() {
  if (!S.started || S.paused || S.relocating || isParkMapOpen()) return;
  scanInteractions();
  if (currentF) { dismissCatchRecap(); currentF.action(); }
}
document.addEventListener('keydown', (e) => {
  if (!S.started || S.paused || e.repeat) return; // actions should not auto-repeat
  if (e.code === 'KeyE') interactNow();
  if (e.code === 'KeyF') buryNow();
  if (e.code === 'KeyM') { setMuted(!isMuted()); toast(isMuted() ? 'sound off' : 'sound on', 1.2); }
});

// bite: boop whatever is in range
S.onBite = () => { biteDogs() || biteRanger() || biteHawk() || biteCrow() || biteWildlife(); };

S.fadeCatch = (lost, opts = {}) => {
  if (!beginRelocation(S)) return false;
  // Input and physics are frozen while the fade is pending; no second
  // attacker can deduct more stash or queue another relocation.
  clearPlayerInput();
  resetTouchInput();
  const fade = document.getElementById('fade');
  fade.style.opacity = 1;
  const dest = opts.pos || S.respawnPoint;
  setTimeout(() => {
    const P = S.player;
    leavePerch(P);
    P.pos.copy(dest);
    P.vel.set(0, 0, 0);
    P.climbing = null; P.climbRegrab = 0;
    P.begging = 0; P.scramble = 0;
    P.grounded = opts.grounded ?? false;
    clearPlayerInput();
    resetTouchInput();
    completeRelocation(S, 1.5);
    syncPlayerCamera(camera);
    fade.style.opacity = 0;
    showCatchRecap(opts.message || catchRecap(opts.cause, { lost, dropped: opts.dropped, landing: opts.landing }));
  }, 650);
  return true;
};

// ---------- title / pause ----------
const titleEl = document.getElementById('title');
const pauseEl = document.getElementById('pause');
const playButton = document.getElementById('play-game');
const resumeButton = document.getElementById('resume-game');
const finishEl = document.getElementById('winter-finish');
const exploreButton = document.getElementById('keep-exploring');
let resetTouchInput = () => {};
function requestMouseLook() {
  if (S.isTouch || (qaLocal && Q.has('nolock')) || !renderer.domElement.requestPointerLock) return;
  try {
    renderer.domElement.requestPointerLock()?.catch(() => {});
  } catch (e) { /* Mouse-drag look remains available. */ }
}
function startGame() {
  // Starting/resuming is a new input session: no keys held behind overlays.
  clearPlayerInput();
  resetTouchInput();
  initAudio(() => sampleAudioZones(S.player, S.timeHours, S.lowQ || appliedQualityTier >= 3));
  setGameAudioPaused(false);
  if (!S.started) startFirstForage();
  S.started = true;
  S.paused = false;
  closeTitle(camera);
  renderer.shadowMap.autoUpdate = true;
  titleEl.style.display = 'none';
  pauseEl.style.display = 'none';
  finishEl.hidden = true;
  document.body.classList.add('playing');
  syncPlayerCamera(camera);
  renderer.domElement.focus({ preventScroll: true });
  requestMouseLook();
}
renderer.domElement.tabIndex = -1;
playButton.addEventListener('click', startGame);
resumeButton.addEventListener('click', startGame);
exploreButton.addEventListener('click', startGame);
// Only *losing a lock we actually held* pauses desktop play. Browsers
// can deny requestPointerLock (privacy, embedded tabs, automation). An
// unsuccessful request must keep play alive with mouse-drag camera fallback.
let previouslyLocked = false;
let reengageLookAfterAtlas = false;
document.addEventListener('pointerlockchange', () => {
  if (S.debugShot || S.isTouch) return;
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked) {
    if (S.paused || document.hidden || isParkMapOpen()) {
      document.exitPointerLock();
      return;
    }
    previouslyLocked = true;
  } else if (previouslyLocked) {
    previouslyLocked = false;
    suspendGame();
  }
});
initParkMap({
  onOpen: () => {
    clearPlayerInput();
    resetTouchInput();
    reengageLookAfterAtlas = document.pointerLockElement === renderer.domElement;
    if (reengageLookAfterAtlas) {
      previouslyLocked = false;
      document.exitPointerLock();
    }
  },
  onReturn: () => {
    clearPlayerInput();
    resetTouchInput();
    if (!S.isTouch) renderer.domElement.focus({ preventScroll: true });
    if (reengageLookAfterAtlas) requestMouseLook();
    reengageLookAfterAtlas = false;
  },
});

// Safari sometimes background-suspends without a blur or pointer-lock event.
// Pause physics; each input module separately releases its held controls.
function suspendAt(button) {
  if (!S.started || S.paused || S.debugShot) return;
  clearPlayerInput();
  resetTouchInput();
  S.paused = true;
  closeParkMap();
  setGameAudioPaused(true);
  document.body.classList.remove('playing');
  if (button === exploreButton) finishEl.hidden = false;
  else pauseEl.style.display = 'flex';
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  if (!document.hidden) button.focus({ preventScroll: true });
}
const suspendGame = () => suspendAt(resumeButton);
S.onPantryEarned = () => {
  observeSave();
  const notes = discoveryProgress(), deeds = deedProgress();
  document.getElementById('finish-stats').textContent = [
    notes.count + ' of ' + notes.total + ' places found', deeds.count + ' of ' + deeds.total + ' deeds done'].join(' · ');
  suspendAt(exploreButton);
};
finishEl.addEventListener('keydown', e => {
  if (e.code === 'Tab') {
    e.preventDefault();
    (document.activeElement === exploreButton ? shareButton : exploreButton).focus();
  }
});
const shareButton = document.getElementById('share-badge');
shareButton.addEventListener('click', async () => {
  const data = { title: 'SCURRY', url: 'https://scurry.cold.fyi/',
    text: 'I filled my winter pantry. I am a squirrel in Boston Common.' };
  try {
    if (navigator.share && S.isTouch) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(data.text + ' ' + data.url);
    shareButton.textContent = 'Copied';
  } catch (e) {
    if (e.name !== 'AbortError') shareButton.textContent = 'scurry.cold.fyi';
  }
});
document.getElementById('pause-game').addEventListener('click', suspendGame);
document.addEventListener('keydown', (e) => {
  if (!S.started || S.paused || e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.code === 'KeyP') suspendGame();
  if (e.code === 'Escape' && !closeParkMap(true) && !document.pointerLockElement) suspendGame();
  if (e.code === 'KeyH') dismissFirstForage();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) suspendGame(); });
window.addEventListener('pagehide', suspendGame);

// ---------- touch controls (mobile requirement) ----------
if (S.isTouch) {
  resetTouchInput = initTouch({
    onInteract: interactNow,
    onBury: buryNow,
    onToggleMute: () => {
      setMuted(!isMuted());
      const muted = isMuted();
      toast(muted ? 'sound off' : 'sound on', 1.2);
      return muted;
    },
    isMuted,
  });
}

// ---------- debug screenshot mode: ?shot=<pose>&t=<hour> ----------
// Auto-starts without pointer lock so agents can verify visuals headlessly.
// Poses: spawn, down (look at your own feet - the v0 horror check), garden,
// statehouse, canopy, bench, cart, lamps. Sets window.__scurryReady when
// models have settled and enough frames have rendered to capture.
// Nobody sees the frames drawn before that, so a shot skips them.
let shotLoading = Q.has('shot');
if (Q.has('shot')) {
  S.debugShot = true;
  S.shotPose = Q.get('shot');
  // Visual QA only: compare a 0.25m squirrel frame to a 1.7m human
  // reference from EXACTLY the same XZ pose; physics remains squirrel-sized.
  const eye = Number(Q.get('eye'));
  if (Q.has('eye') && Number.isFinite(eye) && eye >= 0.15 && eye <= 2) S.debugEye = eye;
  S.started = true;
  document.body.classList.add('playing');
  titleEl.style.display = 'none';
  pauseEl.style.display = 'none';
  if (Q.get('t')) S.timeHours = parseFloat(Q.get('t'));
  S.debugSnow = Q.has('snow');
  const P = S.player;
  const pose = (x, z, tx, tz, pitch = 0) => {
    P.pos.set(x, visibleGroundHeight(x, z), z);
    P.yaw = Math.atan2(-(tx - x), -(tz - z));
    P.pitch = pitch;
    P.grounded = true;
  };
  switch (Q.get('shot')) {
    case 'down': pose(24, 30, 24, 20); P.pitch = -1.45; break;
    case 'garden': pose(-96, -27, -132, 0); break;
    case 'statehouse': pose(116, -36, 186, -92); break;
    case 'bridge': pose(-91, 7, -132, 0); break; // east shore looking WEST along historic bridge
    case 'washington': pose(-180, 12, -193, 0); break; // west Arlington entrance, facing Washington
    case 'swanboats': // south shore of the lagoon, close on the west boat's drift loop
      pose(-141, -25, -154, -11);
      break;
    case 'parkst': // Brewer plaza with Park Street T headhouse at the east Common
      pose(168, -21, PARK_ST_ENTRY.x, PARK_ST_ENTRY.z);
      break;
    case 'fountain': pose(BREWER_FOUNTAIN.x-9, BREWER_FOUNTAIN.z+7, BREWER_FOUNTAIN.x, BREWER_FOUNTAIN.z, 0.24); break;
    case 'headhouse': pose(PARK_ST_HEADHOUSE.x-11, PARK_ST_HEADHOUSE.z+8, PARK_ST_HEADHOUSE.x, PARK_ST_HEADHOUSE.z); break;
    case 'ducklings': pose(-88, -62, -78, -80, 0.1); break; // Beacon/Charles north-east Garden
    case 'promenade': pose(2.3, -18, 150, -18); break; // ON the Mall apron (v0.6.27), east down the promenade
    case 'pondedge': pose(74.5, 21.5, 95, 12, -0.1); break; // Frog Pond SW shore (v0.6.27): curb stones + water at eye height
    case 'wade': pose(-132, 10, -132, -2); break; // IN the lagoon (v0.6.28): bed level, eye under the water plane, looking at the bridge
    case 'swanclose':
      // Stand in a FREE aisle on the real dock, no longer inside the
      // corner crate: front-row benches, swan and green hull visible.
      pose(-143.3,46.8,-140,44,.14);P.pos.y=GARDEN_DOCK.deckY;break;
    case 'beacon': pose(40, -38, 40, -112); break; // the Mall looking north at the Beacon St row
    case 'beaconwest': pose(-120, -40, -140, -108); break; // Garden north edge, Beacon row west segment
    case 'beaconclose': pose(36, -93, 43, -111); break; // one Beacon unit at stoop distance
    case 'charles': pose(-44, 52, -64, -4); break; // Charles St between the parks
    case 'charlesnorth': pose(-50, -34, -52, -78); break; // up Charles St toward the Beacon end
    case 'tremont': pose(66, 10, 214, 4); break; // Frog Pond looking east at the Tremont row
    case 'tremontclose': pose(194, -30, 216, -33); break; // Tremont fronts at fence distance
    case 'parkchurch': pose(197, -97, 208, -110, 0.3); break; // Park Street Church tower from the Common's NE corner
    case 'parkspire': pose(197, -97, 208, -110, 0.95); break; // the steeple stack: belfry, spire, gold ball
    case 'parkchurchfar': pose(60, -18, 208, -110); break; // the steeple over the State House roofline, from the Mall
    case 'boylston': pose(60, 58, 62, 114); break; // Common south edge: the Boylston row
    case 'arlington': pose(-158, 16, -214, 18); break; // Garden west edge: the Arlington row
    case 'bandstand': pose(127, 29, 140, 42); break;
    case 'monument': pose(47, -32, 60, -45); break;
    case 'bench': pose(48.6, -18.6, 52, -22); break;
    case 'seat-chairs': pose(-88, 40.9, -84, 38, -.10); break;
    case 'seat-fountain': pose(142.2, -65.6, 145.1, -66.6, -.09); break;
    case 'seat-picnic': pose(34, 33.8, 36, 30, -.24); break;
    case 'cart': pose(122.5, 50.5, 128, 56); break;
    case 'lamps': pose(58, -8, 150, 44); break;
    case 'canopy': {
      // The Hollow crown is refitted to its leaves and joined by limbs once
      // models settle, so take the final footing from the finished canopy.
      const stand = () => {
        const { crown } = S.trees.find((tr) => tr.hollow);
        const aim = Math.atan2(95 - crown.x, 12 - crown.z);
        pose(crown.x + Math.sin(aim) * crown.r * .7, crown.z + Math.cos(aim) * crown.r * .7, 95, 12, -.12);
        P.pos.y = surfaceAt(P.pos.x, P.pos.z, crown.y + .5, .3);
      };
      stand();
      whenModelsSettled().then(stand);
      break;
    }
    case 'burrow': debugEnterBurrow('entry'); break;   // inside an entry chamber, torch-lit
    case 'market': debugEnterBurrow('market'); break;  // the rat exchange, deep end
    case 'fenway': debugEnterFenway('plate'); break;        // behind home plate, the whole yard
    case 'fenwaymonster': debugEnterFenway('monster'); break; // centre field, facing the wall
    case 'fenwaywall': debugEnterFenway('wall'); break;       // at the Monster's feet, looking up
    case 'fenwaytop': debugEnterFenway('top'); break;         // ON the Monster, looking back at the yard
    case 'fenwaycitgo': debugEnterFenway('citgo'); break;     // ON the Monster, turned around: the CITGO sign over left field
    case 'fenwayhood': debugEnterFenway('hood'); break;       // outside the park, aerial over the Pike: the neighborhood around the yard
    case 'tdgarden': debugEnterGarden('court'); break;        // centre court, the parquet + the screen ('garden' was taken - the Public Garden)
    case 'tdgardenbowl': debugEnterGarden('bowl'); break;     // lower bowl seats, across the court
    case 'tdgardenjumbo': debugEnterGarden('jumbo'); break;   // centre court, nose up at the jumbotron
    case 'cityhall': debugEnterCityHall('emerge'); break;        // out of the planter, the plaza + the hall ahead
    case 'cityhallplaza': debugEnterCityHall('plaza'); break;    // the wide: whole plaza, building behind the podium
    case 'cityhallfacade': debugEnterCityHall('facade'); break;  // on the podium terrace at the facade's feet, nose up
    case 'cityhallreturn': debugEnterCityHall('return'); break;  // on the plaza facing the burrow mouth you'd dive back down
    case 'cityhalldoor': debugEnterCityHall('door'); break;      // in the rat market, facing the new EASTBOUND door
    case 'esplanade': debugEnterEsplanade('emerge'); break;      // out of the tree bed, shell + river ahead
    case 'esplanadeshell': debugEnterEsplanade('shell'); break;  // on the oval, facing the shell across its pad
    case 'esplanaderiver': debugEnterEsplanade('river'); break;  // on the path at the stone entry, river + skyline beyond
    case 'esplanadewade': debugEnterEsplanade('wade'); break;    // in the shallows between the stones, eye under the plane
    case 'esplanadecanopy': debugEnterEsplanade('canopy'); break; // up the path elm, river below
    case 'esplanadedoor': debugEnterEsplanade('door'); break;    // in the rat market, facing the new RIVERBOUND door
    case 'charlesclose': pose(-59.5, 8, -62, 10, 0.18); break; // Charles St shopfront glass at fence distance
    case 'gardenisland':
      pose(-166,-33,-134,-31,0.18);break; // dry west bank toward island
    case 'swanunderpass': {
      // Frozen at its genuinely under-bridge pose; the next daycycle
      // frame reads the same fixed drift and cannot jump it to the dock.
      const boat=S.boats?.find(b=>b.userData.role==='ride'),p=swanRidePose(5/22);
      if(boat){
        Object.assign(boat.userData.drift,{cx:p.x,cz:p.z,rx:0,rz:0,w:0,yaw:p.yaw});
        boat.position.set(p.x,.05,p.z);boat.rotation.y=p.yaw;
      }
      // Low camera from the quiet north-eastern water, directly at the
      // actual passenger craft beneath the iron arch. The old shot
      // accidentally framed a roaming ambient boat in the foreground.
      pose(-118,-7,-132,1,.1);P.pos.y=.72;P.grounded=false;break;
    }
    case 'geese': // real east-west deck, with all three geese in view
      pose(-114,0,-132,0);P.pos.y=gardenBridgeHeight(-114);P.grounded=true;
      break;
    case 'crow': // by the pretzel cart; crows.js freezes crow #0 mid-swoop in front
      pose(124.5, 52.5, 128, 56);
      break;
    case 'crowperch': { // crow #1 on its lamp, seen from below-side: the profile check
      let lx = 52, lz = -22, bd = Infinity;
      for (const lamp of (S.lamps || [])) {
        const d = Math.hypot(lamp.x - 52, lamp.z + 22);
        if (d < bd) { bd = d; lx = lamp.x; lz = lamp.z; }
      }
      pose(lx + 1.9, lz + 1.9, lx, lz, 0.84); // perch is ground + 3.3
      break;
    }
    default: break; // 'spawn' = the regular spawn pose
  }
  Promise.race([whenModelsSettled(), new Promise((r) => setTimeout(r, 45000))]).then(() => {
    shotLoading = false;
    let frames = 0;
    const tick = () => { if (++frames > 6) window.__scurryReady = true; else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  if (Q.has('lowq')) {
    // software-renderer verification: same scene, cheaper pixels - no
    // shadows, quarter grass, no PMREM rebakes (S.lowQ), 0.55 pixel ratio
    S.lowQ = true;
    renderer.setPixelRatio(0.55);
    setSunShadows(false);
    if (S.grassTufts) for (const t of S.grassTufts) t.count = Math.floor(S.grassTuftCount * 0.25);
  }
}

// Browser E2E observability lives ONLY on a local host with ?qa=1.
// The deployed public game cannot call these helpers; the tests still use
// actual keyboard/touch inputs and real interaction callbacks for actions.
if (qaLocal) {
  window.__scurryQA = Object.freeze({
    state: () => {
      const p = S.player;
      return {
        started: S.started, paused: S.paused,
        relocating: S.relocating, catchGrace: S.catchGrace,
        rangerPosition: S.ranger?.pos.toArray(),
        pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
        floor: p.inFenway ? S.realmGround.fenway?.(p.pos.x,p.pos.z) :
          p.inGarden ? S.realmGround.garden?.(p.pos.x,p.pos.z,p.pos.y+.015) :
          p.inCityHall ? S.realmGround.cityhall?.(p.pos.x,p.pos.z) :
          p.inEsplanade ? S.realmGround.esplanade?.(p.pos.x,p.pos.z) :
          p.inHollow || p.inBurrow || p.inMBTA ? 0 : visibleGroundHeight(p.pos.x,p.pos.z),
        velY: p.vel.y, yaw: p.yaw, biteCooldown:p.biteCooldown,
        grounded: p.grounded, climbing: !!p.climbing, onSwanBoat:!!p.onSwanBoat,
        swan: swanRideStatus(),
        inHollow: p.inHollow, inBurrow: p.inBurrow, inFenway: p.inFenway,
        inGarden: p.inGarden, inCityHall: p.inCityHall, inEsplanade: p.inEsplanade, inMBTA:p.inMBTA,
        prompt: currentE?.label || null, bury: currentF?.label || null,
        perch: p.perch?.id ?? null, begging: p.begging,
        touch: { ...S.touch }, audioPaused: isGameAudioPaused(),
      };
    },
    // Deterministic *actual movement* traversal: W/Shift are still driven
    // through browser key events. Each real player.js physics substep is
    // sampled against both its support function and the independently
    // raycast rendered Three.js terrain triangles. Localhost only.
    placeOnTerrain: (x,z,yaw) => {
      if (![x,z,yaw].every(Number.isFinite)) throw new TypeError('finite route');
      const p=S.player;
      if (p.inHollow||p.inBurrow||p.inFenway||p.inGarden||p.inCityHall||p.inEsplanade)
        throw new Error('terrain walk must start in home park');
      clearPlayerInput();
      leavePerch(p);
      p.pos.set(x,visibleGroundHeight(x,z),z);p.vel.set(0,0,0);
      p.grounded=true;p.climbing=null;p.climbRegrab=0;
      p.yaw=yaw;p.pitch=0;syncPlayerCamera(camera);
    },
    hollowClimbTarget: () => {
      const tree = S.trees.find(t => t.hollow);
      return { x: tree.x, z: tree.z, canopyY: tree.canopyY, contact: playerTrunkContact(tree) };
    },
    traceTerrainWalk: (steps = 540, onBranch = false) => {
      if (!S.started||S.paused||S.relocating) throw new Error('not playing');
      if (!Number.isInteger(steps)||steps<1||steps>1200)throw new RangeError('steps');
      const surfaces=scene.children.filter(o=>onBranch
        ? o.userData.scurryCanopyBranches : o.userData.scurryTerrainMesh);
      if (!surfaces.length) throw new Error('missing rendered walk surface');
      const ray=new THREE.Raycaster();
      const down=new THREE.Vector3(0,-1,0);
      const rayOrigin=new THREE.Vector3();
      const p=S.player, start={x:p.pos.x,y:p.pos.y,z:p.pos.z};
      let minClear=Infinity,minMeshClear=Infinity,maxMeshClear=-Infinity,maxStepY=0;
      let nonGround=0,climbs=0,penetrations=0,meshSamples=0;
      const samples=[];
      let prevY=p.pos.y;
      for(let i=0;i<steps;i++){
        updatePlayer(1/90,camera); // the real collision solver + held input
        const floor=visibleGroundHeight(p.pos.x,p.pos.z);
        const gap=p.pos.y-floor;
        minClear=Math.min(minClear,gap);
        maxStepY=Math.max(maxStepY,Math.abs(p.pos.y-prevY));prevY=p.pos.y;
        if(gap<-.03)penetrations++;
        if(!p.grounded)nonGround++;
        if(p.climbing)climbs++;
        if(i%20===0||i===steps-1){
          rayOrigin.set(p.pos.x,60,p.pos.z);ray.set(rayOrigin,down);
          const hit=ray.intersectObjects(surfaces,false)[0];
          if(!hit)throw new Error('walk beyond rendered surface');
          minMeshClear=Math.min(minMeshClear,p.pos.y-hit.point.y);
          maxMeshClear=Math.max(maxMeshClear,p.pos.y-hit.point.y);
          meshSamples++;
          samples.push({i,x:+p.pos.x.toFixed(2),z:+p.pos.z.toFixed(2),
            feet:+p.pos.y.toFixed(3),mesh:+hit.point.y.toFixed(3),
            floor:+floor.toFixed(3),grounded:p.grounded});
        }
      }
      return {steps,start,end:{x:p.pos.x,y:p.pos.y,z:p.pos.z},
        horizontalDistance:Math.hypot(p.pos.x-start.x,p.pos.z-start.z),
        minClear,minMeshClear,maxMeshClear,maxStepY,nonGround,climbs,penetrations,meshSamples,samples};
    },
    // Second independent visual/physics parity: 168 points across both
    // Charles Street sidewalks, including both ramp shoulders. Raycast the
    // actually *rendered* instanced concrete and compare with the ramp Y
    // used by the indexed player support solver.
    surveySidewalkSurfaces: () => {
      const meshes=scene.children.filter(o=>o.userData.scurrySidewalkSurface);
      const boxes=S.platformBoxes.filter(b=>b.isCharlesSidewalk);
      if(meshes.length!==3||boxes.length!==72)
        throw new Error('sidewalk mesh or collider registrations missing');
      const ray=new THREE.Raycaster(),origin=new THREE.Vector3(),down=new THREE.Vector3(0,-1,0);
      let count=0,maxAbsDiff=0,worst=null,minSurface=Infinity,maxSurface=-Infinity;
      for(let zz=-96;zz<96;zz+=16)for(const cx of [-59.9,-40.1]){
        const z=zz+8;
        for(const dx of [-1.2,-.82,-.45,0,.45,.82,1.2]){
          const x=cx+dx;
          const matching=boxes.filter(b=>x>=b.minX-1e-8&&x<=b.maxX+1e-8&&
            z>=b.minZ&&z<=b.maxZ);
          if(!matching.length)throw new Error('missing physical curb '+x+','+z);
          const support=Math.max(...matching.map(b=>boxSurfaceHeight(b,x)));
          origin.set(x,30,z);ray.set(origin,down);
          const hit=ray.intersectObjects(meshes,false)[0];
          if(!hit)throw new Error('missing visual curb at '+x+','+z);
          const diff=support-hit.point.y,absolute=Math.abs(diff);
          if(absolute>maxAbsDiff){maxAbsDiff=absolute;worst={x,z,support,visual:hit.point.y,diff};}
          minSurface=Math.min(minSurface,hit.point.y);
          maxSurface=Math.max(maxSurface,hit.point.y);
          count++;
        }
      }
      return {count,maxAbsDiff,worst,minSurface,maxSurface};
    },
    // Bridge acceptance: cast rays against the ACTUAL transformed deck
    // and the two approach triangle meshes, never the schematic layout.
    // Compare with the SAME walkSurface solver the squirrel uses.
    // Actual WebGL water triangles must match the SAME wet/dry oracle
    // used by player, wildlife, underwater fog and map, including island.
    surveySwanFleet:()=>{
      if(S.boats?.length!==6)throw Error('expected 6 real Swan Boats');
      return S.boats.map(boat=>{
        // Everything fixed is one merged mesh. Read each named part back out
        // of its real index range, in boat-local metres.
        const body=boat.children.find(m=>m.userData.scurrySwanBody);
        const pos=body.geometry.attributes.position,col=body.geometry.attributes.color;
        const index=body.geometry.index,v=new THREE.Vector3();
        const part=name=>(body.geometry.userData.parts[name]||[]).map(({start,count})=>{
          const box=new THREE.Box3();
          for(let i=start;i<start+count;i++)
            box.expandByPoint(v.fromBufferAttribute(pos,index.getX(i)));
          return {box,color:new THREE.Color().fromBufferAttribute(col,index.getX(start)).getHex()};
        });
        const whole=parts=>parts.reduce((all,p)=>all.union(p.box),new THREE.Box3());
        const seats=part('seat'),hulls=part('hull'),swan=whole(part('swan')),deck=whole(part('deck'));
        const passengers=boat.children.find(m=>m.userData.scurrySwanPassengerTorso);
        const heads=boat.children.find(m=>m.userData.scurrySwanPassengerHead);
        const m=new THREE.Matrix4(),at=new THREE.Vector3(),q=new THREE.Quaternion(),size=new THREE.Vector3();
        let headTops=0,seated=0;
        for(let i=0;i<heads.count;i++){
          heads.getMatrixAt(i,m);m.decompose(at,q,size);headTops+=(at.y+size.y)/heads.count;
          passengers.getMatrixAt(i,m);at.setFromMatrixPosition(m);
          if(seats.some(({box})=>at.x>box.min.x&&at.x<box.max.x&&at.z>box.min.z&&
            at.z<box.max.z&&Math.abs(at.y-box.max.y)<.01))seated++;
        }
        const operator=boat.userData.operator,feet=operator.userData.pedalFeet;
        const crew=new THREE.Box3().setFromObject(operator.children[0]);
        boat.worldToLocal(crew.max);
        const above=y=>y-deck.max.y;
        return {seats:seats.length,backs:part('back').length,hulls:hulls.length,
          passengers:passengers.count,passengerHeads:heads.count,seated,
          pedalFeet:feet.length,pedalSeparation:Math.hypot(
            feet[0].position.y-feet[1].position.y,feet[0].position.z-feet[1].position.z),
          seatColor:seats[0].color,hullColor:hulls[0].color,
          operatorBehindNeck:operator.position.z-swan.min.z,
          swanToRider:above(swan.max.y)/above(headTops),
          operatorToSwan:above(crew.max.y)/above(swan.max.y),
          swanHeight:above(swan.max.y),freeboard:deck.max.y,
          drawCalls:(()=>{let n=0;boat.traverse(o=>{n+=o.isMesh?1:0;});return n;})()};
      });
    },
    // Do the drawn boats fit the box that swan-fleet.js and its proofs use,
    // and do the live, bobbing boats really keep apart on screen?
    surveySwanTraffic:()=>{
      const v=new THREE.Vector3(),m=new THREE.Matrix4();
      let outsideBox=-Infinity;
      for(const boat of S.boats){
        boat.updateMatrixWorld(true);
        const inv=boat.matrixWorld.clone().invert();
        boat.traverse(mesh=>{
          if(!mesh.isMesh)return;
          const p=mesh.geometry.attributes.position;
          for(let k=0;k<(mesh.isInstancedMesh?mesh.count:1);k++){
            const local=inv.clone().multiply(mesh.matrixWorld);
            if(mesh.isInstancedMesh){mesh.getMatrixAt(k,m);local.multiply(m);}
            for(let i=0;i<p.count;i++){
              v.fromBufferAttribute(p,i).applyMatrix4(local);
              // .03 m covers the sideways reach of a 1.2 cm-per-metre roll
              outsideBox=Math.max(outsideBox,Math.abs(v.x)+.03-SWAN_HULL.halfWidth,
                Math.abs(v.z)-SWAN_HULL.halfLength);
            }
          }
        });
      }
      const live=S.boats.map(b=>({x:b.position.x,z:b.position.z,yaw:b.rotation.y}));
      let closest=Infinity,pairs=0;
      for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++){
        closest=Math.min(closest,swanHullGap(live[i],live[j]));pairs++;
      }
      return {ids:S.boats.map(b=>b.userData.id),outsideBox,pairs,closest,
        bank:Math.min(...live.map(p=>Math.min(...swanHullPoints(p).map(([x,z])=>lagoonWaterClearance(x,z)))))};
    },
    surveyGardenLagoon:()=>{
      scene.updateMatrixWorld(true);
      const water=scene.children.find(o=>o.userData.scurryLagoonWater);
      if(!water)throw Error('missing triangulated Garden lagoon');
      const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
      let count=0,mismatches=0,waterHits=0,islandHits=0,worst=null;
      for(let x=-164;x<=-100;x+=2)for(let z=-57;z<=57;z+=2){
        ray.set(new THREE.Vector3(x,5,z),down);
        const hit=ray.intersectObject(water,false)[0];
        const expected=lagoonContains(x,z),rendered=!!hit;
        if(expected)waterHits++;
        if(isGardenIsland(x,z))islandHits++;
        if(expected!==rendered){mismatches++;worst={x,z,expected,rendered};}
        if(hit&&Math.abs(hit.point.y-.02)>.001)
          throw Error('visible lake surface is at incorrect Y');
        count++;
      }
      // Survey actual low-res park triangles, not the analytic island
      // height. Catch "dry island" polygons floating over submerged grass.
      let drySamples=0,minDryMeshY=Infinity;
      for(let x=-139;x<=-129;x+=.5)for(let z=-36;z<=-26;z+=.5){
        if(!isGardenIsland(x,z))continue;
        drySamples++;
        minDryMeshY=Math.min(minDryMeshY,visibleGroundHeight(x,z));
      }
      return {count,mismatches,waterHits,islandHits,worst,drySamples,minDryMeshY,
        islandHeight:visibleGroundHeight(-134,-31),
        islandSolids:S.solids.filter(s=>Math.hypot(s.x+134,s.z+31)<4.2).length};
    },
    // Validate the *actual boat vertices* against the real 3D underside
    // triangle heights at both passes, for the complete 56s course.
    // Uses the production mesh, geometry transforms and instance matrices,
    // not the decorative boat-centre path as a clearance shortcut.
    surveySwanDock:()=>{
      const solids=S.solids.filter(s=>s.isSwanDockSolid);
      const deck=S.platformBoxes.find(b=>Math.abs(b.minX-(GARDEN_DOCK.x-4.75))<.001&&
        Math.abs(b.maxZ-(GARDEN_DOCK.z+1.8))<.001);
      return {solids:solids.length,posts:solids.filter(s=>s.minY<0).length,
        bollards:solids.filter(s=>s.maxY===.77).length,
        crate:solids.filter(s=>s.maxY===.95).length,
        signposts:solids.filter(s=>s.maxY===1.6).length,
        deckY:deck?.y};
    },
    surveySwanBridgePassage:()=>{
      const bridge=scene.children.find(o=>o.userData.scurryGardenBridgeUnderside);
      const boat=S.boats?.find(b=>b.userData.role==='ride');
      if(!bridge||!boat)throw Error('missing physical Swan Boat or bridge underside');
      const bp=bridge.geometry.attributes.position;
      const profile=[];
      for(let i=0;i<bp.count;i+=4)
        profile.push([bp.getX(i),bp.getY(i)]);
      profile.push([bp.getX(bp.count-2),bp.getY(bp.count-2)]);
      if(profile.length!==49||!profile.every((p,i)=>i===0||p[0]>profile[i-1][0]))
        throw Error('underbridge must have 48 real graded triangles');
      const underY=x=>{
        const b=GARDEN_BRIDGE;
        if(x<b.x-b.halfLength||x>b.x+b.halfLength)return Infinity;
        const step=2*b.halfLength/(profile.length-1);
        const i=Math.max(0,Math.min(profile.length-2,Math.floor((x-profile[0][0])/step)));
        const a=profile[i],c=profile[i+1];
        return a[1]+(c[1]-a[1])*(x-a[0])/(c[0]-a[0]);
      };
      // Independently cross-check triangle interpolation with vertical
      // raycasts against actual Three.js underside (both-sided material).
      const ray=new THREE.Raycaster(),up=new THREE.Vector3(0,1,0);
      let rayDiff=0;
      for(let i=0;i<=96;i++){
        const x=profile[0][0]+i*(2*GARDEN_BRIDGE.halfLength)/96;
        ray.set(new THREE.Vector3(x,-5,0),up);
        const hit=ray.intersectObject(bridge,false)[0];
        if(!hit)throw Error('underside ray missed at x='+x);
        rayDiff=Math.max(rayDiff,Math.abs(hit.point.y-underY(x)));
      }
      const originalP=boat.position.clone(),originalR=boat.rotation.clone();
      boat.updateMatrixWorld(true);
      const inv=boat.matrixWorld.clone().invert(),v=new THREE.Vector3();
      const vertexChunks=[],triangleChunks=[];let vertexCount=0;
      boat.traverse(mesh=>{
        if(!mesh.isMesh||!mesh.geometry?.attributes?.position)return;
        mesh.updateWorldMatrix(true,false);
        const toBoat=inv.clone().multiply(mesh.matrixWorld);
        const attr=mesh.geometry.attributes.position;
        const count=mesh.isInstancedMesh?mesh.count:1;
        const instance=new THREE.Matrix4();
        for(let inst=0;inst<count;inst++){
          const matrix=toBoat.clone();
          if(mesh.isInstancedMesh){
            mesh.getMatrixAt(inst,instance);matrix.multiply(instance);
          }
          const points=new Float32Array(attr.count*3);
          for(let i=0;i<attr.count;i++){
            v.fromBufferAttribute(attr,i).applyMatrix4(matrix);
            points[3*i]=v.x;points[3*i+1]=v.y;points[3*i+2]=v.z;
          }
          vertexChunks.push(points);
          triangleChunks.push({points,index:mesh.geometry.index?.array||null});
          vertexCount+=attr.count;
        }
      });
      // Compute the convex footprint of ALL real visible boat geometry,
      // including the five bench rows, swan head and stern. Sweep its
      // actual outline, not a convenient center-circle, against BOTH
      // polygon shores. Oversample edges to catch concave banks.
      const projected=[];
      for(const chunk of vertexChunks)
        for(let i=0;i<chunk.length;i+=3)projected.push([chunk[i],chunk[i+2]]);
      projected.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const lower=[],upper=[];
      for(const p of projected){
        while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=0)lower.pop();
        lower.push(p);
      }
      for(let i=projected.length-1;i>=0;i--){
        const p=projected[i];
        while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=0)upper.pop();
        upper.push(p);
      }
      const hull=lower.slice(0,-1).concat(upper.slice(0,-1));
      if(hull.length<5)throw Error('cannot derive actual rendered Swan Boat footprint');
      let minHullBank=Infinity,hullWorst=null,footprintProbes=0;
      let minMargin=Infinity,worst=null,sweeps=0,closeVertices=0;
      let minTriangleMargin=Infinity,triangleWorst=null,triangleFaces=0,
        triangleProbes=0,triangleBoundaryProbes=0,triangleBoundSkips=0;
      // Clip actual rendered mesh triangles to the underside footprint and
      // each one-metre bridge strip. Vertex-only collision tests can miss
      // a *face* crossing the edge or the arch kink between vertices.
      // Each clipped face is planar and each underside strip is linear:
      // their signed clearance is affine, so its minimum is attained at
      // one of the clipped polygon's vertices. This is an exact spatial
      // triangle/underside check per sampled animation pose, not a radius.
      const clipPoly=(poly,axis,limit,above)=>{
        if(!poly.length)return poly;
        const result=[];let a=poly[poly.length-1];
        let keepA=above?a[axis]>=limit:a[axis]<=limit;
        for(const b of poly){
          const keepB=above?b[axis]>=limit:b[axis]<=limit;
          if(keepA!==keepB){
            const t=(limit-a[axis])/(b[axis]-a[axis]);
            result.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),
              z:a.z+t*(b.z-a.z)});
          }
          if(keepB)result.push(b);
          a=b;keepA=keepB;
        }
        return result;
      };
      const scanTriangle=(p,q,r,t,bob)=>{
        let minX=Math.min(p.x,q.x,r.x),maxX=Math.max(p.x,q.x,r.x);
        const bridgeMin=profile[0][0],bridgeMax=profile.at(-1)[0];
        if(maxX<bridgeMin||minX>bridgeMax)return;
        const minZ=Math.min(p.z,q.z,r.z),maxZ=Math.max(p.z,q.z,r.z);
        const zHalf=GARDEN_BRIDGE.halfWidth;
        if(maxZ< -zHalf||minZ>zHalf)return;
        // Conservative interval lower bound: the arch is largest at
        // centre, so its minimum on any X subinterval is at an endpoint.
        const left=Math.max(minX,bridgeMin),right=Math.min(maxX,bridgeMax);
        const bound=Math.min(underY(left),underY(right))-
          Math.max(p.y,q.y,r.y);
        if(bound>2){triangleBoundSkips++;return;}
        let poly=[p,q,r];
        poly=clipPoly(poly,'x',bridgeMin,true);
        poly=clipPoly(poly,'x',bridgeMax,false);
        poly=clipPoly(poly,'z',-zHalf,true);
        poly=clipPoly(poly,'z',zHalf,false);
        if(poly.length<3)return;
        triangleFaces++;
        const start=Math.max(0,Math.floor((left-bridgeMin)-1e-7));
        const end=Math.min(profile.length-2,Math.floor((right-bridgeMin)+1e-7));
        for(let k=start;k<=end;k++){
          let section=clipPoly(poly,'x',profile[k][0],true);
          section=clipPoly(section,'x',profile[k+1][0],false);
          for(const v of section){
            const margin=underY(v.x)-v.y;
            triangleProbes++;
            if(v.x<=profile[k][0]+1e-6||v.x>=profile[k+1][0]-1e-6||
               Math.abs(v.z)>=zHalf-1e-6)triangleBoundaryProbes++;
            if(margin<minTriangleMargin){
              minTriangleMargin=margin;
              triangleWorst={progress:t,x:v.x,y:v.y,z:v.z,
                under:underY(v.x),bob,strip:k};
            }
          }
        }
      };
      const minBank={value:Infinity,where:null};
      const crossings=[];let previousSign=Math.sign(swanRidePose(0).z);
      try {
        for(let step=0;step<=1800;step++){
          const t=step/1800,p=swanRidePose(t);
          const sign=Math.sign(p.z);
          if(sign&&previousSign&&sign!==previousSign)
            crossings.push({progress:t,from:previousSign,to:sign,x:p.x});
          if(sign)previousSign=sign;
          // Centreline has already passed 2,001 lagoon/island samples;
          // this is an independently sampled actual boat footprint.
          const clearance=lagoonWaterClearance(p.x,p.z);
          if(clearance<minBank.value)minBank.value=clearance,minBank.where=t;
          const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
          for(let hi=0;hi<hull.length;hi++){
            const a=hull[hi],b=hull[(hi+1)%hull.length];
            for(const fraction of [0,.33,.67]){
              const lx=a[0]+fraction*(b[0]-a[0]);
              const lz=a[1]+fraction*(b[1]-a[1]);
              const wx=p.x+c*lx+s*lz,wz=p.z-s*lx+c*lz;
              const bank=lagoonWaterClearance(wx,wz);
              footprintProbes++;
              if(bank<minHullBank){
                minHullBank=bank;hullWorst={progress:t,x:wx,z:wz};
              }
            }
          }
          if(Math.abs(p.z)>12)continue;
          for(const extremum of [-1,0,1]){
            boat.position.set(p.x,.05+extremum*.05,p.z);
            boat.rotation.set(extremum*.025,p.yaw,extremum*.025,'XYZ');
            boat.updateMatrixWorld(true);
            const m=boat.matrixWorld.elements;
            sweeps++;
            for(const chunk of vertexChunks)for(let k=0;k<chunk.length;k+=3){
              const x=chunk[k],y=chunk[k+1],z=chunk[k+2];
              const wx=m[0]*x+m[4]*y+m[8]*z+m[12];
              const wz=m[2]*x+m[6]*y+m[10]*z+m[14];
              if(Math.abs(wz)>GARDEN_BRIDGE.halfWidth||
                Math.abs(wx-GARDEN_BRIDGE.x)>GARDEN_BRIDGE.halfLength)continue;
              const wy=m[1]*x+m[5]*y+m[9]*z+m[13],margin=underY(wx)-wy;
              closeVertices++;
              if(margin<minMargin){
                minMargin=margin;worst={progress:t,x:wx,z:wz,
                  under:underY(wx),vertexY:wy,bob:extremum};
              }
            }
            // Independent face-level check at every near-underpass pose.
            // The transformed triangle's intersection with each physical
            // bridge strip gives the exact minimum over that whole face,
            // including vertices generated by clipping at bridge edges.
            if(Math.abs(p.z)<9){
              for(const chunk of triangleChunks){
                const arr=chunk.points,idx=chunk.index;
                const count=idx?idx.length:arr.length/3;
                for(let k=0;k<count;k+=3){
                  const toWorld=i=>{
                    const j=(idx?idx[i]:i)*3;
                    const x=arr[j],y=arr[j+1],z=arr[j+2];
                    return {x:m[0]*x+m[4]*y+m[8]*z+m[12],
                      y:m[1]*x+m[5]*y+m[9]*z+m[13],
                      z:m[2]*x+m[6]*y+m[10]*z+m[14]};
                  };
                  scanTriangle(toWorld(k),toWorld(k+1),toWorld(k+2),
                    t,extremum);
                }
              }
            }
          }
        }
      } finally {
        boat.position.copy(originalP);boat.rotation.copy(originalR);
        boat.updateMatrixWorld(true);
      }
      return {rayDiff,sweeps,closeVertices,vertexCount,minMargin,worst,crossings,
        minTriangleMargin,triangleWorst,triangleFaces,triangleProbes,
        triangleBoundaryProbes,triangleBoundSkips,
        routeMinBank:minBank.value,routeMinAt:minBank.where,
        actualHullMinBank:minHullBank,hullWorst,hullVertices:hull.length,footprintProbes,
        duration:SWAN_RIDE_SECONDS};
    },
    // Independent real instanced-mesh parity with the EXACT rail-wall
    // segments the player's collision solver uses. Every X infill
    // endpoint must sit inside registered rail metal (no ghost bars).
    surveyGardenBridgeLattice:()=>{
      scene.updateMatrixWorld(true);
      const mesh=scene.children.find(o=>o.userData.scurryGardenBridgeLattice);
      const walls=S.walls.filter(w=>w.isGardenBridgeRail);
      if(!mesh)throw Error('missing Garden X-pattern iron lattice');
      const a=new THREE.Vector3(),b=new THREE.Vector3(),matrix=new THREE.Matrix4();
      let unsupported=0,maxVerticalExcess=0,maxZDeviation=0;
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        a.set(0,-.5,0).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
        b.set(0,.5,0).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
        const minX=Math.min(a.x,b.x),maxX=Math.max(a.x,b.x);
        const rail=walls.find(w=>Math.abs(w.x0-minX)<.005&&
          Math.abs(w.x1-maxX)<.005&&Math.abs(w.z0-a.z)<.005);
        if(!rail){unsupported++;continue;}
        const low=Math.min(a.y,b.y),high=Math.max(a.y,b.y);
        maxVerticalExcess=Math.max(maxVerticalExcess,
          rail.minY-low,high-rail.maxY);
        maxZDeviation=Math.max(maxZDeviation,Math.abs(a.z-rail.z0),
          Math.abs(b.z-rail.z1));
      }
      return {instances:mesh.count,railWalls:walls.length,unsupported,
        maxVerticalExcess,maxZDeviation};
    },
    surveyGardenBridgePiers:()=>{
      scene.updateMatrixWorld(true);
      const meshes=scene.children.filter(m=>m.userData.scurryGardenBridgePier);
      const solids=S.solids.filter(s=>s.isGardenBridgePier);
      let maxYDiff=0,maxXZDiff=0,deepest=Infinity,minLakebedEmbed=Infinity;
      const stemMeshes=scene.children.filter(m=>m.userData.scurryGardenBridgeLampStem);
      const stemSolids=S.solids.filter(s=>s.isGardenBridgeLampStem);
      let maxStemYDiff=0,minStemLength=Infinity;
      for(const mesh of stemMeshes){
        const box=new THREE.Box3().setFromObject(mesh);
        const stem=stemSolids.find(s=>Math.abs(s.x-mesh.position.x)<.001&&
          Math.abs(s.z-mesh.position.z)<.001);
        if(!stem)throw Error('visible bridge lamp stem has no physical collider');
        maxStemYDiff=Math.max(maxStemYDiff,
          Math.abs(box.min.y-stem.minY),Math.abs(box.max.y-stem.maxY));
        minStemLength=Math.min(minStemLength,box.max.y-box.min.y);
      }
      const terrain=scene.children.find(m=>m.userData.scurryTerrainMesh);
      if(!terrain)throw Error('no actual rendered Garden lakebed');
      const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
      for(const mesh of meshes){
        const box=new THREE.Box3().setFromObject(mesh);
        const s=solids.find(p=>Math.abs(p.x-mesh.position.x)<.001&&
          Math.abs(p.z-mesh.position.z)<.001);
        if(!s)throw Error('unphysical granite bridge pier');
        maxYDiff=Math.max(maxYDiff,Math.abs(box.min.y-s.minY),Math.abs(box.max.y-s.maxY));
        maxXZDiff=Math.max(maxXZDiff,Math.abs(box.max.x-box.min.x-GARDEN_BRIDGE_PIER.width),
          Math.abs(box.max.z-box.min.z-GARDEN_BRIDGE_PIER.width));
        deepest=Math.min(deepest,box.min.y);
        ray.set(new THREE.Vector3(mesh.position.x,35,mesh.position.z),down);
        const bed=ray.intersectObject(terrain,false)[0];
        if(!bed)throw Error('pier has no lakebed to be rooted in');
        minLakebedEmbed=Math.min(minLakebedEmbed,bed.point.y-box.min.y);
      }
      return {meshes:meshes.length,solids:solids.length,
        stemMeshes:stemMeshes.length,stemSolids:stemSolids.length,
        maxStemYDiff,minStemLength,
        maxYDiff,maxXZDiff,deepest,minLakebedEmbed,
        pierRelativeHeight:GARDEN_BRIDGE_PIER.topAboveDeck,
        lampRelativeHeight:GARDEN_BRIDGE_PIER.lampAboveDeck};
    },
    surveyGardenBridge:()=>{
      scene.updateMatrixWorld(true);
      const meshes=[];
      scene.traverse(o=>{
        if(o.isMesh&&o.userData.scurryGardenBridgeSurface)meshes.push(o);
      });
      const supports=S.platformBoxes.filter(b=>b.isGardenBridgeSurface);
      if(meshes.length!==3||supports.length!==50)
        throw Error('Garden bridge meshes/supports not registered: '+meshes.length+'/'+supports.length);
      const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
      const origin=new THREE.Vector3();
      let count=0,maxAbsDiff=0,maxSolverDiff=0,worst=null;
      const b=GARDEN_BRIDGE;
      for(let ix=0;ix<75;ix++){
        const x=b.x-(b.halfLength+b.rampLength)+.15+
          ix*(2*(b.halfLength+b.rampLength)-.3)/74;
        for(const z of [-1.7,0,1.7]){
          const eligible=supports.filter(s=>x>=s.minX&&x<=s.maxX&&
            z>=s.minZ&&z<=s.maxZ);
          if(!eligible.length)throw Error('missing bridge collider at '+x+','+z);
          const declared=Math.max(...eligible.map(s=>boxSurfaceHeight(s,x)));
          const solver=walkSurface(x,z,declared,1.5,
            visibleGroundHeight(x,z),S.platforms,S.platformBoxes,S.platformSegments);
          origin.set(x,25,z);ray.set(origin,down);
          const hit=ray.intersectObjects(meshes,false)[0];
          if(!hit)throw Error('bridge has invisible registered ground at '+x+','+z);
          const diff=Math.abs(hit.point.y-declared);
          const solverDiff=Math.abs(solver-declared);
          if(diff>maxAbsDiff){maxAbsDiff=diff;worst={x,z,visual:hit.point.y,declared,solver};}
          maxSolverDiff=Math.max(maxSolverDiff,solverDiff);
          count++;
        }
      }
      return {count,meshes:meshes.length,supports:supports.length,
        maxAbsDiff,maxSolverDiff,worst};
    },
    // Global survey: an independent Three.js triangle raycast at hundreds
    // of park coordinates. Detect mismatches between visible-ground
    // physics and the actual mesh that could put feet inside polygons.
    surveyGroundTriangles: () => {
      const terrain=scene.children.find(o=>o.userData.scurryTerrainMesh);
      if(!terrain)throw new Error('missing park terrain mesh');
      const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
      const origin=new THREE.Vector3();
      let count=0,negative=0,min=Infinity,max=-Infinity;
      let worstLow=null,worstHigh=null;
      for(let iz=0;iz<=20;iz++)for(let ix=0;ix<=30;ix++){
        const x=-204+ix*408/30,z=-110+iz*220/20;
        origin.set(x,60,z);ray.set(origin,down);
        const hit=ray.intersectObject(terrain,false)[0];
        if(!hit)throw new Error('terrain triangle ray missed at '+x+','+z);
        const sampled=visibleGroundHeight(x,z);
        const gap=sampled-hit.point.y;
        if(gap<min){min=gap;worstLow={x,z,sampled,mesh:hit.point.y};}
        if(gap>max){max=gap;worstHigh={x,z,sampled,mesh:hit.point.y};}
        if(gap<-.015)negative++;
        count++;
      }
      return {count,negative,min,max,worstLow,worstHigh};
    },
    // Representative *actual registered* supports, not synthetic boxes.
    // Used to walk along canopy, Garden bridge and sloped fence rail tops.
    supportTargets: () => {
      const canopy=S.platforms.find(s=>s.y>5 && s.r>2 && S.trees.some(t=>
        Math.abs(t.x-s.x)<.001 && Math.abs(t.z-s.z)<.001));
      const bridge=S.platformBoxes.find(s=>s.isGardenBridgeSurface&&
        Number.isFinite(s.y0)&&Number.isFinite(s.y1)&&
        s.y0>3.1&&s.y1>3.1&&s.maxZ-s.minZ>4);
      const fence=S.platformSegments.find(s=>Number.isFinite(s.y0) &&
        Number.isFinite(s.y1) && Math.hypot(s.x1-s.x0,s.z1-s.z0)>1.4);
      if (!canopy || !bridge || !fence)throw new Error('missing real support registries');
      const dx=fence.x1-fence.x0,dz=fence.z1-fence.z0;
      return [
        {name:'registered canopy',x:canopy.x,y:canopy.y,z:canopy.z,yaw:0,steps:30},
        {name:'Garden bridge',x:(bridge.minX+bridge.maxX)/2,
          y:boxSurfaceHeight(bridge,(bridge.minX+bridge.maxX)/2),
          z:(bridge.minZ+bridge.maxZ)/2,yaw:-Math.PI/2,steps:55},
        {name:'graded iron top',x:(fence.x0+fence.x1)/2,
          z:(fence.z0+fence.z1)/2,y:(fence.y0+fence.y1)/2,
          yaw:Math.atan2(-dx,-dz),steps:15},
      ];
    },
    // Probe the *real* player controller at a synthetic isolated trunk:
    // an empty support registry here used to drop climbers to lawn level.
    // State is restored before releasing the JavaScript event loop.
    probeMissingCanopy: () => {
      const p=S.player;
      const saved={pos:p.pos.clone(),vel:p.vel.clone(),climbing:p.climbing,
        grounded:p.grounded,yaw:p.yaw,pitch:p.pitch,climbAngle:p.climbAngle,
        climbRegrab:p.climbRegrab,moving:p.moving,sprinting:p.sprinting};
      clearPlayerInput();
      const tree={x:3000,z:3000,trunkRadius:.4,gy:0,canopyY:8,trunkTop:8.3};
      try {
        p.pos.set(tree.x,7.4,tree.z+.62);
        p.vel.set(0,0,0);
        p.climbing=tree;p.climbAngle=0;p.grounded=false;
        updatePlayer(1/90,camera);
        return {feetY:p.pos.y,climbing:!!p.climbing,grounded:p.grounded};
      } finally {
        p.pos.copy(saved.pos);p.vel.copy(saved.vel);
        p.climbing=saved.climbing;p.grounded=saved.grounded;
        p.yaw=saved.yaw;p.pitch=saved.pitch;p.climbAngle=saved.climbAngle;
        p.climbRegrab=saved.climbRegrab;p.moving=saved.moving;
        p.sprinting=saved.sprinting;syncPlayerCamera(camera);
      }
    },
    // Diagnostic control is localhost-only. No public QA API is exposed.
    tryRelocation: () => S.fadeCatch(0, {
      pos: new THREE.Vector3(0, visibleGroundHeight(0, 0), 0),
      grounded:true, message:'QA relocation complete'
    }),
    finishSwanRide: qaFinishSwanRide,
    advanceSwanRide: qaAdvanceSwanRide,
    wildlife: () => (S.wildlifeActors||[]).map(a=>({id:a.index,kind:a.kind,underground:!!a.underground,
      x:a.x,y:a.y,z:a.z,visible:a.mesh.visible,friendly:a.friendly})),
    passersby: passerbyDebugState,
    mbta: mbtaDebugState,
    advanceMBTA: qaAdvanceMBTA,
    // Simulation time only, local-only test hook. Never present on live URL.
    setTime: (hour) => {
      if(!Number.isFinite(hour)||hour<0||hour>=24)throw new RangeError('0..24 hour');
      S.timeHours=hour;return hour;
    },
    population: () => ({
      hour: S.timeHours,
      bench: seatSlots.filter(s=>s.kind!=='blanket'&&s.occupant?.stage==='sitting').length,
      picnics: S.blankets.filter(x=>x.mesh?.visible).length,
      dogs: (S.dogPositions||[]).filter(x=>x.mesh?.visible).length,
      nightWorker: !!S.nightWorker?.visible,
      burrowResidents:(S.wildlifeActors||[]).filter(x=>x.underground&&x.mesh.visible).length,
    }),
    seats: () => seatSlots.map(({ id, x, y, z, rotY, kind, venue, occupant }) => ({
      id, x, y, z, rotY, kind, venue, stage: occupant === S.player ? 'perched' : occupant?.stage ?? null,
    })),
    interactions: () => S.interactables.map(it => ({
      x: it.x, y: it.y, z: it.z, r: it.r, label: it.label(),
    })).filter(it => typeof it.label === 'string'),
    place: (x, y, z, yaw = undefined) => {
      if (![x,y,z].every(Number.isFinite) ||
          (yaw !== undefined && !Number.isFinite(yaw)))
        throw new TypeError('finite feet coordinates required');
      const p = S.player;
      clearPlayerInput();
      leavePerch(p);
      p.pos.set(x,y,z); p.vel.set(0,0,0);
      if (yaw !== undefined) p.yaw=yaw;
      p.climbing = null; p.grounded = true; p.climbRegrab = 0;
      syncPlayerCamera(camera);
      scanInteractions();
    },
    suspend: suspendGame,
  });
  // Low-cost software WebGL for the real play loop, not just screenshot mode.
  if (Q.has('lowq') && !S.debugShot) {
    S.lowQ = true;
    renderer.setPixelRatio(0.55);
    setSunShadows(false);
    if (S.grassTufts) for (const t of S.grassTufts) t.count = Math.floor(S.grassTuftCount * 0.25);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Opt-in field telemetry: ?diag=1. Ordinary play pays no history cost.
const diagHud = Q.has('diag') ? document.createElement('pre') : null;
const diagRecorder = diagHud ? createContactRecorder(180) : null;
if (sweepLocal) {
  window.__scurryCollisionSweep = createCollisionSweep({
    player:S.player, scene, place:window.__scurryQA.place,
    diag:() => diagRecorder.snapshot(),
    step(dt, observe) {
      updatePlayer(dt,camera,observe);
      updateFenway(dt); updateGarden(dt); updateCityHall(dt); updateEsplanade(dt);
      updateDiagnostics(dt,dt);
    },
  });
}
if (diagHud) {
  diagHud.id = 'scurry-diag';
  diagHud.style.cssText = 'position:fixed;z-index:9;left:calc(8px + env(safe-area-inset-left));top:calc(95px + env(safe-area-inset-top));margin:0;padding:8px 10px;border:1px solid #ffffff60;border-radius:6px;background:#09100ce8;color:#eaffca;font:11px/1.4 ui-monospace,monospace;pointer-events:none;white-space:pre;max-width:80vw';
  document.body.appendChild(diagHud);
  const copy=document.createElement('button');
  copy.type='button'; copy.id='scurry-diag-copy';
  copy.textContent='COPY WALK TRACE';
  copy.setAttribute('aria-label','Copy recent squirrel collision coordinates');
  copy.style.cssText='position:fixed;z-index:10;left:calc(8px + env(safe-area-inset-left));top:calc(225px + env(safe-area-inset-top));border:1px solid #a4c790;background:#183022;color:#eaffca;border-radius:5px;padding:8px 10px;font:700 11px ui-monospace,monospace;cursor:pointer;touch-action:manipulation';
  copy.addEventListener('click',async()=>{
    const report={game:'SCURRY',build:document.querySelector('meta[name="scurry-version"]')?.content,
      captured:new Date().toISOString(),device:navigator.userAgent,...diagRecorder.snapshot()};
    const content=JSON.stringify(report,null,2);
    try{
      if(!navigator.clipboard?.writeText)throw new Error('clipboard not permitted');
      await navigator.clipboard.writeText(content);
      copy.textContent='COPIED ✓';
    }catch(_){
      window.prompt('Copy your recent SCURRY collision trace:',content);
      copy.textContent='COPY WALK TRACE';
    }
  });
  document.body.appendChild(copy);
}
let diagElapsed = 0;
function updateDiagnostics(dt, rawFrameDt) {
  if (!diagHud || !S.started) return;
  diagElapsed += dt;
  if (diagElapsed < 0.16) return; // 6 updates/sec, not per render frame
  diagElapsed = 0;
  const P = S.player, v = P.vel, pos = P.pos;
  const realm = P.inHollow ? 'hollow' : P.inBurrow ? 'burrow' : P.inFenway ? 'fenway' :
    P.inGarden ? 'garden' : P.inCityHall ? 'cityhall' : P.inEsplanade ? 'esplanade' :
    P.inMBTA ? 'mbta' : 'park';
  const sample = S.realmGround[realm];
  const ground = realm === 'park' ? visibleGroundHeight(pos.x, pos.z) :
    (sample ? sample(pos.x, pos.z, pos.y+.015) : 0);
  diagRecorder.record({t:performance.now(),x:pos.x,y:pos.y,z:pos.z,
    ground,grounded:P.grounded,climbing:!!P.climbing,realm,vy:v.y,
    fps:1/Math.max(rawFrameDt,.001)});
  const summary=diagRecorder.snapshot();
  diagHud.textContent = `SCURRY DIAG | ${realm}\nfeet: ${pos.x.toFixed(2)} / ${pos.y.toFixed(2)} / ${pos.z.toFixed(2)}\nground: ${ground.toFixed(2)} | gap: ${(pos.y-ground).toFixed(2)}\n${P.climbing ? 'CLIMBING' : P.grounded ? 'GROUNDED' : 'AIRBORNE'} | vy: ${v.y.toFixed(2)}\nFPS: ${Math.round(1/Math.max(rawFrameDt,.001))} | EMA: ${Math.round(mobileQuality.fpsEma)} | quality: ${mobileQuality.tier} | touch: ${S.isTouch}\nTRACE ${summary.total} | min gap ${summary.minimumGap ?? '—'}m | penetration samples ${summary.penetrations}`;
}

// ---------- the loop ----------
const clock = new THREE.Clock();
// Sustained real-device FPS determines quality, not the physics-capped dt.
// Independent downgrade/recovery windows avoid permanent visual degradation.
const mobileQuality = createMobileQualityState();
let appliedQualityTier = 0;
function perfLadder(rawFrameDt) {
  if (!S.isTouch || S.debugShot || S.lowQ || !S.started || S.paused) return;
  const tier = advanceMobileQuality(mobileQuality, rawFrameDt);
  if (tier === appliedQualityTier) return;
  appliedQualityTier = tier;
  const pixelRatio = Math.min(window.devicePixelRatio, tier === 0 ? 1.5
    : tier === 1 ? 1.25 : tier === 3 && appleTouch ? 1 : 1.1);
  renderer.setPixelRatio(pixelRatio);
  // Restore shadows and foliage as sustained performance recovers.
  setSunShadows(tier < 3);
  if (S.grassTufts) for (const t of S.grassTufts)
    t.count = tier === 3 ? Math.floor(S.grassTuftCount * 0.45) : S.grassTuftCount;
}
function warnings() {
  if (S.player.inHollow || S.player.inBurrow || S.player.inFenway || S.player.inGarden || S.player.inCityHall || S.player.inEsplanade || S.player.inMBTA) return '';
  if (S.ranger && S.ranger.state === 'chase') return '! THE RANGER IS AFTER YOU - CLIMB SOMETHING !';
  if (S.rangerAlert > 0) return 'Spotted at the picnic. Watch for the ranger.';
  if (S.gooseWarn > 0) return '! THE GEESE ARE OBJECTING - WAIT, BRIBE THEM, OR GO AROUND !';
  if (S.hawkFlash > 0) return '! HAWK DUA HAS YOU MARKED - GET UNDER COVER !';
  if (S.spottedFlash > 0) return '! A DOG HAS YOUR SCENT !';
  if (nearestDogThreatDist() < 7) return 'an off-leash dog is eyeing you...';
  return '';
}

let lastIdleRender = -Infinity, titleFrame = 0;
function loop() {
  requestAnimationFrame(loop);
  const rawFrameDt = clock.getDelta();
  if (sweepLocal && window.__scurryCollisionSweep.active()) return;
  const dt = Math.min(0.05, rawFrameDt); // cap simulation step, NOT diagnostic FPS
  const running = S.started && !S.paused && !isParkMapOpen();
  if (running) {
    perfLadder(rawFrameDt);
    advanceRelocation(S,dt);
    if (S.spottedFlash > 0) S.spottedFlash -= dt;
    if (S.hawkFlash > 0) S.hawkFlash -= dt;
    updateDaycycle(dt, S.lowQ || appliedQualityTier >= 3);
    if (!S.relocating) updatePlayer(dt, camera);
    updateHumans(dt);
    updateFood(dt);
    if (!S.debugShot && !S.relocating) {
      updateDogs(dt); updateRanger(dt); updateHawk(dt);
    } // no second catch during fade; frozen in screenshot mode
    carryNet(dt);
    updateHollow(dt);
    updateBurrows(dt);
    updateSwanRide(dt);
    updateFenway(dt);
    updateFenwayHood(dt);
    updateGarden(dt);
    updateCityHall(dt);
    updateEsplanade(dt);
    updateMBTA(dt);
    updateGeese(dt);   // not frozen in shot mode: the bridge tableau is the warn pose
    updateCrows(dt);   // not frozen either: the crow tableau poses itself (see crows.js)
    updateWildlife(dt);
    updateCanopy(dt);
    updateDiscoveries(dt);
    updateDeeds(discoveryProgress());
    updateWinter(dt, S.lowQ || appliedQualityTier >= 3);
    updateMusic(audioOutput(), S.settings.music, S.player.inBurrow || S.player.inMBTA ? 'under' : ambienceProfile(S.timeHours), S.snowLevel > .3);
    // Realm clamps, catches, and portals may move the feet after physics.
    syncPlayerCamera(camera);
    scanInteractions();
    updateFirstForage(!!currentF);
    updateHUD(currentE?.label, currentF?.label, warnings(), dt);
    updateDiagnostics(dt, rawFrameDt);
  }
  updateParkMap(dt);
  // Title/pause overlays are CSS, while the underlying 3D world is static.
  // Keep a modest 4fps backdrop refresh instead of burning full GPU power
  // behind a pause screen on iOS. Resume returns to full-rate instantly.
  if (!S.started && titleIsMoving()) {
    updateTitle(dt, camera);
    updateDaycycle(0, S.lowQ); // the clock waits for Play; boats and water don't
    // The title drifts slowly, so its shadows need redrawing only now and then.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = titleFrame++ % 6 === 0;
    updateHumans(dt);
    carryNet(dt);
    updateGeese(dt);
  }
  if (shotLoading) { /* loading for a posed screenshot */ }
  else if (running || (!S.started && titleIsMoving())) renderer.render(scene, camera);
  else if (performance.now() - lastIdleRender >= 250) {
    renderer.render(scene, camera);
    lastIdleRender = performance.now();
  }
  advanceParkModelWork(renderer, scene, camera, S.isTouch);
}
if (!S.started) {
  openTitle(camera);
  updateDaycycle(0, true); // light the first frame; reflections bake once the park has loaded
  // The QA browser renders in software; a moving backdrop would only slow it.
  if (!qaLocal) whenModelsSettled().then(() => { if (!S.started) rollTitle(); });
}
loop();
playButton.disabled = false;
document.getElementById('boot-status').textContent = '';

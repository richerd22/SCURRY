// SCURRY - day cycle: golden hour -> dusk -> night -> dawn, on a slow loop.
// Drives the sun (shadow camera follows the squirrel), sky gradient + sun
// disc, layered fog ranges, a PMREM environment rebuilt per phase (that's
// what makes the wet paths and ponds shine), lamp glow + ground pools,
// city windows, the State House windows, clouds, and water shimmer.

import * as THREE from 'three';
import { S, MAP } from '../state.js';
import { swanPedalPose } from '../world/swan-passengers.js';
import { swanDriftPose } from '../world/swan-fleet.js';
const boatPose = {};
import { lagoonContains } from '../world/garden-lagoon-layout.js';
import { dayGrade } from './daycycle-grade.js';
import { postLampLevel } from '../world/post-lamps.js';
import { waterClock, waterBank } from '../world/world.js';

const DAY_LENGTH = 780; // seconds per full day (13 min) - a long golden evening

const cA = new THREE.Color(), cB = new THREE.Color();
function lerpKeyColor(out, a, b, t, idx) {
  cA.setHex(a[idx]); cB.setHex(b[idx]);
  out.copy(cA).lerp(cB, t);
}
function lerpKeyNum(a, b, t, idx) { return a[idx] + (b[idx] - a[idx]) * t; }

let sun, hemi;
let pmrem = null, envScene = null, envSkyMat = null, envSun = null, envRT = null, lastEnvBucket = -99;
let envGndMat = null;
// grade temps (module-scope, reused - no per-frame allocation)
const hemiMid = new THREE.Color();
// water-volume temps (v0.6.28): the two wadeable bodies + their plane
// heights (world.js builds the meshes at these y), the murk colour,
// the eased submersion factor, and the tint element (built lazily).
const WATER_BODIES = [[MAP.lagoon, 0.02], [MAP.frogPond, 0.06]];
const SUBMERGE_FOG = new THREE.Color(0x14424e);
let submergeK = 0;
let waterTintEl = null;
const envGrass = new THREE.Color(0x4d7c3a);
const lampWarm = new THREE.Color(0xff9a4d);
const white = new THREE.Color(0xffffff);
const moonDir = new THREE.Vector3(-0.27, 0.73, -0.63).normalize();
const skySunDir = new THREE.Vector3();
const grade = {};
const nightSkyFill = new THREE.Color(0x8194ba);
const nightGroundFill = new THREE.Color(0x4e605e);
const pondNightSheen = new THREE.Color(0x587385);

export function initDaycycle(scene) {
  sun = new THREE.DirectionalLight(0xffc98a, 1.3);
  sun.castShadow = true;
  const shadowPx = S.isTouch ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowPx, shadowPx);
  // tight shadow box that follows the player = crisp shadows at squirrel scale
  const SB = S.isTouch ? 62 : 78;
  sun.shadow.camera.left = -SB; sun.shadow.camera.right = SB;
  sun.shadow.camera.top = SB; sun.shadow.camera.bottom = -SB;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 700;
  sun.shadow.bias = -0.0006;
  scene.add(sun); scene.add(sun.target);
  hemi = new THREE.HemisphereLight(0xbdd3e8, 0x66744c, 0.6);
  scene.add(hemi);
  scene.fog = new THREE.Fog(0xc2a88e, 70, 440);

  // PMREM environment: a miniature sky-only scene, rebaked when the phase
  // segment changes. scene.environment is what reflects in water/wet paths.
  if (S.renderer) {
    pmrem = new THREE.PMREMGenerator(S.renderer);
    envScene = new THREE.Scene();
    envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x38649e) }, mid: { value: new THREE.Color(0xf2b879) }, bot: { value: new THREE.Color(0x584a38) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;' +
        'void main(){ float h = normalize(vP).y; vec3 c = h > 0.05 ? mix(mid, top, smoothstep(0.05, 0.6, h)) : mix(bot, mid, smoothstep(-0.4, 0.05, h)); gl_FragColor = vec4(c, 1.0); }',
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 16, 12), envSkyMat);
    envScene.add(dome);
    envSun = new THREE.Mesh(new THREE.SphereGeometry(9, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc98a }));
    envScene.add(envSun);
    envGndMat = new THREE.MeshBasicMaterial({ color: 0x4d7c3a });
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(95, 24), envGndMat);
    gnd.rotation.x = -Math.PI / 2; gnd.position.y = -4;
    envScene.add(gnd);
  }
}

function rebakeEnv(bucket, a, b, t, sunDirV) {
  if (!pmrem || bucket === lastEnvBucket) return;
  lastEnvBucket = bucket;
  lerpKeyColor(envSkyMat.uniforms.top.value, a, b, t, 3);
  envSkyMat.uniforms.top.value.multiplyScalar(1.1);
  lerpKeyColor(envSkyMat.uniforms.mid.value, a, b, t, 4);
  // horizon band carries the reflections (water, wet paths graze it), so it
  // bakes hot - this is what stops the ponds reading black at dusk
  envSkyMat.uniforms.mid.value.multiplyScalar(1.35);
  // below-horizon band follows the keyed horizon colour instead of a fixed
  // dark brown, so steep-angle reflections stay warm too
  lerpKeyColor(envSkyMat.uniforms.bot.value, a, b, t, 5);
  envSkyMat.uniforms.bot.value.multiplyScalar(0.85);
  // env ground disc: grass warmed by the horizon, scaled by sun strength -
  // the bounce half of the envmap, previously a fixed dark green
  if (envGndMat) {
    envGndMat.color.copy(envGrass).lerp(envSkyMat.uniforms.mid.value, 0.35)
      .multiplyScalar(0.75 + lerpKeyNum(a, b, t, 2) * 0.4);
  }
  lerpKeyColor(envSun.material.color, a, b, t, 1);
  envSun.material.color.multiplyScalar(0.6 + 1.6 * grade.day);
  envSun.position.copy(sunDirV).multiplyScalar(82);
  const rt = pmrem.fromScene(envScene, 0.035);
  if (envRT) envRT.dispose();
  envRT = rt;
  if (S.scene) S.scene.environment = rt.texture;
}

const sunDirV = new THREE.Vector3();

// perf ladder hooks (mobile auto-drop + shot-mode lowq)
export function setSunShadows(on) { if (sun) sun.castShadow = !!on; }
export function updateDaycycle(dt, reducedFx) {
  if (!S.debugShot) S.timeHours = (S.timeHours + dt * 24 / DAY_LENGTH) % 24;
  const {a, b, t, segment, day, sunX, sunY, sunZ, sunDisc, warmHaze, stars} = dayGrade(S.timeHours, grade);
  S.daylight = day;
  skySunDir.set(sunX, sunY, sunZ).normalize();
  sunDirV.set(sunX, Math.max(0.13, sunY), sunZ).normalize().lerp(moonDir, 1 - day).normalize();

  // the shadow camera rides with the squirrel (snapped to a 4m grid)
  const P = S.sunFocus || S.player && S.player.pos;
  const cx = P ? Math.round(P.x / 4) * 4 : 0, cz = P ? Math.round(P.z / 4) * 4 : 0;
  sun.position.set(cx + sunDirV.x * 300, sunDirV.y * 300, cz + sunDirV.z * 300);
  sun.target.position.set(cx, 0, cz);
  lerpKeyColor(sun.color, a, b, t, 1);
  sun.intensity = lerpKeyNum(a, b, t, 2);
  hemi.intensity = lerpKeyNum(a, b, t, 7);
  lerpKeyColor(hemi.color, a, b, t, 3);
  lerpKeyColor(hemiMid, a, b, t, 4);
  hemi.color.lerp(hemiMid, 0.52).lerp(white, 0.12 + 0.12 * day);
  lerpKeyColor(hemi.groundColor, a, b, t, 11);
  if (S.renderer) S.renderer.toneMappingExposure = lerpKeyNum(a, b, t, 12);

  if (S.skyMat) {
    const u = S.skyMat.uniforms;
    lerpKeyColor(u.top.value, a, b, t, 3);
    lerpKeyColor(u.mid.value, a, b, t, 4);
    lerpKeyColor(u.bot.value, a, b, t, 5);
    lerpKeyColor(u.haze.value, a, b, t, 6);
    lerpKeyColor(u.sunTint.value, a, b, t, 1);
    u.sunDir.value.copy(skySunDir);
    u.moonDir.value.copy(moonDir);
    u.sunAmt.value = sunDisc;
    u.warmHaze.value = warmHaze;
    u.moonAmt.value = stars;
  }
  if (!reducedFx) rebakeEnv(segment, a, b, t, sunDirV);

  if (S.scene && S.scene.fog) {
    lerpKeyColor(S.scene.fog.color, a, b, t, 6);
    S.scene.fog.near = lerpKeyNum(a, b, t, 9);
    S.scene.fog.far = lerpKeyNum(a, b, t, 10);
  }
  const lamp = lerpKeyNum(a, b, t, 8);
  S.lampFactor = lamp; // shared so far-flung places (Fenway) can burn their own lamps
  const nightFill = THREE.MathUtils.smoothstep(lamp, 0.55, 1);
  hemi.color.lerp(nightSkyFill, nightFill * 0.48);
  hemi.groundColor.lerp(nightGroundFill, nightFill);
  hemi.intensity += 0.08 * nightFill;
  postLampLevel.value = lamp * 1.15;
  // water grade: a faint emissive sheen keyed to the horizon colour, warmed
  // toward cool night water as the lamps come up. The PMREM reflection does the
  // sky; this guarantees the pond/lagoon never reads as a black mirror at
  // dusk/night and picks up a lamp glint after dark.
  // A bright noon horizon at dusk's gain turns the lagoon to milk, so the
  // gain comes down as the sky comes up.
  const skyLight = hemiMid.r * .2126 + hemiMid.g * .7152 + hemiMid.b * .0722;
  const glow = Math.min(1, warmHaze * 1.7); // golden hour lights the whole pond
  const reflection = THREE.MathUtils.lerp(Math.min(2.3, .5 / Math.max(.05, skyLight)), 2, glow);
  waterBank.set(.2 + .55 * glow, .33 + .32 * glow, .27 + .38 * glow);
  // Slow devices never bake a reflection map; their water takes the horizon
  // colour directly instead of going black.
  const plainSky = S.scene?.environment ? 0 : .36 * (1 - lamp);
  if (S.waterMat) {
    // Moonlit blue with only a trace of lamp warmth: more turned the whole
    // lagoon orange at midnight.
    S.waterMat.emissive.copy(hemiMid).lerp(pondNightSheen, lamp * .75).lerp(lampWarm, lamp * .05);
    S.waterMat.emissiveIntensity = 0.22 + lamp * 0.06 + plainSky;
    S.waterMat.envMapIntensity = reflection - lamp * .8 * reflection / 2.3;
  }
  if (S.frogPondMat) {
    const pond = S.frogPondMat;
    pond.emissive.copy(hemiMid).lerp(pondNightSheen, lamp);
    pond.emissiveIntensity = 0.22 - lamp * 0.13 + plainSky;
    pond.envMapIntensity = reflection - lamp * 1.25 * reflection / 2.3;
    pond.opacity = 0.93 + lamp * 0.055;
  }
  // grass tuft floor (v0.6.1): at low sun the tuft cards' unlit faces went
  // black against the lawn. Their emissive (textured by the blade map, set
  // in trees.js) rides the same horizon colour as the water sheen, warmed
  // by the lamps after dark - a floor, not a glow: 0.3 keeps midday
  // unchanged to the eye while golden hour keeps its blade detail.
  if (S.tuftMat) {
    S.tuftMat.emissive.copy(hemiMid).lerp(lampWarm, lamp * 0.35);
    S.tuftMat.emissiveIntensity = 0.3;
  }
  for (const L of S.lamps) {
    L.sprite.visible = lamp > .003;
    L.sprite.material.opacity = lamp * 0.73;
    L.bulbMat.emissiveIntensity = lamp * 2.6;
    if (L.light) L.light.intensity = lamp * 19;
  }
  if (S.starMat) S.starMat.opacity = stars * 0.88;
  if (S.cityMats) for (const m of S.cityMats) m.emissiveIntensity = 0.05 + lamp * 1.25;
  if (S.stateHouseMat) S.stateHouseMat.emissiveIntensity = lamp * 1.5;
  // clouds: tint with the sky, darken at night, drift
  if (S.cloudMat && S.skyMat) {
    S.cloudMat.color.copy(hemiMid).lerp(white, 0.06 + 0.57 * day);
    S.cloudMat.opacity = 0.2 + 0.32 * day;
  }
  if (S.clouds) for (const c of S.clouds) {
    c.sp.position.x += c.speed * dt;
    if (c.sp.position.x > 820) c.sp.position.x = -820;
  }
  // boats bob, water shimmers; swan boats also drift their lagoon loops
  const now = performance.now() / 1000;
  if (S.boats) for (const boat of S.boats) {
    const d = boat.userData.drift;
    if (d) {
      const at = swanDriftPose(d, now, boatPose);
      boat.position.x = at.x; boat.position.z = at.z; boat.rotation.y = at.yaw;
    }
    boat.position.y = 0.05 + Math.sin(now * 0.7 + boat.userData.bobPhase) * 0.05;
    boat.rotation.z = Math.sin(now * 0.5 + boat.userData.bobPhase) * 0.012;
    const feet=boat.userData.operator?.userData.pedalFeet;
    if(feet?.length===2){
      // Pure absolute-time crank, opposite phases; no frame-rate drift,
      // no per-frame allocations, and the Stern swan conceals the wheel.
      const seconds=now+boat.userData.bobPhase/2.6;
      swanPedalPose(seconds,0,feet[0].position);
      swanPedalPose(seconds,1,feet[1].position);
    }
  }
  // fountain falls (v0.6.28): scroll the ONE flow texture. On the fall
  // cylinders uv.y runs 0 at the bottom to 1 at the rim, so a growing
  // offset walks every streak DOWN the fall. Offset only - the geometry
  // never moves.
  if (S.fountainFlowTex) S.fountainFlowTex.offset.y = (now * 0.85) % 1;
  // fountain foam (v0.6.31): the rings where the falls land breathe.
  // Two slow incommensurate sines on the ONE foam material's opacity
  // (registered in landmarks.js) - the foam brightens and settles
  // like churn under the animated falls instead of sitting as a
  // static decal. Amplitude kept small: a pulse, not a blink.
  if (S.fountainFoamMat) {
    const fp = 0.5 + 0.5 * Math.sin(now * 2.3) * Math.sin(now * 0.77 + 1.3);
    S.fountainFoamMat.opacity = 0.33 + 0.15 * fp;
  }
  // pond surface (v0.6.31): the water's roughness breathes a hair
  // (0.13 +- 0.018 on a ~9 s beat) - the sky reflection's lobe
  // widens and tightens almost imperceptibly, which in motion
  // reads as a live surface instead of a fixed mirror. Deliberately
  // NOT a texture scroll: the water discs' UVs are radial, so an
  // offset would swirl the surface like a drain, and a world-space
  // detail map would have to ride the shared material into every
  // destination's water too. Value-only, like the foam.
  const waterRoughness = 0.13 + 0.018 * Math.sin(now * 0.7) * Math.sin(now * 0.23 + 0.8);
  waterClock.value = now % 3600;
  if (S.waterMat) S.waterMat.roughness = waterRoughness;
  if (S.frogPondMat) S.frogPondMat.roughness = waterRoughness;
  // water volume (v0.6.28): when the eye dips under a pond/lagoon plane,
  // lay the murk on - fog pulled in and re-tealed, plus a flat tint
  // (z 2: over the canvas, under the HUD). Eased both ways so wading
  // the shoreline doesn't strobe. The surface itself is double-sided
  // (world.js), so from inside you see its underside, not through it.
  {
    const P = S.player;
    const eyeY = P.pos.y + 0.25;
    let under = 0;
    // destination zones (v0.6.30: the Esplanade's Charles River)
    // register their own water bodies in S.waterBodiesExtra -
    // same [ellipse, planeY] shape as WATER_BODIES.
    const bodies = S.waterBodiesExtra && S.waterBodiesExtra.length
      ? WATER_BODIES.concat(S.waterBodiesExtra) : WATER_BODIES;
    for (const [e, wy] of bodies) {
      const dx = (P.pos.x - e.x) / e.rx, dz = (P.pos.z - e.z) / e.rz;
      const wet=e===MAP.lagoon?lagoonContains(P.pos.x,P.pos.z):dx*dx+dz*dz<1;
      if(wet&&eyeY<wy){under=1;break;}
    }
    submergeK += ((under ? 1 : 0) - submergeK) * Math.min(1, dt * 6);
    if (submergeK < 0.004) submergeK = under ? submergeK : 0;
    if (S.scene && S.scene.fog) {
      if (submergeK > 0) {
        S.scene.fog.color.lerp(SUBMERGE_FOG, submergeK);
        S.scene.fog.near += (1.2 - S.scene.fog.near) * submergeK;
        S.scene.fog.far += (30 - S.scene.fog.far) * submergeK;
      }
      if (!waterTintEl) {
        waterTintEl = document.createElement('div');
        waterTintEl.style.cssText = 'position:fixed;inset:0;background:#0d3742;opacity:0;pointer-events:none;z-index:2;';
        document.body.appendChild(waterTintEl);
      }
      waterTintEl.style.opacity = (submergeK * 0.3).toFixed(3);
    }
  }
  return lamp;
}

export function phaseName(h) {
  if (h < 5) return 'deep night';
  if (h < 6.5) return 'dawn';
  if (h < 11) return 'morning';
  if (h < 14) return 'midday';
  if (h < 17) return 'afternoon';
  if (h < 18.8) return 'golden hour';
  if (h < 19.8) return 'dusk';
  return 'night';
}
export function clockString(h) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

# Sound and day-cycle pass · v0.7.20

This is finishing-round step 5. Routes, terrain support, controls, destinations and catch outcomes are unchanged. No reference code, media or assets were copied; all added sound is synthesized locally, and the images below are game captures.

## Reference → SCURRY

I inspected the public [Grand Theft Allston](https://gta7.sebland.com/) page and its shipped game bundle. Its depth comes in part from shading distant surfaces toward the atmosphere while grading exposure separately, position-aware sound with smoothed gain/filter moves, and distinct camera and interface treatment (damped lens changes and high-contrast, safe-area HUD panels). Its Play button unlocks Web Audio inside the input gesture. SCURRY applies those techniques at park scale: keyed ground/sky/fog colors, a cheap horizon band tinted toward the fog, listener-relative stereo instead of a full 3D audio graph, less camera sway on touch, and a readable clock backing. The first-person view, existing sprint lens, HUD controls, and the player-gesture audio start stay intact.

## Where to tune

**Listening position** is sampled by `sampleAudioZones()` in `js/systems/audio-zones.js`. Lagoon volume eases out over 32 m from the authored shoreline and falls off with height; nearby land hears it from the direction of the lagoon. Street noise follows the nearest edge of the Common or Garden and rolls off inward over 42 m. The T uses the actual station entrance coordinates, with a 40 m surface falloff and a separate louder underground mix. Hollow and burrow flags cut outdoor beds; far destination realms retain wind and clock wildlife but do not inherit Common/Garden emitters.

**Mix and cues** live in `js/systems/audio.js`. Five filters share one short mono noise loop; the three directional beds use smoothed stereo pans (centered if stereo panning is unavailable). Tune gusts/ripples, train pass length/spacing, and layer gains in `mixLandscape()`; tune bird/cricket voices and intervals in `playAmbience()`/`ambienceDelay()`. Enclosed spaces enable a low-pass and one low-level reflection on effects. `sfx.land()` uses a low impact and a leaf/earth transient on dry support, filtered water and spray on submerged support; `moveSubstep()` chooses the material without changing the support solver. The existing saved mute controls the 0.5 master gain and tears down the bed timer/source; pausing also suspends the existing browser audio context. The lowest adaptive tier and `lowq=1` use slower mixer sampling and a lighter reflection.

**Light** is keyed in `js/systems/daycycle-grade.js`. The table columns are also annotated in the file; colors are sRGB hex values converted to linear before RGB blending. The curve eases through the following representative grades; the live clock runs one day per 13 minutes.

| Hour | Look | Lamp factor | Fog near → far |
| --- | --- | ---: | ---: |
| 06:06 | Rose ground haze, low eastern sun | .50 | 31 → 330 m |
| 09:00 | Pale horizon and warmer ground bounce | 0 | 75 → 535 m |
| 12:00 | Highest sun, clean blue sky, longest sight line | 0 | 89 → 630 m |
| 17:36 | Warm western scattering, cool upper sky | 0 | 58 → 435 m |
| 19:24 | Violet blue hour, short sight line, warm lamp pools | .88 | 27 → 280 m |
| 00:00 | Cool moon and stars, warm windows and path lights | 1 | 24 → 245 m |

`js/systems/daycycle.js` applies the fill, exposure, sun-to-moon handoff, fog, cloud tint, water sheen, lamp response and reflection refresh. `js/world/world.js` shades the dome in one draw with no post-processing. The lowest mobile tier and `lowq=1` skip the reflection-map rebake and lamp cones, while retaining light, fog, sky, and the lamp pools. The under-water tint and fog still override the grade at the waterline. The lamp factor continues to feed the existing destination lighting.

## Matched views

Same Public Garden shore pose, same 1.1 m inspection eye (not the game camera), and the same low-quality settings on both builds. Desktop is 1024×720; emulated touch is 390×844 with touch input and UI enabled. Baseline was captured from PR #47 at `dd3e9cf`; after captures are from the sound/day-cycle commit rebased onto `7943295` (the base advanced with distinct Park Street headhouse/diagnostics changes). The old shot clock advanced during each capture; the new shot clock is pinned. Minor clock-label differences in the paired views are expected.

| Phase | Desktop before / after | Emulated touch before / after |
| --- | --- | --- |
| Dawn | [Before](sound-daycycle/before-desktop-dawn.jpg) · [After](sound-daycycle/after-desktop-dawn.jpg) | [Before](sound-daycycle/before-touch-dawn.jpg) · [After](sound-daycycle/after-touch-dawn.jpg) |
| Morning | [Before](sound-daycycle/before-desktop-morning.jpg) · [After](sound-daycycle/after-desktop-morning.jpg) | [Before](sound-daycycle/before-touch-morning.jpg) · [After](sound-daycycle/after-touch-morning.jpg) |
| Noon | [Before](sound-daycycle/before-desktop-noon.jpg) · [After](sound-daycycle/after-desktop-noon.jpg) | [Before](sound-daycycle/before-touch-noon.jpg) · [After](sound-daycycle/after-touch-noon.jpg) |
| Golden hour | [Before](sound-daycycle/before-desktop-golden.jpg) · [After](sound-daycycle/after-desktop-golden.jpg) | [Before](sound-daycycle/before-touch-golden.jpg) · [After](sound-daycycle/after-touch-golden.jpg) |
| Dusk | [Before](sound-daycycle/before-desktop-dusk.jpg) · [After](sound-daycycle/after-desktop-dusk.jpg) | [Before](sound-daycycle/before-touch-dusk.jpg) · [After](sound-daycycle/after-touch-dusk.jpg) |
| Midnight | [Before](sound-daycycle/before-desktop-midnight.jpg) · [After](sound-daycycle/after-desktop-midnight.jpg) | [Before](sound-daycycle/before-touch-midnight.jpg) · [After](sound-daycycle/after-touch-midnight.jpg) |

To reproduce a frame: serve the repository with `python3 -m http.server 8000`, then open `/?shot=garden&eye=1.1&lowq=1&t=6.1` (append `&touch=1` for the mobile viewport). Use hours `6.1, 9, 12, 17.6, 19.3, 0` for the table and wait for `window.__scurryReady` before capturing.

## Verification

- `node --test tests/*.mjs`: 231 passed, 0 failed. The new assertions cover phase distinctness and wrap continuity, lamp and fog curves, and acoustic zone gain/pan isolation.
- `SCURRY_TEST_MODE=gameplay node harness/browser-smoke.mjs`: desktop walk/jump, pause and destination return routes passed; emulated touch joystick, dual-touch jump, look, sprint and ACT portal passed.
- `SCURRY_TEST_MODE=visuals node harness/browser-smoke.mjs`: all 13 desktop/touch cases passed, including TD Garden's offline fallback.
- The gameplay smoke terrain parity gate sampled 651 rendered terrain points, with no penetration beyond tolerance: minimum gap −0.0000022 m, maximum gap +0.0662 m.
- `node harness/collision-sweep.mjs`: 164 legs on the updated PR #47 harness, with zero incomplete legs, penetrations, snags, or falls through the world.
- JS syntax, version/touch/Safari contracts, model stats and asset audit passed. The asset audit reported 12 existing source reviews and zero errors; this change adds no asset packages.
- Chromium Web Audio graph probe: a real play gesture unlocked the context; turning changed the lagoon pan sign; selecting the burrow zone faded the shore, added enclosure noise and enabled the echo; dry and wet impacts created distinct voices; pause, resume and mute were applied.
- Emulated touch/SwiftShader checks are not native iPhone testing, a frame-rate benchmark, or a substitute for a listening pass on hardware.

PR #47 merged into `main` during verification. The branch was rebased onto merge commit `996723d`, whose base tree is identical to `7943295`; the tested runtime files are byte-identical after the rebase.

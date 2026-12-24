# SCURRY handoff

[Play live](https://scurry.cold.fyi/) · [Repository](https://github.com/richerd22/SCURRY) · [Player controls](../README.md#controls) · [Historical archive](archive/README.md)

SCURRY is a first-person squirrel game in Boston Common and the Public Garden, with a playable tunnel network, transit vignette and four destination realms. This is a static site, not a packaged app: serve the checkout over HTTP, no bundling or dependency install for the game. `index.html` maps Three.js and its addons to the checked-in **0.160.0** copies in `lib/three/`; fonts are in `lib/fonts/`. Nothing needed to play comes from another host. GitHub Pages serves `main` at the root of **scurry.cold.fyi**. **v0.9.0** combines the former open stack (#29, #30, #32–#46) with the grounding and loading fixes from #51; its PR lists what came from each. The deployed version can lag a merge; check the live HTML and [compare release bytes](#release-and-live-verification) rather than inferring deployment from GitHub.

## Next agent: start here

1. **Minutes 0–5:** Read this handoff, then [player controls](../README.md#controls) and the [five-gate status](#finishing-round-status). Check `git status --short --branch` and `git fetch origin`. Start fresh work from `origin/main`, which includes everything through v1.4.0; confirm the intended base when continuing a parallel stack. Verify the deployed version separately.
2. **Minutes 5–10:** Run `node --test tests/*.mjs` and `node tools/audit-assets.mjs`. Start the [local server](#run-test-and-playtest) and open the game; establish that you can PLAY, move, jump, interact and pause. Use diagnostics for a reproducible location/feet sample, not just a screenshot.
3. **Minutes 10–15:** Find the relevant system in the map below and run its matching browser gate. Check the existing evidence before claiming a regression or closing a gate. Do not weaken the collision gates, import haul assets, or ship directly to `main`.

## Product and quality contract

- **Friendly first:** BITE is a comic escape, not combat; a catch relocates the squirrel, never kills it. No fall damage. HAWK is an occasional encounter, not constant pressure. Forage, beg, stash, climb and freely explore; filling the **60-snack winter pantry** is a milestone, not a game-over.
- **Mobile is required:** tap-to-start and resume, independent stick/look/action touches, safe-area layout, usable in iPhone Safari and in-app browsers, adaptive rendering under sustained load. No reliance on desktop pointer lock; retain unlocked drag-look fallback. On background/blur clear held inputs and pause timers and audio; verify on a device.
- **[Saltline](https://saltlinegame.pro/) is the floor, not the target.** Common and Garden set the in-game reference bar for destinations. Check silhouettes, site-specific landmarks, materials, lighting and physical contact from squirrel and human viewpoints; no placeholder-grade geometry. Use authored code geometry/textures or cleared sourced assets, **never AI-generated imagery**. Do not broaden scope just because another game has an impressive feature.
- **Reference only:** [Grand Theft Allston](https://gta7.sebland.com/) exposes loading status on its title screen and distinguishes loading from a queued start. Use that as a benchmark for SCURRY's existing cold-boot playtest: is it obvious when a tap registered and when play is ready? No external code, assets or mechanics are needed.

## Codebase map

| Where | What to open |
|---|---|
| `index.html`, `CNAME` | DOM/CSS for title, HUD, touch, map and pause; import map and release meta; custom domain. |
| `about/`, `press/`, `404.html`, `sitemap.xml`, `robots.txt` | Public pages, plain HTML sharing `press/kit.css`. Screenshots are real captures with a free camera (`press/screens/`); `press/scurry-press-kit.zip` bundles the originals, so rebuild it when they change. [Launch copy](LAUNCH.md). |
| `js/main.js`, `js/state.js` | Composition root and frame loop; shared singleton `S` owns Three scene references, registries, player/realm flags and game state. `MAP` contains park extents. Build before registering prompts or querying floor-dependent geometry. |
| `js/world/world.js`, `ground-rules.js`, `path-index.js` | Terrain/lawn/path meshes and queries, water, sky and city context; gameplay soil membership is not a painted texture mask; bounded path proximity lookup. |
| `js/world/trees.js`, `landmarks.js`, `props.js`, `streetwalls.js` | Trees, climbable trunks and canopy links, landmarks, furniture/fences, street/building context. Scattered planting is seeded: when moving a path, keep the old line in `SEED_PATHS` so no other tree moves, and add built ground to `LANDMARK_GROUND`. Layout/fact modules: `boston-landmark-layout.js`, `entrance-layout.js`, `fence-layout.js`, `sidewalk-layout.js`, `ether-layout.js`, `gate-art.js`, `statue.js` (every bronze figure, Washington and his horse included, one draw call per monument), `garden-lagoon-layout.js`, `ducklings-layout.js`, `burrow-mound.js`, `garden-art-facts.js`, `swan-passengers.js`. Keep visual and physical definitions aligned. `textures.js` and `seeded-random.js` make procedural visuals repeatable; do not seed gameplay randomness merely for screenshots. |
| `js/systems/player.js`, `collision.js` | Feet, movement, climb and paw rig (read the header before editing), physical substeps, spatial support and obstacle indexes, horizontal resolution and layered support. `jump.js`, `climb-gate.js`, `camera-feel.js` isolate control rules. `canopy.js` adds canopy gameplay. |
| `js/systems/food.js`, `winter-pantry.js`, `save.js`, `discoveries.js` | Spawn/carry/toss/bury food; pantry progress; local storage at `scurry-save-v1`; separate Field Notes at `scurry-field-notes-v1` using `discovery-rules.js`. Verify persistence across full reload; don't overwrite future-format saves. |
| `js/systems/humans.js`, `dogs.js`, `ranger.js`, `hawk.js`, `geese.js`, `crows.js`, `wildlife.js` | Crowd and food sources, threats, and resident wildlife; `dog-rules.js`, `civilian-*-rules.js`, `wildlife*-rules.js` hold testable behavior and contact rules. `relocation.js` keeps catch transitions single-flight with landing grace. |
| `js/systems/seating.js`, `seating-rules.js`, `seat-placement.js` | Seat registry (benches, chairs, fountain rim, steps, picnic cloth), visitor routes, perching. Register a seat at the height of its drawn surface; `harness/park-grounding.mjs` checks both seat and sitter against rendered triangles. |
| `js/systems/hollow.js`, `burrows.js`, `burrow-layout.js`, `burrow-patrols.js` | Hollow and underground rooms, rat market and caps, portal entry/exit and destination links. `mbta.js` / `mbta-rules.js` own the separately clamped station/train vignette. `swan-ride.js` / `swan-ride-rules.js` anchor the rider to a moving deck instead of treating it as lawn. |
| `js/systems/fenway.js`, `fenwayhood.js`, `garden.js`, `cityhall.js`, `esplanade.js` | Fenway Park and town blocks, **TD Garden** (not Public Garden), City Hall Plaza, Esplanade/Hatch Shell. Each destination owns its portal, floor and bounds; some details load on demand. `models.js` caches async glTF/GLB loads and provides fitting/animation helpers; optional assets must not block play. |
| `js/systems/daycycle.js`, `audio.js`, `mobile-quality.js` | Lighting, fog, shadows and environment; synthesized WebAudio; reversible quality tier from real frame time. Respect gesture unlock, saved mute, pause/visibility, and shader/draw/texture costs. |
| `js/ui/hud.js`, `touch.js`, `park-map.js`, `map-math.js` | Prompts/toasts, touch pointer ownership and shared actions, code-drawn map/Field Notes/waypoints. The atlas is not a second WebGL scene. |
| `js/world/winter.js`, `js/systems/winter-rules.js` | First-snow ending: patches the standard material's shader so up-facing surfaces whiten, plus flakes and overcast. Runs only after the pantry badge (`S.pantryEarned && S.settings.snow`), never indoors or underground. Preview with `?shot=garden&snow=1`. |
| `js/systems/deeds.js`, `settings.js`, `music.js` | Twelve deeds (`scurry-deeds-v1`), player settings (`scurry-settings-v1`; all look input goes through `turnHead`), and generative music on its own gain. |
| `js/ui/title-sequence.js`, `settings-panel.js` | Title camera shots and mission-briefing captions; the Settings drawer. Motion is off for reduced-motion users and in local `?qa` runs. |
| `js/world/qa-collision-sweep.js`, `sweep-targets.js`, `js/systems/contact-recorder.js` | Local route inventory and solver probes; bounded diagnostic contact trace. Browser runners in `harness/`, pure regressions in `tests/`, model tools in `tools/`, gates in `.github/workflows/`. |

**Flow:** `main.js` sets up the renderer/scene, builds world geometry and actors, registers realm and food interactions, then initializes player, lighting and UI. The animation loop uses raw frame time for performance and caps the simulation frame delta at 0.05 s. While unpaused it advances relocation/day cycle/player and the other systems, resyncs the camera after realm movement, scans interactions, updates HUD/map/diagnostics, then renders. Title/pause backdrop renders at reduced cadence. Re-evaluate the nearest actionable prompt when dispatching input (E/ACT, F/BURY); a cached HUD label is not a valid interaction contract.

## Coordinates, placement and collision

- Metres; **+X east, +Z south, +Y up**. `S.player.pos` is feet, not camera. Default eye offset is 0.25 m; the 1.7 m QA camera is visual only. The home map spans X −215…215 and Z −125…125; Public Garden is west of Charles Street, Common east.
- Off-map anchors (X, Z): hollow (1000, 1000), burrows (3000, 3000), Fenway (6000, 6000), TD Garden (−6000, 6000), City Hall (6000, 3000), Esplanade (−3000, −6000), MBTA (8000, −8000). Destination names/flags matter: the Public Garden is home; `inGarden` means TD Garden. Ground arrivals to the realm's actual floor and reset movement state; do not let the home clamp act on off-map spaces.
- **FAR-ANCHOR RULE:** `groundHeight()`'s State House terrace term extends infinitely over **x > 172, z < −72** (its smooth factors start rising at x=146 and z=−50 and saturate at the thresholds). Keep far anchors at **x < 172 or z > −72** and **probe `groundHeight(x,z)` before placing anything**, including bounds/arrivals. The inequality alone is not proof that the physical ground is flat or zero. Realms may also install their own floor with `S.realmGround`.
- The existing MBTA anchor is in the terrace quadrant; transit explicitly uses its own zero-height floor (`S.realmGround.mbta`) and zero-height entry. Do not copy its anchor or rely on an analytic-floor fallback there.
- `groundHeight()` is the analytic layout height; `visibleGroundHeight()` matches the triangulated lawn and raised path/plaza overlays in the park. Physical support is explicit: discs, platform boxes, graded segments, realm floors and layered supports, separate from horizontal circle/box/wall barriers. A rendered GLB is not automatically walkable. Use the same endpoints and heights for grade-dependent visual meshes and colliders; preserve support/step-limit checks and index semantics. Keep the **90 Hz** substeps and compare feet (including NPC footing) against actual rendered support after movement, not just spawn height.

## Run, test and playtest

From the repo root, use Node 22 for CI parity, plus Python 3 and a browser. First run the fast gates:

```sh
find js tests -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
node --test tests/*.mjs
node tools/audit-assets.mjs
node tools/model-stats.mjs
```

[Quality CI](../.github/workflows/ci.yml) also asserts CNAME, import map, matching release metadata, touch DOM and Safari lifecycle hooks. The v1.4.0 baseline has **55 regression files and 308 passing Node tests**. To use the browser tools, install the same Playwright version as [browser CI](../.github/workflows/browser-smoke.yml) if not already provisioned:

```sh
npm install --no-save --no-package-lock playwright@1.57.0
npx playwright install --with-deps chromium
python3 -m http.server 8000 --bind 127.0.0.1
```

Leave the server running; in another terminal execute **one browser suite at a time** locally:

```sh
SCURRY_BASE_URL=http://127.0.0.1:8000 SCURRY_TEST_MODE=gameplay node harness/browser-smoke.mjs
SCURRY_BASE_URL=http://127.0.0.1:8000 node harness/collision-sweep.mjs
SCURRY_BASE_URL=http://127.0.0.1:8000 SCURRY_TEST_MODE=visuals node harness/browser-smoke.mjs
```

Browser CI runs gameplay (then sweep) and visuals in separate jobs; docs-only PRs do not trigger that workflow. Artifacts are under `.ci/browser-smoke/`, uploaded by the runtime workflow. Treat Chromium/SwiftShader as correctness and visual-smoke evidence, **not** native mobile or real-GPU performance. Keep `lowq=1` for software WebGL and allow the primary visual screenshot's 60-second timeout; heavily loaded runners can take considerably longer than hardware. Playwright scenarios are not a replacement for player-driven free play.

- **Ordinary play:** `http://127.0.0.1:8000/?diag=1`, tap/click PLAY. The overlay reports feet, floor/gap, realm, movement, FPS and quality; use **COPY WALK TRACE** with build, coordinates, inputs, expected vs actual and screenshot/video for repros. Keep `qa` out of real play. Mutation hooks `window.__scurryQA` require `qa` on localhost/127.0.0.1; the sweep additionally requires `diag`.
- **Visual repeatability:** `http://127.0.0.1:8000/?shot=garden&t=17.6&eye=0.25&lowq=1`; compare `eye=1.7`, and use `touch=1` for touch layout. `shot` stages and auto-starts; browser smoke waits for `window.__scurryReady`. Remove `lowq` for real-device quality/performance. Do not use shot mode to certify inputs or contacts.
- **Device/desktop acceptance:** On a **physical iPhone** cold-load the candidate in Safari, tap PLAY, record time to playable, then **10 minutes of free play across the Common and Garden** at normal quality. Log model, iOS/browser version, build, sustained observed FPS range and quality/thermal behavior. Move/look/jump together, climb, sprint, use ACT/BURY and map; rotate, background with a key/touch held, return/resume by tap and look for stuck inputs. Repeat launch/play/lifecycle in an in-app browser. Use a reachable hosted candidate (or bind the local server to `0.0.0.0` on a trusted LAN and visit `http://<dev-host>:8000/?diag=1` from the phone; loopback is the phone itself). On real-GPU desktop check unlock/relock, drag-look fallback, visual detail at both eye heights, quiet/loud transitions, audio pause/mute and smooth play across day/night. Record devices, versions, routes and limitations in the repo. [Historical QA routes and issue template](archive/QA-PLAYTEST.md) give extra cases, not current sign-off.

### Collision acceptance

1. **651-point terrain parity gate:** gameplay smoke calls `surveyGroundTriangles()` against independent rendered triangles across the home map, then runs live-input walks/jumps. Acceptance in `harness/browser-smoke.mjs`: 651 samples, zero negative feet samples per the survey counter, min ≥ −0.015 m and max ≤ 0.2 m. Keep the separate curb mesh parity check (168 points, <0.005 m difference). Inspect `terrain-triangle-survey.json` and traversal traces; the static grid and real W/Space traversals catch different failures.
2. **PR #47 collision sweep:** the initial **160-leg** green `?diag=1` route set grew to **164** with east-backboard and northeast-ramp coverage. v1.4.0 has **156**: 68 roof, rail, fence and destination legs plus 88 over the 44 limbs between crowns that fit their visible leaves. (v1.0.0 had 150 before three more gates split the Charles Street fences; v0.9.0 had 158; the two Charles Street shop roofs and the trees growing through buildings are gone.) Limbs are registered after the tree models settle, so the runner waits for them. The runner opens `?qa=1&diag=1&lowq=1&nolock=1`, stages endpoints, holds real W through the 90 Hz solver (steering along curved limbs) in both directions across the authored canopy links, roofs, rails and all four destinations, and takes real E portal transitions. `collision-sweep.json` records completion, rendered mesh samples and first fault coordinates. Pass: **no incomplete or unsampled legs, zero penetration (>2.5 cm below rendered support), zero sustained invisible snags, zero fall-throughs and no page errors**. The State House/TD Garden approaches and separate 27-leg arena grid also distinguish solid stops from false stalls. See [route inventory, thresholds and evidence](COLLISION-SWEEP-0719.md). Re-run both this and the 651-point gate after collision-affecting work.
3. **Sustained free play:** after the scripted sweep, use ordinary `?diag=1` and actually move between routes. Cover canopy links, roofs, rails and Fenway, TD Garden, City Hall Plaza and Esplanade; walk both directions, land after jumps, hug grades and edges, try portals in and out. Keep a route log with build, device, coordinates/trace, and counts of penetration/snags/fall-through (all must be zero). Scripted coverage is not proof of unscripted or device acceptance.
4. **Seat and prop contact:** gameplay smoke runs `harness/park-grounding.mjs`: every seat, bench leg, sitter's hips, picnic cloth, lamp, bin, cart and ambient food against what is drawn, all on dry, open ground. It also steps the ranger through a patrol and a chase and fails if the net leaves the hand, the pole misses the hoop or the hat leaves the head, and fails if a tree grows through a structure or a path runs through one.
5. **Interaction sight lines:** prompts need a clear line to the object. If its own walls surround it, give the interactable a `sightAt(player)` on the near face, as the Ether Monument does.
6. **Load hitches:** `node harness/park-frame-pacing.mjs <baselineURL> <candidateURL>` compares frame times while the park models arrive. Mount models through `stageParkModel` / `scheduleParkWork` so they share the per-frame budget.

## Public asset intake

- **Share-package only.** The wider model haul is a **local feeder**, never public source, raw downloads, textures, archive, symlink or hotlink. Release only the optimized, licensing-clean share-package exports and their publicly distributable dependencies. Use authored geometry if rights cannot be established. No AI-generated imagery/models, ripped assets or NC/ND. Reference external work for quality, not as a supply of files.
- Before import, record the **exact original item** URL, copyright holder/author, verified license/version and redistribution terms (including standalone public GLB), evidence URL, required credit, acquisition date and conversion/texture derivation in the workspace source ledger. CC0 preferred; CC BY only with proper credit. Maintain [the public manifest](../assets/model-provenance.json), README credits, all dependency paths and their `gitBlobs` identities (`git hash-object <file>`). Audit fails closed for new unverified packages/dependencies; the 8 MiB per-file ceiling is not a mobile performance budget.
- Inspect source metrics, measure on hardware, and test real scale, pivots, contacts and fallback behavior. Reuse/instance meshes and textures; don't block first play on asset loads. See [source-review details](MODEL-SOURCING.md) and [screened candidates](MODEL-CANDIDATES.md).
- **Legacy exceptions are not rights.** TD Garden's old interior model is no longer loaded or deployed, but its rights were never established and it is still in the git history ([#3](https://github.com/richerd22/SCURRY/issues/3)); Fenway's 3D Warehouse terms need exact-item review, and BPDA source tile/derivation and some model/texture records still need reconciliation. A grandfathered hash and prior release decision are not proof of permission. Do not copy or replace unverified bytes under a legacy ID; resolve with evidence or replace with cleared/authored geometry. If a legacy model conflicts with the finishing-round rule, flag the rights decision; this docs PR does not change any asset.

## Release and live verification

1. Review the intended branch/base and scope; run fast CI checks and matching runtime checks, and capture evidence at the tested SHA/build. Keep `CNAME` at `scurry.cold.fyi` and the project static. **Bump each shipped build** in both `index.html`'s `scurry-version` meta and the README's exact `**Current version: vX.Y.Z.**` string. The docs-only PR leaves the base version untouched; it does not ship a new game build.
2. Push the feature branch and open its PR against `main` (or the intended parent if stacking work that has not merged). Re-check the base after fetch; rebase if it moved. Verify CI on the pushed SHA. **Do not merge the docs PR yourself**; only an approved release/merge by Richard or the release owner publishes to Pages. On a non-deploying branch push verify live against the deployed tree, not the unmerged feature branch.
3. After **every live deploy push**, wait for Pages and byte-compare the public files against the released tree, not an unmerged working branch. Set `RELEASE_SHA` to the commit published on `main`; replace the example JS path with files actually changed by the release and repeat for changed runtime assets. A query string helps bypass cached copies:

```sh
git fetch origin main
RELEASE_SHA=$(git rev-parse origin/main)  # or set the exact deployed SHA
set -o pipefail
for file in index.html js/main.js lib/three/three.module.min.js manifest.webmanifest; do
  url_path=$file
  [ "$file" != index.html ] || url_path=
  curl -fsSL "https://scurry.cold.fyi/${url_path}?verify=${RELEASE_SHA}" |
    cmp - <(git show "${RELEASE_SHA}:$file") || exit 1
  printf 'Live bytes match %s\n' "$file"
done
```

4. Check the live version and boot a fresh browser session, then open ordinary `?diag=1` and smoke the changed route. If bytes differ, report the file/build and resolve deployment/cache state before declaring release. Record UTC time, SHA, version, byte-compare results and evidence links; preserve previous evidence in the archive.

## Finishing round status

| # | Gate (Richard's order) | Evidence and what remains |
|---|---|---|
| 1 | Real iPhone Safari | **Owner playtest recorded on 2026-12-14.** iPhone 17 Pro Max, iOS 26.7.2, Safari. Richard estimated ~60 FPS normally, drops to ~40–50 and occasional ~20 FPS; visual estimates, not instrumented measurements. See [findings and open issues](#real-device-playtest-notes). In-app browser and real-GPU desktop review remain distinct. |
| 2 | Sustained `?diag=1` collision | **Automated baseline and targeted browser QA recorded; sustained free-play sign-off open.** [PR #47 evidence](COLLISION-SWEEP-0719.md) records the 160-leg and expanded 164-leg zero-failure runs, plus targeted browser playtesting (subway exit was not verified in that playtest). Keep the [651-point parity gate and sweep](#collision-acceptance) green on the final build, then record the free-play route and result. |
| 3 | Four destination fidelity passes | **Landmarks merged; sign-off open.** [Systems map](#codebase-map), [provenance](../assets/model-provenance.json), [asset gate](#public-asset-intake) and [sweep routes](COLLISION-SWEEP-0719.md) are baselines, not new fidelity sign-off. Record comparison views and traversal for each destination; resolve any open author/licensing decisions with the owner. |
| 4 | Consolidated docs and archive | **Delivered.** This handoff, [README](../README.md), [agent pointer](../AGENTS.md) and [archive index](archive/README.md) are the entry and evidence. |
| 5 | Sound/day-cycle depth and game feel | **Merged; listening sign-off open.** `audio.js`, `daycycle.js` and `tests/audio-pause-regressions.mjs` are the baselines. Record listening/play evidence across phases, gesture unlock, saved mute, background/resume and real-device performance; no polish sign-off yet. |

Record final evidence for all five against the actual candidate; don't count automated Chromium as iPhone Safari, a passing asset audit as clearance, or an open parallel PR as accepted. Once the five are signed off in the repo, stop: the finishing round is done.

### Real-device playtest notes

Richard's 2026-12-14 report:

> i did itttt. its overall good. fps dips whenever something big happens or loads rlly haha. and like some weird things on both like ppl sitting on invisible boxes. objects on weird surfaces. things not fully built out haha. a buncha weird shi haha

Richard identified the device as an **iPhone 17 Pro Max** running **iOS 26.7.2** and estimated: “60 with drops to prob 40-50 and 20 at times it seemed like maybe haha”. This is a visual estimate, not an instrumented performance claim. Exact build, route duration, cold-boot timing and the identity of the other browser in “both” were not reported.

Status as of v1.0.0. Fixes are verified in Chromium only and need a repeat on the phone:

| Observation | Status |
|---|---|
| FPS hitches when large events occur or assets load | Model preparation, texture upload and mounting now share a small per-frame budget. Sustained FPS on the phone is still unmeasured; capture it with `?diag=1`. |
| Seated people look like they float on invisible boxes | Fixed: every sitter occupies a registered seat measured against the drawn surface, and the box-shaped stand-ins no longer show while models load.
| Objects rest on wrong-looking surfaces | Fixed for park props and food, which follow the rendered ground and stay out of water and roads. Report coordinates for anything left.
| Some areas look unfinished | Capture locations and reference views at squirrel and human eye heights; send destination-specific examples to the realm fidelity pass. |

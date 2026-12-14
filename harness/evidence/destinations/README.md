# Destination fidelity verification — v0.7.21

Paired SCURRY frames use Chromium/SwiftShader, 1024 × 720,
`?shot=<pose>&lowq=1&t=17.6&eye=.25`. The before frames were taken on
PR #47 at `dd3e9cf`; the final branch is based on `main` at `61ef62f`,
which includes PR #47 and the subsequent documentation consolidation.
The intervening changes did not alter the four destination scenes.

| Destination / pose | Before | After | What to look for |
| --- | --- | --- | --- |
| Fenway / `fenway` | [Before](fenway-before.jpg) | [After](fenway-after.jpg) | Authored grandstand tiers, light banks, warning track and home-plate sign |
| TD Garden / `tdgarden` | [Before](tdgarden-before.jpg) | [After](tdgarden-after.jpg) | Alternating parquet grain, basket rig, layered bowl and scoreboard |
| City Hall Plaza / `cityhallfacade` | [Before](cityhallfacade-before.jpg) | [After](cityhallfacade-after.jpg) | Brick plinth, recessed windows and cantilevered concrete bays |
| Esplanade / `esplanadeshell` | [Before](esplanadeshell-before.jpg) | [After](esplanadeshell-after.jpg) | Recessed concert stage, stone arch blocks and layered shell lining |

[Fenway from the Monster](fenwaycitgo-after.jpg) shows the CITGO sign
through the gap in the streetscape. [TD Garden from the bowl](tdgardenbowl-after.jpg)
shows the raised service aisle and its barrier.

Grand Theft Allston was inspected in Chrome in offline play mode.
The techniques used here are layered silhouettes, high-contrast local
signage, repeating facade details and readable route surfaces. No
reference assets or generated imagery were added. The five previous
destination GLBs and their manifest records were removed from the
branch's published tree; unrelated historical asset reviews remain.

The local landmark markers use the existing E / ACT interaction:
Fenway's home plate and the Monster ledge, TD Garden's parquet and
northeast aisle, City Hall's plaza and podium, and the Esplanade's
concert oval and stone landing. The new landmark groups and nearby
props probe `groundHeight()` at their off-map placement coordinates;
the arena traverses the same rendered court, ramp and bowl triangles
that supply its floor and wall queries.

Run from the repository root with `python3 -m http.server 8000` in a
second terminal. Run the browser commands sequentially:

```sh
node --test tests/*.mjs
node tools/audit-assets.mjs
node harness/collision-sweep.mjs
SCURRY_TEST_MODE=gameplay node harness/browser-smoke.mjs
SCURRY_TEST_MODE=visuals node harness/browser-smoke.mjs
```

The `?qa=1&diag=1` sweep retains **164** real-input legs from the
current PR #47 base (including the four extra legs beyond
the original 160), with 0 incomplete legs, 0 penetrations, 0 snags and
0 fall-throughs. The separate arena grid also checks that clear paths
traverse and solid approaches stop instead of crossing a wall; it now
includes both directions of the west seating stairs and a sideways
approach to a northeast ramp rail post (30 grid legs total).
The Hatch Shell stage ascent and descent bring the route sweep to **166**
legs.

The terrain triangle survey reported 651 samples, 0 negative residuals
beyond tolerance, and residual extrema of −0.0000022 m and +0.06615 m.
The unit suite reported 224 passes and 0 failures. The asset audit
reported 7 packages, 19 files, 0 errors and 7 existing source reviews.
The gameplay smoke passed in desktop and touch-emulated Chromium,
including portal round trips and a readable marker in each destination.

These are Chromium results, not a native iPhone Safari playtest or a
frame-rate claim. The mobile quality ladder is unchanged; repeated
seats, streetwalls, columns and trim use instancing, and the arena
build is deferred until first entry or an explicit arena shot.

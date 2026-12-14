# v0.7.19 collision sweep

Run from the repository root against a local static server:

```sh
SCURRY_BASE_URL=http://127.0.0.1:8000 node harness/collision-sweep.mjs
```

The harness opens `?qa=1&diag=1&lowq=1&nolock=1`, starts at each route's endpoint, and holds real W input in both directions at the game's 90 Hz physics cadence. It uses real E prompts to enter and exit each destination. The JSON artifact (`.ci/browser-smoke/collision-sweep.json`) includes completion, rendered-mesh samples, and the first coordinates for any failure on each leg. Penetration is more than 2.5 cm below sampled rendered support; a snag is sustained blocked movement with clear space ahead; a fall-through is a downward crossing of expected rendered support without landing. Counts are **legs with a failure**, not individual substeps. This covers the listed paths, not every point in each realm or a physical iPhone playtest.

| Run | Legs | Incomplete | Penetration | Snag | Fall-through |
| --- | ---: | ---: | ---: | ---: | ---: |
| First full development sweep | 152 | 9 | 14 | 9 | 0 |
| Expanded inventory, intermediate | 160 | 3 | 2 | 3 | 2 |
| Before State House footprint fix | 160 | 2 | 0 | 2 | 0 |
| Initial PR | 160 | 0 | 0 | 0 | 0 |
| After review fixes | 160 | 0 | 0 | 0 | 0 |
| With east backboard coverage and floor fix | 162 | 0 | 0 | 0 | 0 |
| With northeast ramp coverage and layered support | 164 | 0 | 0 | 0 | 0 |
| With wall-aware arena strides | 164 | 0 | 0 | 0 | 0 |

The first run used an earlier inventory; it is not a same-inventory baseline. The final sweep and its arena grid took 222.37 seconds locally. The gameplay CI worker runs the sweep after gameplay smoke.

The fixes align rail ends and roof, field, arena and riverbank collision with the geometry. The perimeter builder clips rails and their colliders at the State House footprint. The nearby Park Street headhouse and its portal now stand clear of that footprint, and the roof support follows the rendered barrel facets.

## Coverage

All 164 legs completed with rendered surface samples and no failures. Distances are metres measured along the route.

Two additional live-input approaches are tested separately: these routes should stop at a solid surface, not traverse it.

| Approach | Before | After |
| --- | --- | --- |
| TD Garden lower bowl, facing west at z=5976 | A heightfield rise above the step limit could snap the player upward | Walked 0.84 m to the tier and stopped at x=−6035.04 with no upward snap |
| Beacon Street → State House west foundation | Walked past the granite face at z=−101 to z=−97.13 | Walked 1.78 m and stopped at z=−101.22, outside the granite |

The separate 27-leg TD Garden grid checks court crossings, both backboards and basket supports, the northeast ramp, southwest seats and tier, and approaches to the southeast, northwest, north, and south bowl walls. Every clear probe completed and every blocked probe stopped at a visible wall, without wall crossings, step-limit violations, fall-throughs, or false snags. Before the fix, live input crossed the southeast bowl wall and raised the player by up to 2.072 m at the east basket and 2.064 m at the west basket in one substep. With one support decision per substep, both basket approaches stopped at their supports with a maximum rise of 0.013 m.

The original TD Garden tier probe crossed a basket projection, not a tier. At the east backboard, the sampler read y=3.927 m over parquet at y=0.0004 m, and W input stopped after 0.33 m. A material filter fixed that blockage but removed part of the northeast ramp: at x=−5987.25, walking from z=5968 dropped the player from y=7.394 m to y=0. The sampler now keeps upward-facing triangles without filtering by material. It selects support within reach of the player's feet, while a higher surface without a reachable floor beneath still blocks the stride. The sweep verifies the backboard and ramp in both directions and checks a real tier separately.

| Route | Forward (m) | Reverse (m) |
| --- | ---: | ---: |
| Fence -38,-100 → 120,-100 | 155.43 | 155.43 |
| Fence 150,-100 → 156,-100 | 4.95 | 4.95 |
| Fence -38,100 → 203,100 | 238.00 | 238.00 |
| Fence 203,-82 → 203,100 | 179.59 | 179.59 |
| Fence -38,-100 → -38,-84 | 14.85 | 14.85 |
| Fence -38,-60 → -38,100 | 157.41 | 157.41 |
| Fence -203,-96 → -62,-96 | 139.00 | 139.00 |
| Fence -203,96 → -62,96 | 139.00 | 139.00 |
| Fence -203,-96 → -203,96 | 189.49 | 189.49 |
| Fence -62,-96 → -62,-76 | 18.81 | 18.81 |
| Fence -62,-56 → -62,20 | 73.85 | 73.85 |
| Fence -62,44 → -62,96 | 50.49 | 50.49 |
| Charles Street roof 1 | 30.62 | 30.62 |
| Charles Street roof 2 | 28.64 | 28.64 |
| Link 23.24,-47.01 → 20.31,-52.88 | 5.54 | 5.54 |
| Link -122.33,-91.86 → -129.44,-93.74 | 6.31 | 6.31 |
| Link 161.60,-34.15 → 168.10,-37.35 | 6.20 | 6.20 |
| Link 181.74,-59.12 → 187.94,-56.02 | 5.90 | 5.90 |
| Link 19.91,58.84 → 25.60,54.70 | 5.98 | 5.98 |
| Link 41.62,-6.28 → 48.05,-1.13 | 7.19 | 7.19 |
| Link 41.62,-6.28 → 33.70,-4.90 | 7.00 | 7.00 |
| Link 89.59,-27.43 → 95.88,-21.26 | 7.74 | 7.74 |
| Link 33.51,9.03 → 41.80,9.70 | 7.26 | 7.26 |
| Link -88.65,61.28 → -82.84,54.68 | 7.74 | 7.74 |
| Link 84.97,-16.16 → 80.00,-8.00 | 8.47 | 8.47 |
| Link -99.93,69.83 → -94.57,76.19 | 7.26 | 7.26 |
| Link -122.33,-91.86 → -123.26,-82.53 | 8.32 | 8.32 |
| Link 28.04,-58.54 → 20.31,-52.88 | 8.51 | 8.51 |
| Link 163.30,-45.98 → 168.10,-37.35 | 8.80 | 8.80 |
| Link 92.87,57.44 → 83.45,53.18 | 9.24 | 9.24 |
| Link 139.44,66.98 → 149.17,66.13 | 8.69 | 8.69 |
| Link 31.17,89.10 → 22.34,84.50 | 8.87 | 8.87 |
| Link 49.66,-85.24 → 40.21,-81.95 | 8.95 | 8.95 |
| Link 28.04,-58.54 → 36.98,-53.14 | 9.35 | 9.35 |
| Link -3.07,40.05 → -4.49,29.89 | 9.20 | 9.20 |
| Link 89.59,-27.43 → 89.48,-37.92 | 9.42 | 9.42 |
| Link -91.38,22.08 → -87.70,12.11 | 9.53 | 9.53 |
| Link 56.45,29.58 → 46.35,27.12 | 9.31 | 9.31 |
| Link -72.82,35.34 → -62.84,36.89 | 9.02 | 9.02 |
| Link -21.91,-82.03 → -12.20,-86.14 | 9.46 | 9.46 |
| Link -180.13,-17.51 → -182.09,-6.05 | 10.52 | 10.52 |
| Link -143.02,-94.82 → -140.41,-84.01 | 10.05 | 10.05 |
| Link -13.76,34.35 → -4.49,29.89 | 9.20 | 9.20 |
| Link -94.57,76.19 → -97.84,87.18 | 10.38 | 10.38 |
| Link 95.88,-21.26 → 102.00,-31.11 | 10.52 | 10.52 |
| Link 177.83,69.16 → 176.72,58.50 | 9.64 | 9.64 |
| Link -82.84,54.68 → -71.64,55.56 | 10.16 | 10.16 |
| Link -177.60,-65.76 → -185.69,-74.01 | 10.45 | 10.45 |
| Link 23.24,-47.01 → 24.43,-34.97 | 11.00 | 11.00 |
| Link 12.51,69.47 → 2.59,75.99 | 10.78 | 10.78 |
| Link 177.85,-48.03 → 181.74,-59.12 | 10.67 | 10.67 |
| Link 166.00,21.74 → 167.02,9.67 | 11.04 | 11.04 |
| Link -83.30,41.66 → -72.82,35.34 | 11.15 | 11.15 |
| Link 89.59,-27.43 → 84.97,-16.16 | 11.07 | 11.07 |
| Link 41.80,9.70 → 48.05,-1.13 | 11.40 | 11.40 |
| Link -189.33,86.78 → -198.56,78.74 | 11.15 | 11.15 |
| Link 19.91,58.84 → 29.31,67.17 | 11.48 | 11.48 |
| Link -29.52,-1.93 → -20.80,-12.80 | 12.83 | 12.83 |
| Link -82.84,54.68 → -83.30,41.66 | 11.92 | 11.92 |
| Link -177.21,56.95 → -187.68,64.72 | 11.95 | 11.95 |
| Link -142.33,90.16 → -130.75,84.32 | 11.88 | 11.88 |
| Link 6.57,-32.00 → 15.71,-23.40 | 11.44 | 11.44 |
| Link 56.45,29.58 → 55.35,43.15 | 12.50 | 12.50 |
| Link -30.10,-37.79 → -47.13,-37.58 | 15.88 | 15.88 |
| Link -47.13,-37.58 → -64.16,-37.37 | 15.88 | 15.88 |
| State House cornice | 46.57 | 46.57 |
| Bandstand dome | 7.96 | 7.96 |
| Park Street headhouse | 5.32 | 5.32 |
| Garden bridge rail -2.6 section 1 | 5.02 | 5.02 |
| Garden bridge rail -2.6 section 2 | 33.95 | 33.95 |
| Garden bridge rail -2.6 section 3 | 5.02 | 5.02 |
| Garden bridge rail 2.6 section 1 | 5.02 | 5.02 |
| Garden bridge rail 2.6 section 2 | 33.95 | 33.95 |
| Garden bridge rail 2.6 section 3 | 5.02 | 5.02 |
| Fenway diamond and outfield | 124.15 | 124.15 |
| TD Garden parquet | 25.74 | 25.74 |
| TD Garden east backboard | 1.98 | 1.98 |
| TD Garden northeast lower-bowl ramp | 1.98 | 1.98 |
| City Hall Plaza and podium steps | 82.17 | 82.20 |
| City Hall fountain rim and basin | 17.85 | 17.85 |
| Esplanade lawn and shell pad | 63.36 | 63.36 |
| Esplanade bank and riverbed | 22.77 | 22.77 |

## Browser QA

Passed in browser playtesting: the State House foundation approach; the Park Street headhouse plinth and roof, MBTA entry, and underground diagnostics HUD; canopy traversal and the Garden bridge rail; and all four destinations (Fenway, TD Garden, City Hall Plaza, and Esplanade). The TD Garden checks covered both backboards and basket bases, the bowl walls, and the northeast ramp.

Subway exit was not verified in this playtest.

## Regression checks

- `node --test tests/*.mjs`: 226 passed, 0 failed after the review fixes.
- Initial PR `SCURRY_TEST_MODE=gameplay node harness/browser-smoke.mjs`: desktop gameplay and touch smoke passed in 148.61 seconds. Post-review local runs hit Field Notes waits (Duck Island on the first desktop run, Bandstand on both touch runs) and a desktop screenshot timeout on retry; the full local smoke did not pass after review.
- Unchanged terrain parity gate, including the post-review retry: 651 samples, 0 below the tolerance, minimum gap −0.00000219 m, maximum gap +0.066152 m.
- Initial PR `SCURRY_TEST_MODE=visuals node harness/browser-smoke.mjs`: 13 rendered scenes passed in 413.76 seconds, including desktop, mobile and offline TD Garden fallback. Screenshots are browser smoke artifacts, not a physical-device inspection.

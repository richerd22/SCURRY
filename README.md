# SCURRY

A first-person squirrel game set in Boston Common and the Public Garden.
Beg from humans, steal from picnics, bury everything, and mind the dogs,
ranger, geese and crows. Below the park, the rats run a market.

**[Play live at scurry.cold.fyi](https://scurry.cold.fyi/).** This is a static
site with no build step. For local play, run
`python3 -m http.server 8000 --bind 127.0.0.1` from the checkout and open
[localhost:8000](http://127.0.0.1:8000/).

**Current version: v0.7.21.** Common and Public Garden sitters have visible seats,
park props and food follow the rendered ground, and park model swaps and texture
uploads are spread across frames. The park has directional ambient audio and a
deeper day/night grade. The live version tracks `main` and may differ; measured
Safari performance sign-off remains open.

## Start here

- **[Developer and agent handoff](docs/HANDOFF.md):** architecture, placement,
  tests, release verification and finishing-round status.
- [Player FAQ](docs/PLAYER-FAQ.md) · [Collision sweep evidence](docs/COLLISION-SWEEP-0719.md)
- [Sound and day-cycle evidence](docs/evidence/sound-daycycle.md)
- [Historical sprint logs and release notes](docs/archive/README.md)

## Controls

| Desktop | Touch | Action |
|---|---|---|
| WASD + mouse | Left stick + drag the right side | Move and look |
| Shift | SPRINT toggle | Sprint |
| Space | JUMP | Jump; steer in the air |
| Push into a trunk | Push into a trunk | Climb and reach walkable canopy links |
| E | ACT | Beg, take food, use a portal or other nearby interaction |
| F | BURY | Bury carried food on grass |
| Left click | BITE | Comic escape, not combat |
| G | MAP | Open the park atlas, select a waypoint or view Field Notes |
| M | — | Toggle mute |

Touch play does not require pointer lock. There is no fall damage; caught
means relocated, never killed. Fill the 60-snack winter pantry by burying
food, then keep exploring.

## Credits — third-party models and source evidence

See [model provenance](assets/model-provenance.json) and the
[public model sourcing guide](docs/MODEL-SOURCING.md). Sources credited by
the project include Quaternius (dogs/humans), Kay Lousberg/KayKit (lamps),
Garner/King/Thrall (Fenway 3D Warehouse) and BPDA/City of Boston 3D data
(City Hall, Hatch Shell and Fenway neighborhood).

These credits are not blanket CC0 clearance. See the manifest for each
package's status. The already-shipped TD Garden interior has unresolved
original author and distribution rights despite prior owner approval to
ship. Existing review warnings are not permission to reuse or replace
those bytes. New public assets must be licensing-clean share-package
exports with item-specific source and rights evidence. No model-haul
assets or AI-generated imagery.

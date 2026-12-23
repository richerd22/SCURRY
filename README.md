# SCURRY

A first-person squirrel game set in Boston Common and the Public Garden.
Beg from humans, steal from picnics, bury everything, and mind the dogs,
ranger, geese and crows. Below the park, the rats run a market.

**[Play live at scurry.cold.fyi](https://scurry.cold.fyi/).** This is a static
site with no build step. For local play, run
`python3 -m http.server 8000 --bind 127.0.0.1` from the checkout and open
[localhost:8000](http://127.0.0.1:8000/).

**Current version: v0.9.0.** A guided first forage, a pantry meter and a live
forage atlas show you what to do and where. Cheeks hold up to three nuts. Five
different visitors walk, sit and leave real benches, chairs, steps and picnic
cloths. Trees grow curved limbs you can run along, and the ranger, dogs and
passersby react to what you actually do. Park models load across frames instead
of in one hitch. Fenway, TD Garden, City Hall Plaza and the Esplanade use
original landmarks and interactive wayside markers. See the
[destination verification](harness/evidence/destinations/README.md) for
before/after frames and the collision sweep. The live version tracks `main` and
may differ. A real iPhone playtest was reported; measured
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
| Push into a trunk | Push into a trunk | Climb; circle with left/right, look freely, jump off |
| E | ACT | Beg, take food, perch on a seat, use a portal or other nearby interaction |
| F | BURY | Bury everything you carry, on grass |
| Left click | BITE | Comic escape, not combat |
| G | MAP | Open the park atlas, select a waypoint or view Field Notes |
| H | Hide | Dismiss the first-forage guide |
| P or Esc | Pause button | Pause and resume |
| M | — | Toggle mute |

Touch play does not require pointer lock. There is no fall damage; caught
means relocated, never killed. Fill the 60-snack winter pantry by burying
food, then keep exploring.

## Credits — third-party models and source evidence

See [model provenance](assets/model-provenance.json) and the
[public model sourcing guide](docs/MODEL-SOURCING.md). Sources credited by
the project include Quaternius (dogs, visitors and benches). The post lamps, the
four destinations and Fenway streetscape are code-built.

These credits are not blanket CC0 clearance. See the manifest for each
package's status. Existing review warnings are not permission to reuse or
replace those bytes. New public assets must be licensing-clean share-package
exports with item-specific source and rights evidence. No model-haul
assets or AI-generated imagery.

// SCURRY - shared game state and registries.
// Every module imports this singleton. No logic here, just the world ledger.

export const S = {
  // three.js core (filled by main.js)
  scene: null,
  camera: null,
  renderer: null,

  // world registries
  solids: [],        // {x, z, r} horizontal push-out circles
  solidBoxes: [],    // {minX, maxX, minZ, maxZ, minY?, maxY?}
  walls: [],         // continuous finite-height line barriers
  platformSegments: [], // narrow fence/bridge rails
  platforms: [],     // {x, z, r, y} walkable discs (canopies, bandstand roof)
  platformBoxes: [], // {minX, maxX, minZ, maxZ, y} walkable box tops (bridge deck, monument steps)
  trees: [],         // {x, z, gy, trunkRadius, trunkTop, canopyY, canopyR, hollow?}
  lamps: [],         // {sprite, bulbMat, x, z} for dusk glow
  foods: [],         // live food items (systems/food.js manages)
  interactables: [], // {x, y, z, r, label: fn()->string|null, action: fn()}
  blankets: [],      // picnic blankets (props.js fills, food.js reads)
  vendor: null,      // pretzel vendor (humans.js fills)
  humanActors: [],   // visible human positions for lightweight NPC courtesy

  // player state (systems/player.js owns the body, everyone reads)
  player: {
    pos: null,          // THREE.Vector3 feet position
    vel: null,          // THREE.Vector3
    yaw: 0, pitch: 0,
    grounded: false,
    perch: null,
    perchDip: 0,
    climbing: null,     // tree object being climbed, or null
    climbAngle: 0,
    climbRegrab: 0,     // seconds before a jump can latch onto another trunk
    climbDismount: null, // takeoff trunk; ignore until landing or forward is released
    begging: 0,         // seconds remaining in beg pose
    biteCooldown: 0,
    biteAnim: 0,
    scramble: 0,        // post-dog-hit wobble timer
    inHollow: false,
    inBurrow: false,    // underground in the burrow network (systems/burrows.js)
    inFenway: false,    // popped up at Fenway Park (systems/fenway.js)
    inGarden: false,    // popped up at TD Garden (systems/garden.js)
    inCityHall: false,  // popped up at City Hall Plaza (systems/cityhall.js)
    inEsplanade: false, // emerged at the Charles River Esplanade (systems/esplanade.js)
    onSwanBoat: false, // anchored to an actual moving deck, not terrain
    inMBTA: false, // playable, clamped transit vignette, no actual track access
    moving: false,
    sprinting: false,
  },

  // game state
  stash: 0,
  firstForageDone: false,
  pantryEarned: false,
  settings: { sound: 1, music: .6, look: 1, invertY: false, snow: true }, // systems/settings.js
  snowLevel: 0,        // how far the first snow has settled (world/winter.js)
  debugSnow: false,
  daylight: 1,         // 0 night to 1 day (daycycle.js)
  caps: 0,             // bottle caps: rat-market currency (systems/burrows.js owns)
  gooseWarn: 0,        // seconds of goose warning left for the HUD (systems/geese.js manages)
  shotPose: null,      // ?shot= pose name in debug mode (main.js sets; systems read)
  debugEye: null,      // optional camera eye height in shot mode only; never changes physics
  carried: null,       // first carried snack, or null
  cheekNuts: [],       // extra nuts; prepared food occupies the whole carry
  timeHours: 17.6,     // starts at golden hour
  rangerAlert: 0,      // seconds the ranger stays mad
  spottedFlash: 0,     // HUD warning timer (dogs)
  hawkFlash: 0,        // HUD warning timer (Hawk Dua - her own line, not the dog's)
  paused: false,
  relocating: false,     // a single active fade/teleport at a time
  catchGrace: 0,         // brief immunity after relocation so no chain netting
  started: false,
  muted: false,
  message: null,       // {text, until} big center toast
  gossipIndex: 0,

  // touch controls (ui/touch.js fills; player.js reads)
  isTouch: false,
  touch: { x: 0, y: 0, sprint: false },  // analog stick: x strafe, y down-positive
  debugShot: false,
  lowQ: false,         // shot-mode / perf fallback: skip PMREM rebakes

  realmGround: {},    // world-specific floor samplers
  respawnPoint: null,  // bandstand roof (landmarks.js sets)
  hollowTreePos: null, // (trees.js sets)
};

// World layout constants (metres). X: east +, Z: south + (north is -Z).
export const MAP = {
  minX: -215, maxX: 215, minZ: -125, maxZ: 125,
  charlesMinX: -58, charlesMaxX: -42,          // Charles Street asphalt band
  garden:  { minX: -205, maxX: -60, minZ: -98, maxZ: 98 },
  common:  { minX: -40,  maxX: 205, minZ: -102, maxZ: 102 },
  lagoon:  { x: -132, z: 0, rx: 26, rz: 54 },
  frogPond:{ x: 95, z: 12, rx: 21, rz: 13.5 },
};

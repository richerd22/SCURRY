// Hand-drawn 2D Boston Common / Public Garden map. Zero network assets.
// Optional G-key / MAP button, ~5 redraws/sec only while open.
// Uses the SAME map dimensions, paths and landmark positions as the world.
import { DEEDS, deedProgress } from '../systems/deeds.js';
import { S, MAP } from '../state.js';
import { PATHS } from '../world/world.js';
import { GARDEN_LAGOON_SHORE,GARDEN_ISLAND_SHORE } from '../world/garden-lagoon-layout.js';
import { mapPoint, mapHeading, mapRealm, waypointBearing } from './map-math.js';
import { LANDMARKS, FIELD_NOTES } from '../systems/discovery-rules.js';
import { MBTA_STATIONS } from '../systems/mbta-rules.js';
import { discoveryProgress } from '../systems/discoveries.js';
import { NUT_CARRY_LIMIT } from '../systems/winter-pantry.js';
import { acornPatchForage, stockedPicnic } from '../systems/food.js';
import { parkShift, PICNIC_HOURS, VENDOR_HOURS } from '../systems/park-shifts.js';

let panel, canvas, note, legend, route, toggle, guide, guideToggle, forage, forageShortcut,
  onOpen, onReturn, selected = null, view = 'overview', open = false, elapsed = 0;
const destinationButtons = new Map();
const forageCards = [];
const MARKERS = LANDMARKS; // shared source of truth for atlas and Field Notes
const PADD = 12;
const hourLabel = hour => (hour % 12 || 12) + (hour >= 12 ? ' PM' : ' AM');
const closedUntil = hours => 'Closed · opens ' + hourLabel(hours.opens);

export function initParkMap({ onOpen: opened, onReturn: returned }) {
  onOpen = opened;
  onReturn = returned;
  panel = document.getElementById('map-panel');
  canvas = document.getElementById('map-canvas');
  note = document.getElementById('map-note');
  legend = document.getElementById('map-legend');
  guide = document.getElementById('map-guide');
  guideToggle = document.getElementById('map-guide-toggle');
  forage = document.getElementById('map-forage');
  forageShortcut = document.getElementById('pantry-forage');
  route = document.getElementById('map-route');
  toggle = document.getElementById('map-toggle');
  const close = document.getElementById('map-close');
  if (!panel || !canvas || !toggle || !close || !legend || !route || !guide || !guideToggle) return;
  for(const entry of FIELD_NOTES){
    const note=document.createElement('div');
    note.setAttribute('role','listitem');
    note.dataset.noteId=entry.id;
    note.textContent='○  '+entry.label;
    guide.appendChild(note);
  }
  const refreshGuide=()=>{
    const progress=discoveryProgress();
    guideToggle.textContent='FIELD NOTES '+progress.count+'/'+progress.total;
    for(const item of guide.children){
      const complete=progress.unlocked.has(item.dataset.noteId);
      item.dataset.found=String(complete);
      item.textContent=(complete?'✓  ':'○  ')+
        FIELD_NOTES.find(x=>x.id===item.dataset.noteId).label;
    }
  };
  const deedList = document.getElementById('map-deeds'), deedItems = deedList.querySelector('ul');
  for (const { name, how } of DEEDS) {
    const item = document.createElement('li'), title = document.createElement('strong');
    title.textContent = name;
    item.append(title, how);
    deedItems.append(item);
  }
  const refreshDeeds = () => {
    const progress = deedProgress();
    DEEDS.forEach((d, i) => { deedItems.children[i].dataset.found = String(progress.done.has(d.id)); });
    deedList.querySelector('p').textContent = progress.complete
      ? 'All ' + progress.total + ' done. There’s something new on the pile in the Hollow.'
      : progress.count + ' of ' + progress.total + ' done. Finish them all and the Hollow will have something to show for it.';
  };
  const viewButtons = {
    overview: document.getElementById('map-overview-toggle'),
    forage: document.getElementById('map-forage-toggle'),
    notes: guideToggle,
    deeds: document.getElementById('map-deeds-toggle'),
  };
  const setView = next => {
    view = next;
    for (const [name, button] of Object.entries(viewButtons))
      button.setAttribute('aria-pressed', String(name === view));
    guide.style.display = view === 'notes' ? 'grid' : 'none';
    canvas.hidden = note.hidden = legend.hidden = view !== 'overview';
    forage.hidden = view !== 'forage';
    deedList.hidden = view !== 'deeds';
    if (view === 'deeds') refreshDeeds();
    if (view === 'notes') refreshGuide();
    if (view === 'overview') draw();
    if (view === 'forage') refreshForage();
  };
  for (const [name, button] of Object.entries(viewButtons))
    button.addEventListener('click', () => setView(name));
  refreshGuide();
  // Build an accessible, stable legend once—not new DOM objects every 5Hz.
  // Numbered pins replace the long inline labels that clipped on phones.
  const entries = MARKERS.map((marker, i) => ({ ...marker, number: String(i + 1) }));
  if (S.hollowTreePos) entries.push({
    id:'hollow-tree', x:S.hollowTreePos.x, z:S.hollowTreePos.z,
    number:'H',label:'HOLLOW TREE'
  });
  // Transit markers are navigable public street entrances, not new
  // Field Notes. The notes list grows compatibly with existing v1 saves.
  for(const station of MBTA_STATIONS){
    entries.push({id:'station-'+station.id,number:'T',transit:true,
      x:station.surfaceX,z:station.surfaceZ,label:station.name+' T'});
  }
  for (const entry of entries) {
    const item = document.createElement('button');
    item.type='button';
    item.className='map-destination';
    item.textContent = entry.number + '  ' + entry.label;
    item.dataset.noteId = entry.transit?'':entry.id;
    item.dataset.transit = entry.transit?'true':'false';
    item.dataset.found = entry.transit?'true':'false';
    item.setAttribute('aria-label', 'Track ' + entry.label);
    bindDestination(item, entry);
    legend.appendChild(item);
  }
  const vendor = S.vendor;
  const destinations = [{
    label: 'Acorn patch', kind: 'Gather · Up to +' + NUT_CARRY_LIMIT,
    hint: 'Fill your cheeks, then bury the haul. Leave the patch so acorns can regrow.',
    availability: () => {
      const { count, target } = acornPatchForage();
      return count
        ? { target, status: count + (count === 1 ? ' acorn ready' : ' acorns ready') }
        : { status: 'Regrowing · check back later' };
    },
  }];
  if (S.blankets.length) destinations.push({
    label: 'Picnic lawn', kind: 'Snatch · +2 each',
    hint: 'Follow the arrow to the nearest stocked blanket. Wait until the owners look away.',
    availability: () => {
      if (!parkShift(S.timeHours).picnics) return { status: closedUntil(PICNIC_HOURS) };
      const target = stockedPicnic();
      return target ? { target, status: 'Food on the blanket' } : { status: 'No food on the blankets' };
    },
  });
  if (vendor) destinations.push({
    label: 'Pretzel cart', kind: 'Beg · +2 each', arrivalDistance: vendor.reach,
    hint: 'Ask the vendor for a pretzel, then wait for it to land.',
    availability: () => {
      if (!parkShift(S.timeHours).vendor) return { status: closedUntil(VENDOR_HOURS) };
      return { target: vendor, status: vendor.cooldown > 0 ? 'Making another pretzel' : 'Vendor ready' };
    },
  });
  for (const entry of destinations) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'forage-destination';
    const kind = document.createElement('span');
    kind.className = 'forage-method';
    kind.textContent = entry.kind;
    const title = document.createElement('strong');
    title.textContent = entry.label;
    const status = document.createElement('span');
    status.className = 'forage-status';
    const hint = document.createElement('span');
    hint.textContent = entry.hint;
    item.append(kind, title, status, hint);
    item.setAttribute('aria-label', 'Track ' + entry.label);
    status.id = 'forage-status-' + forageCards.length;
    item.setAttribute('aria-describedby', status.id);
    bindDestination(item, entry);
    forageCards.push({ item, status, entry });
    document.getElementById('forage-destinations').appendChild(item);
  }
  route.addEventListener('click', () => {
    selectDestination(null);
  });
  if (S.isTouch) toggle.textContent = 'MAP';

  const toggleMap = (initial = 'overview') => {
    if (!S.started || S.paused || S.relocating) return;
    if (open) return hide(true);
    open = true;
    document.body.classList.add('atlas-open');
    panel.style.display = 'block';
    panel.setAttribute('aria-hidden', 'false');
    toggle.setAttribute('aria-expanded', 'true');
    forageShortcut.setAttribute('aria-expanded', 'true');
    panel.scrollTop = 0;
    setView(initial);
    refreshGuide();
    updateRoute();
    onOpen?.();
    viewButtons[initial].focus({ preventScroll: true });
  };
  toggle.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation(); toggleMap();
  });
  forageShortcut.addEventListener('click', () => toggleMap('forage'));
  close.addEventListener('click', () => hide(true));
  document.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyG' || event.repeat || event.altKey || event.ctrlKey ||
        event.metaKey || !S.started || S.paused) return;
    event.preventDefault();
    toggleMap();
  });
  window.addEventListener('resize', () => { if (open) draw(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('pagehide', () => hide());
}
function bindDestination(button, entry) {
  destinationButtons.set(button, entry);
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    if (selected !== entry && entry.availability && !entry.availability().target) return;
    selectDestination(selected === entry ? null : entry);
    hide(true);
  });
}
function refreshForage() {
  for (const { item, status, entry } of forageCards) {
    const availability = entry.availability();
    status.textContent = availability.status;
    status.dataset.ready = String(!!availability.target);
    item.disabled = !availability.target && selected !== entry;
  }
}
const resolveDestination = entry => entry.availability ? entry.availability() : { target: entry };
function selectDestination(entry) {
  selected = entry;
  for (const [button, target] of destinationButtons)
    button.setAttribute('aria-pressed', String(target === selected));
  updateRoute();
}
function hide(asPlayer = false) {
  if (!open) return;
  open = false;
  document.body.classList.remove('atlas-open');
  if (panel) { panel.style.display = 'none'; panel.setAttribute('aria-hidden','true'); }
  toggle?.setAttribute('aria-expanded','false');
  forageShortcut?.setAttribute('aria-expanded', 'false');
  updateRoute();
  if (asPlayer) {
    toggle.focus({ preventScroll: true });
    onReturn?.();
  }
}
export const isParkMapOpen = () => open;
export function closeParkMap(asPlayer = false) {
  if (!open) return false;
  hide(asPlayer);
  return true;
}
export function updateParkMap(dt) {
  if (!open && !selected) return;
  elapsed += dt;
  if (elapsed < 0.2) return;
  elapsed = 0;
  if (open) {
    if (view === 'notes') {
      const progress=discoveryProgress();
      guideToggle.textContent='FIELD NOTES '+progress.count+'/'+progress.total;
      for(const item of guide.children){
        const yes=progress.unlocked.has(item.dataset.noteId);
        if(item.dataset.found!==String(yes)){
          item.dataset.found=String(yes);
          item.textContent=(yes?'✓  ':'○  ')+
            FIELD_NOTES.find(x=>x.id===item.dataset.noteId).label;
        }
      }
    } else if (view === 'overview') draw();
  }
  updateRoute();
}
function updateRoute() {
  if (!route) return;
  const p=S.player;
  const eligible=selected && p.pos && !mapRealm(p) && S.started && !S.paused && !open;
  route.style.display=eligible?'block':'none';
  route.setAttribute('aria-hidden',String(!eligible));
  if (!eligible) return;
  const { target, status } = resolveDestination(selected);
  if (target) {
    const nav=waypointBearing(p.pos.x,p.pos.z,p.yaw,target.x,target.z);
    const nearby=nav.distance<(selected.arrivalDistance ?? (selected.availability ? 1 : 4));
    route.textContent=(nearby?'✓':nav.arrow)+'  '+selected.label+'  ·  '+
      (nearby?'ARRIVED':Math.ceil(nav.distance)+'m')+'  ×';
  } else route.textContent=selected.label+'  ·  '+status+'  ×';
  route.setAttribute('aria-label','Clear waypoint to '+selected.label);
}
function draw() {
  if (!canvas || !open || view !== 'overview' || !S.player.pos) return;
  const w = Math.max(240, Math.round(canvas.clientWidth || 460));
  const h = Math.max(220, Math.round(w * 0.62));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pxW = Math.round(w * dpr), pxH = Math.round(h * dpr);
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW; canvas.height = pxH;
    canvas.style.height = h + 'px';
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#101b17'; ctx.fillRect(0, 0, w, h);

  const realm = mapRealm(S.player);
  if (realm) {
    if (legend) legend.style.display = 'none';
    ctx.fillStyle = '#c6dbbd'; ctx.textAlign = 'center';
    ctx.font = '700 17px "Barlow Semi Condensed", sans-serif';
    ctx.fillText(realm, w / 2, h / 2 - 28);
    ctx.font = '12px "Barlow Semi Condensed", sans-serif';
    ctx.fillStyle = '#94ae96';
    ctx.fillText('THIS ATLAS COVERS THE COMMON + GARDEN', w/2, h/2 + 5);
    ctx.fillText(S.player.inMBTA?'EXIT AT A STATION OR RETURN VIA THE RATS':
      'FIND A BURROW EXIT TO RETURN TO THE PARK', w/2, h/2 + 27);
    note.textContent = S.player.inMBTA?
      'You are on the T. Find a station stair or the rat passage to return.':
      'You are beyond the park map. Follow the burrow doors to return.';
    return;
  }

  if (legend) legend.style.display = 'grid';
  const visited = discoveryProgress().unlocked;
  for (const item of legend.children) {
    // T stations are permanent waypoints, never discoverable pins.
    if(item.dataset.transit==='true')continue;
    const found = visited.has(item.dataset.noteId);
    if (item.dataset.found !== String(found)) {
      item.dataset.found = String(found);
      item.setAttribute('aria-label',
        (found ? 'Visited, track ' : 'Track ') + item.textContent);
    }
  }
  const p = (x, z) => mapPoint(x, z, MAP, w, h, PADD);
  function rect(x0, z0, x1, z1, color, border = null) {
    const a = p(x0,z0), b = p(x1,z1);
    ctx.fillStyle = color; ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);
    if (border) {
      ctx.strokeStyle = border; ctx.lineWidth = 1;
      ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
    }
  }
  // Actual map bounds: Public Garden at west, Common at east, Charles St.
  rect(MAP.garden.minX, MAP.garden.minZ, MAP.garden.maxX, MAP.garden.maxZ, '#305542', '#7a936e');
  rect(MAP.common.minX, MAP.common.minZ, MAP.common.maxX, MAP.common.maxZ, '#365b3d', '#9daf74');
  rect(MAP.charlesMinX, MAP.minZ, MAP.charlesMaxX, MAP.maxZ, '#414843');
  // Painted path network comes directly from world.js: no independently
  // maintained guesses about where the Mall and crossing paths run.
  ctx.strokeStyle = '#b3ab88'; ctx.lineWidth = Math.max(1.5, w/210);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const path of PATHS) {
    ctx.beginPath();
    for (let i=0;i<path.length;i++) {
      const q = p(path[i][0],path[i][1]);
      if (i) ctx.lineTo(q.x,q.y); else ctx.moveTo(q.x,q.y);
    }
    ctx.stroke();
  }
  function pond(e, fill) {
    const c = p(e.x,e.z), edge = p(e.x+e.rx,e.z+e.rz);
    ctx.beginPath(); ctx.ellipse(c.x,c.y,edge.x-c.x,edge.y-c.y,0,0,Math.PI*2);
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = '#a6bbc0'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.beginPath();
  GARDEN_LAGOON_SHORE.forEach(([x,z],i)=>{
    const q=p(x,z);i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y);
  });
  ctx.closePath();ctx.fillStyle='#39717a';ctx.fill();
  ctx.strokeStyle='#a6bbc0';ctx.lineWidth=1;ctx.stroke();
  ctx.beginPath();
  GARDEN_ISLAND_SHORE.forEach(([x,z],i)=>{
    const q=p(x,z);i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y);
  });
  ctx.closePath();ctx.fillStyle='#305542';ctx.fill();ctx.stroke();
  pond(MAP.frogPond,'#457782');
  ctx.textAlign = 'center'; ctx.fillStyle = '#9fbe9b';
  ctx.font = '700 '+Math.max(9,Math.min(13,w/48))+'px "Barlow Semi Condensed", sans-serif';
  const garden = p(-138,-56), common = p(70,85);
  ctx.fillText('PUBLIC GARDEN',garden.x,garden.y);
  ctx.fillText('BOSTON COMMON',common.x,common.y);
  // Compact numbered pins, read via the two-column legend below the map.
  // This avoids unreadable overlapping or clipped landmark names on iPhone.
  function pin(x, z, text, fill = '#e7cc87') {
    const q = p(x,z);
    ctx.beginPath();ctx.arc(q.x,q.y,7.5,0,Math.PI*2);
    ctx.fillStyle = fill;ctx.fill();
    ctx.strokeStyle = '#17231c';ctx.lineWidth = 1.5;ctx.stroke();
    ctx.textAlign='center';ctx.fillStyle='#1a251b';
    ctx.font='700 9px "Barlow Semi Condensed",sans-serif';
    ctx.fillText(text,q.x,q.y+3);
  }
  MARKERS.forEach((marker,i) => pin(marker.x,marker.z,String(i+1),
    selected?.number===String(i+1)?'#fff8b2':
      visited.has(marker.id)?'#bfe7a2':'#e7cc87'));
  if (S.hollowTreePos) pin(S.hollowTreePos.x,S.hollowTreePos.z,'H',
    selected?.number==='H'?'#fff8b2':
      visited.has('hollow-tree')?'#bfe7a2':'#edb57d');
  for(const station of MBTA_STATIONS) {
    pin(station.surfaceX,station.surfaceZ,'T',
      selected?.id==='station-'+station.id?'#fff8b2':'#d6cbe9');
  }
  const forageTarget = selected && !selected.number && resolveDestination(selected).target;
  if (forageTarget) pin(forageTarget.x, forageTarget.z, 'F', '#fff8b2');
  // Squirrel marker: camera forward is (-sin(yaw), -cos(yaw)).
  const q=p(S.player.pos.x,S.player.pos.z), dir=mapHeading(S.player.yaw);
  const side={x:-dir.z,z:dir.x}, r=8;
  ctx.fillStyle='#f5dfab'; ctx.strokeStyle='#152419'; ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(q.x+dir.x*r,q.y+dir.z*r);
  ctx.lineTo(q.x-dir.x*r*.58+side.x*r*.55,q.y-dir.z*r*.58+side.z*r*.55);
  ctx.lineTo(q.x-dir.x*r*.58-side.x*r*.55,q.y-dir.z*r*.58-side.z*r*.55);
  ctx.closePath();ctx.fill();ctx.stroke();
  ctx.textAlign='left';ctx.fillStyle='#c8dab0';ctx.font='700 12px "Barlow Semi Condensed",sans-serif';
  ctx.fillText('N ↑', 14, 22);
  note.textContent = S.isTouch
    ? 'YOU ARE THE GOLD ARROW · North up · tap MAP to close'
    : 'YOU ARE THE GOLD ARROW · North up · press G to close';
}

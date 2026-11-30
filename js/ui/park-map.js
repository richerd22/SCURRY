// Hand-drawn 2D Boston Common / Public Garden map. Zero network assets.
// Optional G-key / MAP button, ~5 redraws/sec only while open.
// Uses the SAME map dimensions, paths and landmark positions as the world.
import { S, MAP } from '../state.js';
import { PATHS } from '../world/world.js';
import { GARDEN_LAGOON_SHORE,GARDEN_ISLAND_SHORE } from '../world/garden-lagoon-layout.js';
import { mapPoint, mapHeading, mapRealm, waypointBearing } from './map-math.js';
import { LANDMARKS, FIELD_NOTES } from '../systems/discovery-rules.js';
import { MBTA_STATIONS } from '../systems/mbta-rules.js';
import { discoveryProgress } from '../systems/discoveries.js';

let panel, canvas, note, legend, route, toggle, guide, guideToggle,
  selected = null, guideOpen=false, open = false, elapsed = 0;
const MARKERS = LANDMARKS; // shared source of truth for atlas and Field Notes
const PADD = 12;

export function initParkMap() {
  panel = document.getElementById('map-panel');
  canvas = document.getElementById('map-canvas');
  note = document.getElementById('map-note');
  legend = document.getElementById('map-legend');
  guide = document.getElementById('map-guide');
  guideToggle = document.getElementById('map-guide-toggle');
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
  guideToggle.addEventListener('click',event=>{
    event.preventDefault();event.stopPropagation();
    guideOpen=!guideOpen;
    guide.style.display=guideOpen?'grid':'none';
    canvas.style.display=guideOpen?'none':'block';
    note.style.display=guideOpen?'none':'block';
    legend.style.display=guideOpen?'none':'grid';
    guideToggle.setAttribute('aria-pressed',String(guideOpen));
    refreshGuide();
    if(!guideOpen)draw();
  });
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
    item.setAttribute('aria-pressed', 'false');
    item.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation();
      selected = selected === entry ? null : entry;
      for (const button of legend.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(button === item && !!selected));
      hide();
      updateRoute();
      toggle.focus();
    });
    legend.appendChild(item);
  }
  route.addEventListener('click', () => {
    selected=null;
    for(const button of legend.querySelectorAll('button'))
      button.setAttribute('aria-pressed','false');
    updateRoute();
  });
  if (S.isTouch) toggle.textContent = 'MAP';

  const toggleMap = () => {
    if (!S.started || S.paused) return;
    open = !open;
    if(open){
      guideOpen=false;
      guide.style.display='none';
      canvas.style.display='block';
      note.style.display='block';
      guideToggle.setAttribute('aria-pressed','false');
      refreshGuide();
    }
    panel.style.display = open ? 'block' : 'none';
    panel.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-expanded', String(open));
    if (open) draw();
    updateRoute();
  };
  toggle.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation(); toggleMap();
  });
  close.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation(); toggleMap();
  });
  document.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyG' || event.repeat || !S.started || S.paused) return;
    event.preventDefault();
    toggleMap();
  });
  window.addEventListener('resize', () => { if (open) draw(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('pagehide', hide);
}
function hide() {
  open = false;
  if (panel) { panel.style.display = 'none'; panel.setAttribute('aria-hidden','true'); }
  toggle?.setAttribute('aria-expanded','false');
  updateRoute();
}
export function closeParkMap() {
  if (!open) return false;
  hide();
  return true;
}
export function updateParkMap(dt) {
  if (!open && !selected) return;
  elapsed += dt;
  if (elapsed < 0.2) return;
  elapsed = 0;
  if (open) {
    if (guideOpen) {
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
    } else draw();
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
  const nav=waypointBearing(p.pos.x,p.pos.z,p.yaw,selected.x,selected.z);
  const nearby=nav.distance<4;
  route.textContent=(nearby?'✓':nav.arrow)+'  '+selected.label+'  ·  '+
    (nearby?'ARRIVED':Math.ceil(nav.distance)+'m')+'  ×';
  route.setAttribute('aria-label','Clear waypoint to '+selected.label);
}
function draw() {
  if (!canvas || !open || guideOpen || !S.player.pos) return;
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
    ctx.font = '700 17px ui-monospace, monospace';
    ctx.fillText(realm, w / 2, h / 2 - 28);
    ctx.font = '12px ui-monospace, monospace';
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
  ctx.font = '700 '+Math.max(9,Math.min(13,w/48))+'px ui-monospace, monospace';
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
    ctx.font='700 9px ui-monospace,monospace';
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
  // Squirrel marker: camera forward is (-sin(yaw), -cos(yaw)).
  const q=p(S.player.pos.x,S.player.pos.z), dir=mapHeading(S.player.yaw);
  const side={x:-dir.z,z:dir.x}, r=8;
  ctx.fillStyle='#f5dfab'; ctx.strokeStyle='#152419'; ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(q.x+dir.x*r,q.y+dir.z*r);
  ctx.lineTo(q.x-dir.x*r*.58+side.x*r*.55,q.y-dir.z*r*.58+side.z*r*.55);
  ctx.lineTo(q.x-dir.x*r*.58-side.x*r*.55,q.y-dir.z*r*.58-side.z*r*.55);
  ctx.closePath();ctx.fill();ctx.stroke();
  ctx.textAlign='left';ctx.fillStyle='#c8dab0';ctx.font='700 12px ui-monospace,monospace';
  ctx.fillText('N ↑', 14, 22);
  note.textContent = S.isTouch
    ? 'YOU ARE THE GOLD ARROW · North up · tap MAP to close'
    : 'YOU ARE THE GOLD ARROW · North up · press G to close';
}

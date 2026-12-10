// Pure wildlife registry and reactions. Species are observations, not claims
// that rabbits/rats are always visible at these exact GPS locations.
export const WILDLIFE_SPAWNS=Object.freeze([
  ['squirrel',12,-32],['squirrel',56,-76],['squirrel',105,-42],
  ['squirrel',170,58],['squirrel',24,72],['squirrel',-98,-54],
  ['squirrel',-185,52],['squirrel',-93,46],['squirrel',-155,-86],
  ['rabbit',184,72],['rabbit',-187,68],['rabbit',-95,76],['rabbit',40,60],
  ['rat',110,-28],
  ['burrow-rat',3000,3000],['burrow-rat',3033,3010],
  ['burrow-rat',2968,2990],['burrow-rat',3044,3003],
  ['burrow-squirrel',3000,3000],['burrow-squirrel',3000,3020],
  ['burrow-squirrel',2977,3000],
]);
// Dogs expose either {pos:Vector3} records or bare position vectors.
function nearestDog(x,z,dogs,range=Infinity) {
  let best=range,nearest=null;
  for(const d of dogs) {
    if(d?.mesh?.visible===false)continue;
    const p=d?.pos||d;
    if(!Number.isFinite(p?.x)||!Number.isFinite(p?.z))continue;
    const distance=Math.hypot(p.x-x,p.z-z);
    if(distance<best){best=distance;nearest=p;}
  }
  return nearest;
}
export function nearestThreatDistance(x,z,dogs=[]) {
  const nearest=nearestDog(x,z,dogs);
  return nearest?Math.hypot(nearest.x-x,nearest.z-z):Infinity;
}
// One nocturnal surface rat may investigate loose food, never food being
// carried, hidden picnic food, or anything outside a short local radius.
export function nearestRatSnack(x,z,foods=[],range=5) {
  if(!Number.isFinite(x)||!Number.isFinite(z)||!(range>0))return null;
  let best=null,bd=range;
  for(const f of foods){
    if(!f||f.mesh?.visible===false||f.steal||!Number.isFinite(f.x)||!Number.isFinite(f.z))continue;
    const d=Math.hypot(f.x-x,f.z-z);
    if(d<bd){best=f;bd=d;}
  }
  return best;
}
export function wildlifeResponse(kind, distance, pace, dogDistance, carryingFood) {
  if(![distance,pace].every(Number.isFinite)||distance<0||
    !(Number.isFinite(dogDistance)||dogDistance===Infinity))return 'idle';
  if(kind==='burrow-rat')return 'idle';
  if(dogDistance<4.5)return 'flee';
  if(kind==='rabbit'&&(distance<2.3||(distance<5&&pace>2)))return 'flee';
  if(kind==='squirrel'&&distance<1.35&&pace>4)return 'flee';
  if(kind==='rat'&&distance<4)return 'flee';
  if(kind==='squirrel'&&carryingFood&&distance<5)return 'curious';
  return 'idle';
}

export function wildlifeEncounter(actor,player,pace,dogs=[],carryingFood=false,out={}) {
  const distance=Math.hypot(player.x-actor.x,player.z-actor.z);
  const playerResponse=wildlifeResponse(actor.kind,distance,pace,Infinity,carryingFood);
  const playerThreat=playerResponse==='flee'&&!actor.calm;
  const dog=nearestDog(actor.x,actor.z,dogs,
    playerThreat?Math.min(4.5,distance):4.5);
  out.response=dog?'flee':playerResponse;
  out.threat=dog||(playerThreat?player:null);
  return out;
}

export function wildlifeEscapeHeading(x,z,threat,fallback) {
  const dx=x-threat.x,dz=z-threat.z;
  return Math.hypot(dx,dz)>.001?Math.atan2(dz,dx):fallback;
}

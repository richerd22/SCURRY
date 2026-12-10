export const RANGER_SEARCH_SECONDS=3;

export function rangerCanPursue(player,grounded) {
  return grounded&&!player.climbing&&!player.onSwanBoat&&!player.inHollow&&!player.inBurrow&&
    !player.inFenway&&!player.inGarden&&!player.inCityHall&&!player.inEsplanade&&!player.inMBTA;
}

export function nextRangerState(state,stumble,catchable,distance,alert,searchTime) {
  if(stumble>0)return 'patrol';
  if(catchable&&(distance<6.5||(alert>0&&distance<30)))return 'chase';
  if(state==='chase'||(state==='investigate'&&searchTime>0))return 'investigate';
  return 'patrol';
}

export function rangerPursuitTarget(state,player,lastSeen) {
  return state==='chase'?player:state==='investigate'?lastSeen:null;
}

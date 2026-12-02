export const BEG_SECONDS=1.25;
export const BEG_HEIGHT=1.8;

export function canBegFrom(actor,player) {
  return actor.mesh.visible&&!player.onSwanBoat&&!player.inBurrow&&!player.inHollow&&
    !player.inFenway&&!player.inGarden&&!player.inCityHall&&!player.inEsplanade&&!player.inMBTA&&
    Math.hypot(player.pos.x-actor.x,player.pos.z-actor.z)<actor.reach&&
    Math.abs(player.pos.y-actor.groundY)<BEG_HEIGHT;
}

export function attentionYaw(pathYaw,pause,lookYaw) {
  return pause>0?lookYaw:pathYaw;
}

export function picnicOwnerYaw(baseYaw,lookingAway,side) {
  return baseYaw+(lookingAway?.76*side:0);
}

// Pure, repeatable tree-climb eligibility. Keep jump velocity in player.js.
// Brief post-jump regrab cooldown prevents launch -> instant trunk grab.
// A tree-top dismount only succeeds if an actual elevated walk surface is
// present. Without this rule, the legacy surface query can fall back to lawn
// and instantly teleport a squirrel from 6–10 metres high to ground level.
export function mayTransferToCanopy(climbFeetY, supportY, canopyY) {
  return Number.isFinite(climbFeetY) && Number.isFinite(supportY) &&
    Number.isFinite(canopyY) && supportY >= Math.max(climbFeetY, canopyY - 1.0) &&
    supportY <= climbFeetY + 1.6;
}

export function mayAttachToTrunk(player, tree, approach) {
  if (!tree || player.climbing || player.climbRegrab > 0) return false;
  // Already up on this crown: walk across it instead of grabbing the trunk
  // hidden in the leaves below.
  if (tree.crown && player.pos.y >= tree.crown.y - 0.15) return false;
  if (player.pos.y + 0.25 <= tree.gy - 0.2 || player.pos.y >= tree.trunkTop - 0.5) return false;
  if (!player.grounded && player.pos.y <= tree.gy + 0.3) return false;
  return approach > (player.grounded ? 0.65 : 0.5);
}

export function trunkContactRadius(tree, bodyRadius) {
  return tree.trunkRadius + bodyRadius;
}

export function findTrunkGrip(player, trees, wx, wz, bodyRadius) {
  const speed = Math.hypot(wx, wz);
  if (speed < 0.25 || player.climbing || player.climbRegrab > 0) return null;
  let nearest = null, gap = 0.08;
  for (const tree of trees) {
    if (tree === player.climbDismount) continue;
    const dx = tree.x - player.pos.x, dz = tree.z - player.pos.z;
    const distance = Math.hypot(dx, dz);
    const clearance = Math.abs(distance - trunkContactRadius(tree, bodyRadius));
    if (!(clearance < gap) || !distance) continue;
    const approach = (dx * wx + dz * wz) / (distance * speed);
    if (mayAttachToTrunk(player, tree, approach)) {
      nearest = tree;
      gap = clearance;
    }
  }
  return nearest;
}

export function climbJumpHeading(climbAngle, yaw) {
  // A jump aimed into the trunk still dismounts cleanly away from the bark.
  const lookingOut = -Math.cos(yaw - climbAngle);
  return lookingOut >= 0.3 ? yaw + Math.PI : climbAngle;
}

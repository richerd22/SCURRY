// SCURRY - a soft, reachable long-term goal for the squirrel's stash.
// The park remains free-roam after completion; this only makes the existing
// winter meter legible and gives a few earned moments along the way.

export const WINTER_PANTRY_GOAL = 60;
export const WINTER_PANTRY_MILESTONES = Object.freeze([15, 30, 45, WINTER_PANTRY_GOAL]);
export const NUT_CARRY_LIMIT = 3;

export const ACORN_PATCH = {
  x: 32, z: 37,
  spots: [[30, 35], [32, 38], [29, 40], [33, 34], [35, 38]],
};

export function pantryFoodValue(type) {
  if (type === 'croissant') return 3;
  if (type === 'pretzel' || type === 'sandwich' || type === 'popcorn') return 2;
  return 1;
}

export const isPantryNut = type => type === 'acorn' || type === 'peanut';

export function pantryCarryValue(type, extraNuts) {
  return type ? pantryFoodValue(type) + extraNuts : 0;
}

export function pantryProgress(stash) {
  const safe = Number.isFinite(stash) ? Math.max(0, Math.floor(stash)) : 0;
  return { stored: safe, goal: WINTER_PANTRY_GOAL, complete: safe >= WINTER_PANTRY_GOAL };
}

// Return only a newly crossed milestone. If a premium food crosses more than
// one threshold, celebrate the furthest one rather than stacking toasts.
export function crossedPantryMilestone(before, after) {
  const from = pantryProgress(before).stored;
  const to = pantryProgress(after).stored;
  let crossed = null;
  for (const milestone of WINTER_PANTRY_MILESTONES) {
    if (from < milestone && to >= milestone) crossed = milestone;
  }
  return crossed;
}

export function pantryMilestoneMessage(milestone) {
  if (milestone === WINTER_PANTRY_GOAL)
    return 'WINTER PANTRY READY — 60 snacks stored. Boston is still yours.';
  const percent = Math.round(milestone / WINTER_PANTRY_GOAL * 100);
  return 'winter pantry: ' + milestone + ' / ' + WINTER_PANTRY_GOAL + ' — ' + percent + '% stocked.';
}

// Pure rules for the first snow (rendering lives in world/winter.js).
const SETTLE_SECONDS = 50;  // the ending: slow enough to watch
const MELT_SECONDS = 4;     // the settings switch: quick enough to feel

export function approachSnow(level, target, dt, instant = false) {
  if (instant) return target;
  return target > level ? Math.min(target, level + dt / SETTLE_SECONDS)
    : Math.max(target, level - dt / MELT_SECONDS);
}
export const isUnderCover = p => !!(p.inHollow || p.inBurrow || p.inGarden || p.inMBTA);

import { MAP } from '../state.js';
import { lagoonWaterClearance } from '../world/garden-lagoon-layout.js';
import { MBTA_ORIGIN, MBTA_STATIONS, transitCrowdLevel } from './mbta-rules.js';

const charlesCenter = (MAP.charlesMinX + MAP.charlesMaxX) / 2;
const {garden, common} = MAP;
const streetSegments = [
  [charlesCenter, MAP.minZ, charlesCenter, MAP.maxZ],
  [garden.minX, garden.minZ, garden.minX, garden.maxZ],
  [garden.minX, garden.minZ, garden.maxX, garden.minZ],
  [garden.minX, garden.maxZ, garden.maxX, garden.maxZ],
  [common.maxX, common.minZ, common.maxX, common.maxZ],
  [common.minX, common.minZ, common.maxX, common.minZ],
  [common.minX, common.maxZ, common.maxX, common.maxZ],
];

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const fade = (distance, radius) => {
  const t = clamp(1 - distance / radius, 0, 1);
  return t * t * (3 - 2 * t);
};
const pan = (p, dx, dz) =>
  (Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz) / Math.max(8, Math.hypot(dx, dz));

export function sampleAudioZones(p, hour, lowQ) {
  const result = { hour, lowQ, wind: 0.7, water: 0, street: 0, transit: 0,
    waterPan: 0, streetPan: 0, transitPan: 0, enclosed: 0, undergroundT: !!p.inMBTA };
  if (!p.pos) return result;
  const {x, y, z} = p.pos;
  const trainsRunning = transitCrowdLevel(hour) !== 'maintenance';
  if (p.inMBTA) {
    result.wind = 0;
    result.enclosed = 0.78;
    if (trainsRunning) {
      result.transit = 0.92;
      result.transitPan = pan(p, 0, MBTA_ORIGIN.z - 6 - z);
    }
    return result;
  }
  if (p.inBurrow || p.inHollow) {
    result.wind = 0;
    result.enclosed = p.inBurrow ? 1 : 0.72;
    return result;
  }
  if (p.inFenway || p.inGarden || p.inCityHall || p.inEsplanade) return result;

  const lagoon = MAP.lagoon;
  if (Math.abs(x - lagoon.x) < lagoon.rx + 39 && Math.abs(z - lagoon.z) < lagoon.rz + 39) {
    const shore = lagoonWaterClearance(x, z);
    result.water = fade(Math.hypot(Math.max(0, -shore), Math.max(0, y - 1)), 32);
    const along = clamp(z, lagoon.z - lagoon.rz * 0.8, lagoon.z + lagoon.rz * 0.8);
    result.waterPan = pan(p, lagoon.x - x, along - z) * fade(Math.max(0, shore), 13);
  }
  let streetWeight = 0;
  for (const [minX, minZ, maxX, maxZ] of streetSegments) {
    const dx = clamp(x, minX, maxX) - x, dz = clamp(z, minZ, maxZ) - z;
    const gain = fade(Math.hypot(dx, dz), 42);
    if (!gain) continue;
    const weight = gain * gain;
    result.street = Math.max(result.street, gain);
    result.streetPan += weight * pan(p, dx, dz);
    streetWeight += weight;
  }
  if (streetWeight) result.streetPan /= streetWeight;
  result.wind = 0.48 + Math.min(0.44, Math.max(0, y) * 0.09);

  if (!trainsRunning) return result;
  for (const s of MBTA_STATIONS) {
    const sx = s.surfaceX - x, sz = s.surfaceZ - z;
    const amount = fade(Math.hypot(sx, sz, y), 40) * 0.64;
    if (amount > result.transit) {
      result.transit = amount;
      result.transitPan = pan(p, sx, sz);
    }
  }
  return result;
}

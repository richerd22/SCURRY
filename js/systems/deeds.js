// SCURRY - squirrel deeds: twelve small things worth doing in the park.
// Optional and remembered locally. Finishing them all puts a golden acorn on
// the Hollow's pile.
import { S } from '../state.js';

export const DEEDS_KEY = 'scurry-deeds-v1';
export const DEEDS = Object.freeze([
  { id: 'cheeks', name: 'Full cheeks', how: 'Bury three nuts at once' },
  { id: 'smooth', name: 'Smooth operator', how: 'Snatch picnic food while nobody is looking' },
  { id: 'bench', name: 'Best seat in Boston', how: 'Perch on a bench or a picnic blanket' },
  { id: 'swan', name: 'Swan passenger', how: 'Ride a Swan Boat' },
  { id: 'charlie', name: 'Charlie on the T', how: 'Get down to the subway platform' },
  { id: 'trade', name: 'Black market', how: 'Trade three bottle caps at the Rat Exchange' },
  { id: 'snoot', name: 'Boop the snoot', how: 'Bite an off-leash dog on the nose' },
  { id: 'ankle', name: 'Ankle biter', how: 'Bite the ranger before the net lands' },
  { id: 'crow', name: 'It remembers', how: 'Boop a crow' },
  { id: 'hawk', name: 'Not today, hawk', how: 'Bite Hawk Dua as she dives' },
  { id: 'dawn', name: 'Night shift', how: 'Stay out until six in the morning' },
  { id: 'historian', name: 'Park historian', how: 'Find every field note' },
]);
const KNOWN = new Set(DEEDS.map(d => d.id));
const done = new Set();
let announce = () => {};

export function initDeeds(onDeed) {
  announce = onDeed || announce;
  done.clear();
  try {
    const doc = JSON.parse(localStorage.getItem(DEEDS_KEY));
    if (doc?.v === 1 && Array.isArray(doc.ids)) for (const id of doc.ids) if (KNOWN.has(id)) done.add(id);
  } catch (_) { /* a fresh list */ }
}
export function deed(id) {
  if (!KNOWN.has(id) || done.has(id) || S.debugShot) return false;
  done.add(id);
  try { localStorage.setItem(DEEDS_KEY, JSON.stringify({ v: 1, ids: [...done] })); } catch (_) { /* session only */ }
  announce(DEEDS.find(d => d.id === id), done.size);
  return true;
}
export const deedProgress = () => ({ done, count: done.size, total: DEEDS.length, complete: done.size === DEEDS.length });

// Things you are, rather than things you press.
export function updateDeeds(notes) {
  const P = S.player;
  if (P.perch) deed('bench');
  if (P.onSwanBoat) deed('swan');
  if (P.inMBTA) deed('charlie');
  if (S.save?.currentRunDays > 0) deed('dawn');
  if (notes.total > 0 && notes.count >= notes.total) deed('historian');
}

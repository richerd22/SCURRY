// SCURRY - player settings. Kept apart from the save, so a damaged or blocked
// store costs a preference and never a pantry.
import { S } from '../state.js';

export const SETTINGS_KEY = 'scurry-settings-v1';
export const DEFAULTS = Object.freeze({ sound: 1, music: .6, look: 1, invertY: false, snow: true });
const RANGES = { sound: [0, 1], music: [0, 1], look: [.4, 2.2] };

export function cleanSettings(raw) {
  const out = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, [min, max]] of Object.entries(RANGES))
    if (Number.isFinite(raw[key])) out[key] = Math.min(max, Math.max(min, raw[key]));
  for (const key of ['invertY', 'snow']) if (typeof raw[key] === 'boolean') out[key] = raw[key];
  return out;
}
export function loadSettings() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch (_) { /* play with defaults */ }
  return Object.assign(S.settings, cleanSettings(raw));
}
export function changeSetting(key, value) {
  Object.assign(S.settings, cleanSettings({ ...S.settings, [key]: value }));
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(S.settings)); } catch (_) { /* this session only */ }
}
// One place for turning a drag into a look, shared by mouse and thumb.
export function turnHead(player, dx, dy, sensitivity) {
  const s = sensitivity * S.settings.look;
  player.yaw -= dx * s;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - dy * s * (S.settings.invertY ? -1 : 1)));
}

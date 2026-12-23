const local = typeof location !== 'undefined' &&
  /^(localhost|127\.0\.0\.1)$/.test(location.hostname) &&
  new URLSearchParams(location.search).has('qa') &&
  new URLSearchParams(location.search).has('diag');

export const sweepTargets = new Map();

export function registerSweepTarget(realm, name, kind, a, b, meshes, path = [a, b]) {
  if (!local) return;
  const targets = sweepTargets.get(realm) || [];
  targets.push({name, kind, path, meshes});
  sweepTargets.set(realm, targets);
}

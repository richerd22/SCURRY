import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const fromRoot = path => new URL('../'+path,import.meta.url);
const read = path => readFileSync(fromRoot(path),'utf8');
const retired = ['garden','fenway','fenway-neighborhood','cityhall','hatchshell'];
const realms = ['garden','fenway','fenwayhood','cityhall','esplanade'];

test('destination art does not ship or load the retired external models', () => {
  const entries=JSON.parse(read('assets/model-provenance.json')).assets;
  for (const basename of retired) {
    const path='assets/models/'+basename+'.glb';
    assert.ok(!existsSync(fromRoot(path)),path);
    assert.ok(!entries.some(entry=>entry.files.includes(path)),path+' manifest entry');
  }
  for(const realm of realms) {
    const source=read('js/systems/'+realm+'.js');
    assert.doesNotMatch(source,/loadModel|\.glb/);
    assert.match(source,/probeDestination\(/);
  }
});

test('TD Garden builds layered geometry once on entry or explicit screenshot', () => {
  const garden=read('js/systems/garden.js');
  const boot=garden.split('export function buildGarden(scene) {')[1].split('let arenaRoot')[0];
  assert.doesNotMatch(boot,/buildArena\(/);
  assert.match(garden,/function enterGarden\(\) \{\s*buildArenaOnce\(\)/);
  assert.match(garden,/function debugEnterGarden\(which\) \{\s*buildArenaOnce\(\)/);
  assert.match(garden,/if\(arenaBuilt\)return/);
  assert.match(garden,/const arena = buildArena\(g\);\s*sampleHeights\(arena\)/);
});

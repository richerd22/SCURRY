import * as THREE from 'three';
import { S } from '../state.js';
import { spawnFood } from './food.js';
import { observeSave } from './save.js';
import { isGrass, visibleGroundHeight } from '../world/world.js';

let acorn, marker, guide, note, step;

export function startFirstForage() {
  if (S.firstForageDone) return;
  guide = document.getElementById('first-forage');
  note = document.getElementById('forage-note');
  step = document.getElementById('forage-step');
  guide.querySelector('button').addEventListener('click', dismissFirstForage);
  const { pos, yaw } = S.player;
  const x = pos.x - Math.sin(yaw) * 2.8;
  const z = pos.z - Math.cos(yaw) * 2.8;
  if (isGrass(x, z)) {
    acorn = spawnFood('acorn', x, z, { source: 'first-forage', y: visibleGroundHeight(x, z) });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.translate(48, 48);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#1b2316';
    ctx.fillRect(-23, -23, 46, 46);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffd780';
    ctx.strokeRect(-23, -23, 46, 46);
    ctx.fillStyle = '#ffd780';
    ctx.fillRect(-8, -8, 16, 16);
    marker = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas), transparent: true, toneMapped: false,
    }));
    marker.scale.setScalar(0.34);
    marker.position.set(x, acorn.floorY + 0.34, z);
    S.scene.add(marker);
  }
  guide.hidden = false;
}

function removeMarker() {
  if (!marker) return;
  S.scene.remove(marker);
  marker.material.map.dispose();
  marker.material.dispose();
  marker = null;
  acorn = null;
}

export function dismissFirstForage() {
  if (!guide || guide.hidden) return;
  S.firstForageDone = true;
  guide.hidden = true;
  removeMarker();
  observeSave();
}

export function updateFirstForage(canBury) {
  if (!guide || guide.hidden) return;
  if (S.stash > 0) {
    dismissFirstForage();
    return;
  }
  if (acorn && !S.foods.includes(acorn)) removeMarker();
  const { pos, inHollow, inBurrow, inFenway, inGarden, inCityHall, inEsplanade, inMBTA } = S.player;
  if (marker) {
    marker.visible = !(inHollow || inBurrow || inFenway || inGarden || inCityHall || inEsplanade || inMBTA)
      && Math.hypot(pos.x - acorn.x, pos.z - acorn.z) < 15 && Math.abs(pos.y - acorn.floorY) < 4;
  }
  const act = S.isTouch ? 'ACT' : 'E';
  const bury = S.isTouch ? 'BURY' : 'F';
  const heading = S.carried ? '02 / 02 · Bury it' : '01 / 02 · Find food';
  const next = S.carried
    ? (canBury ? 'Press ' + bury + ' to add your snack to the winter pantry.'
      : 'Find a patch of grass. You can’t bury food on paths or in the air.')
    : (marker?.visible ? 'Scurry to the gold marker, then press ' + act + ' to take the acorn.'
      : 'Find a snack on the ground, or try begging a park visitor.');
  if (step.textContent !== heading) step.textContent = heading;
  if (note.textContent !== next) note.textContent = next;
}

import assert from 'node:assert/strict';

export async function checkParkGrounding(page) {
  const report = await page.evaluate(async () => {
    const [{ S }, { seatSlots, updateSeating }, world, models, THREE] = await Promise.all([
      import('/js/state.js'), import('/js/systems/seating.js'), import('/js/world/world.js'),
      import('/js/systems/models.js'), import('three'),
    ]);
    await models.whenModelsSettled();
    // Seat a full house at once, the way a midday visit fills it over time.
    const shot = S.debugShot;
    S.debugShot = true;
    updateSeating(1, 1);
    updateSeating(1, 1);
    S.debugShot = shot;
    // Everyone was just told to sit; let the animation finish its blend.
    const { updateHumans } = await import('/js/systems/humans.js');
    for (let i = 0; i < 8; i++) updateHumans(.05);
    S.scene.updateMatrixWorld(true);
    const failures = [];
    const near = (label, actual, expected, tolerance) => {
      if (!(Math.abs(actual - expected) <= tolerance)) failures.push([label, actual, expected]);
    };
    const dry = (label, x, z) => {
      if (world.inWater(x, z) || world.onRoad(x, z) || (x >= 172 && z <= -72)) failures.push([label, x, z]);
    };
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
    ray.camera = new THREE.PerspectiveCamera(); // sprites refuse to be ignored without one
    const local = new THREE.Vector3(), box = new THREE.Box3();
    const people = new Set(S.humanActors.map(h => h.mesh));
    const props = S.scene.children.filter(o => !people.has(o) && !o.isSprite);
    // Nearest drawn furniture, stone or cloth below a point, never a person.
    const drawnBelow = (x, y, z) => {
      ray.ray.origin.set(x, y, z);
      return ray.intersectObjects(props, true).find(h => h.object.isMesh && h.object.visible)?.point.y ?? Infinity;
    };
    const seats = seatSlots.filter(s => s.kind !== 'backrest');
    for (const s of seats) {
      if (s.kind === 'bench' || s.kind === 'chair') dry('seat ' + s.kind + ' ' + s.id, s.x, s.z);
      // Sample front to back: a single ray can fall between two bench slats.
      const drawn = [-.09, -.03, .03, .09].map(d =>
        drawnBelow(s.x + Math.sin(s.rotY) * d, s.y + .2, s.z + Math.cos(s.rotY) * d));
      near('drawn ' + s.kind + ' under seat ' + s.id, Math.max(...drawn.filter(Number.isFinite)), s.y, .03);
    }
    const benches = S.scene.children.filter(o => o.name === 'park-bench');
    for (const [i, bench] of benches.entries()) {
      box.setFromObject(bench, true);
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) dry('bench footing ' + i, x, z);
      const feet = [];
      bench.traverse(o => {
        if (!o.isMesh) return;
        const p = o.geometry.attributes.position;
        for (let j = 0; j < p.count; j++) {
          o.localToWorld(local.fromBufferAttribute(p, j));
          const gap = local.y - world.visibleGroundHeight(local.x, local.z);
          if (gap < .03) feet.push(local.clone());
        }
      });
      // Every leg has to reach the lawn, not just the uphill pair.
      const span = axis => Math.max(...feet.map(f => f[axis])) - Math.min(...feet.map(f => f[axis]));
      if (Math.hypot(span('x'), span('z')) < 1.6) failures.push(['bench legs hang above the lawn ' + i, feet.length]);
    }
    const sitters = [];
    for (const s of seatSlots) if (s.occupant?.stage === 'sitting') sitters.push([s, s.occupant.mesh]);
    for (const [s, sitter] of sitters) {
      const label = s.kind + ' sitter ' + s.id, actor = sitter.userData.actor;
      if (!actor.model) { failures.push([label + ' has no figure']); continue; }
      const bone = side => sitter.getObjectByName('UpperLeg' + side) || sitter.getObjectByName('UpperLeg.' + side);
      const hips = bone('L').getWorldPosition(new THREE.Vector3()).lerp(bone('R').getWorldPosition(local), .5);
      if (Math.hypot(hips.x - s.x, hips.z - s.z) > .25) failures.push([label + ' is beside the seat', hips.x - s.x, hips.z - s.z]);
      near(label + ' above the seat', hips.y - drawnBelow(hips.x, hips.y, hips.z), .12, .1);
    }
    for (const [i,b] of S.blankets.entries()) {
      const cloth = b.mesh.getObjectByName('picnic-cloth'), pos = cloth.geometry.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        cloth.localToWorld(local.fromBufferAttribute(pos,j));
        dry('blanket footprint ' + i, local.x, local.z);
        near('cloth to grass ' + i, local.y, world.visibleGroundHeight(local.x, local.z), .025);
      }
    }
    const lamps = S.lamps.filter(lamp => lamp.group);
    const cart = S.scene.getObjectByName('pretzel-cart').position;
    for (const [label, spots] of [
      ['lamp',lamps.map(l => l.group.position)], ['bin', S.trashCans], ['cart',[cart]],
    ]) for (const spot of spots) {
      dry(label, spot.x, spot.z);
      near(label, spot.y, world.visibleGroundHeight(spot.x, spot.z), .005);
    }
    const foods = S.foods.filter(f => f.source === 'ambient' || f.blanket);
    for (const f of foods) {
      dry('food', f.x, f.z);
      const floor = f.blanket ? f.blanket.clothHeight(f.x,f.z) : world.visibleGroundHeight(f.x,f.z);
      near('food floor', f.floorY, floor, .005);
    }
    // The ranger holds the net and wears the hat, on patrol and in a chase.
    const { updateRanger, carryNet } = await import('/js/systems/ranger.js');
    const ranger = S.ranger, home = ranger.pos.clone(), feet = S.player.pos.clone(), alert = S.rangerAlert;
    const at = (o, y = 0) => o.localToWorld(new THREE.Vector3(0, y, 0));
    const [pole, hoop] = ranger.net.children, poleTop = pole.geometry.parameters.height / 2;
    for (const mode of ['patrol', 'chase']) {
      const [x, z] = mode === 'chase' ? [113, -18] : [40, 60];
      S.player.pos.set(x, world.visibleGroundHeight(x, z), z); S.player.grounded = true;
      ranger.pos.set(100, 0, -18); S.rangerAlert = mode === 'chase' ? 20 : 0;
      for (let i = 0; i < 24; i++) {
        updateHumans(.05); updateRanger(.05); carryNet(.05);
        ranger.mesh.updateWorldMatrix(true, true);
        const palm = at(ranger.mesh.getObjectByName('PalmR')), head = at(ranger.mesh.getObjectByName('Head'));
        if (at(ranger.net).distanceTo(palm) > .1) failures.push(['net left the hand', mode, i]);
        if (Math.abs(at(ranger.hat).distanceTo(head) - .14 * 1.04) > .04) failures.push(['hat left the head', mode, i]);
        if (at(pole, poleTop).distanceTo(at(hoop, -hoop.geometry.parameters.radius)) > .03) failures.push(['pole misses the hoop', mode, i]);
      }
      if (ranger.state !== mode) failures.push(['ranger did not ' + mode, ranger.state]);
    }
    ranger.pos.copy(home); ranger.state = 'patrol'; S.player.pos.copy(feet); S.rangerAlert = alert;
    // Nothing scattered may grow through something built, and nobody's walk may
    // run through it. The Monument's spine is meant to arrive at the Monument.
    const low = (o, x, z) => !(o.minY > world.groundHeight(x, z) + .6);
    const boxes = S.solidBoxes.filter(b => low(b, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2));
    for (const t of S.trees) for (const b of boxes)
      if (t.x > b.minX - .6 && t.x < b.maxX + .6 && t.z > b.minZ - .6 && t.z < b.maxZ + .6)
        failures.push(['tree grows through a structure', t.x, t.z]);
    for (const path of world.PATHS) for (let i = 1; i < path.length; i++) for (let k = 0; k <= 160; k++) {
      const x = path[i-1][0] + (path[i][0] - path[i-1][0]) * k / 160, z = path[i-1][1] + (path[i][1] - path[i-1][1]) * k / 160;
      if (Math.hypot(x - 60, z + 45) < 8) continue;
      if (boxes.some(b => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) ||
          S.solids.some(s => low(s, x, z) && Math.hypot(x - s.x, z - s.z) < s.r))
        failures.push(['path runs through a structure', x, z]);
    }
    return { benches: benches.length, seats: seats.length, sitters: sitters.length, blankets: S.blankets.length,
      lamps: lamps.length, bins: S.trashCans.length, food: foods.length, failures };
  });
  assert.deepEqual(report.failures, [], 'park site/seat contact regressions');
  assert.equal(report.benches, 22);
  assert.ok(report.sitters >= 20, 'a full park seats at least twenty people');
  console.log('PARK GROUNDING ' + JSON.stringify(report));
}

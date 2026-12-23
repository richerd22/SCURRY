import assert from 'node:assert/strict';

export async function checkParkGrounding(page) {
  const report = await page.evaluate(async () => {
    const [{ S }, { BENCH_SPOTS, BENCH_SEAT_HEIGHT }, world, models, THREE] = await Promise.all([
      import('/js/state.js'), import('/js/world/props.js'), import('/js/world/world.js'),
      import('/js/systems/models.js'), import('three'),
    ]);
    await models.whenModelsSettled();
    S.scene.updateMatrixWorld(true);
    const failures = [];
    const near = (label, actual, expected, tolerance) => {
      if (Math.abs(actual - expected) > tolerance) failures.push([label, actual, expected]);
    };
    const dry = (label, x, z) => {
      if (world.inWater(x, z) || world.onRoad(x, z) || (x >= 172 && z <= -72)) failures.push([label, x, z]);
    };
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
    const local = new THREE.Vector3();
    const benches = [...BENCH_SPOTS, ...S.blankets.map(b => b.bench)];
    for (const [i, bench] of benches.entries()) {
      for (const dx of [-1.12, 1.12]) for (const dz of [-.32, .32]) {
        bench.group.localToWorld(local.set(dx,0,dz));
        dry('bench footing ' + i, local.x, local.z);
        near('bench planted ' + i, local.y, world.visibleGroundHeight(local.x, local.z), .25);
      }
      for (const along of [-.52, 0, .52]) {
        bench.group.localToWorld(ray.ray.origin.set(along, BENCH_SEAT_HEIGHT + .1, .18));
        const hit = ray.intersectObject(bench.furniture, true)[0];
        near('bench slats ' + i, hit?.point.y ?? Infinity, bench.gy + BENCH_SEAT_HEIGHT, .02);
      }
    }
    const sitters = [...S.benchSitters.filter(s => !s.vendor).map(s => s.mesh),
      ...S.blankets.flatMap(b => [b.owner0,b.owner1])];
    for (const [i, sitter] of sitters.entries()) {
      const actor = sitter.userData.actor;
      if (!actor.model || !actor.currentAction.getClip().name.includes('Sitting')) failures.push(['sitter clip', i]);
      if (actor.head) {
        const hips = actor.mixer.getRoot().getObjectByName('Hips');
        hips.getWorldPosition(local);
        ray.ray.origin.copy(local);
        const hit = ray.intersectObject(sitter.parent.getObjectByName('park-bench'), true)[0];
        if (!hit) failures.push(['sitter outside slats ' + i, sitter.parent.worldToLocal(local).toArray()]);
        else near('sitter above seat ' + i, hit.distance, .08, .04);
      }
    }
    for (const [i,b] of S.blankets.entries()) {
      const cloth = b.mesh.children[0], pos = cloth.geometry.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        cloth.localToWorld(local.fromBufferAttribute(pos,j));
        dry('blanket footprint ' + i, local.x, local.z);
        near('cloth to grass ' + i, local.y, world.visibleGroundHeight(local.x, local.z), .015);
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
    return { benches: benches.length, sitters: sitters.length, blankets: S.blankets.length,
      lamps: lamps.length, bins: S.trashCans.length, food: foods.length, failures };
  });
  assert.equal(report.sitters, 22);
  assert.equal(report.benches, 28);
  assert.deepEqual(report.failures, [], 'park site/seat contact regressions');
  console.log('PARK GROUNDING ' + JSON.stringify(report));
}

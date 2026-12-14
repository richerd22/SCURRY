import * as THREE from 'three';
import { sweepTargets } from './sweep-targets.js';

const DT = 1/90;
const PENETRATION = .025;
const FRACTION = .99;

export function createCollisionSweep({player, scene, place, step, diag}) {
  const ray = new THREE.Raycaster(), origin = new THREE.Vector3();
  const head = new THREE.Vector3(), down = new THREE.Vector3(0,-1,0);
  const normal = new THREE.Vector3(), matrix = new THREE.Matrix4();
  const terrain = scene.children.find(o => o.userData.scurryTerrainMesh);
  const terrainRay = (() => {
    const {width,height,widthSegments:nx,heightSegments:nz} = terrain.geometry.parameters;
    const positions = terrain.geometry.attributes.position;
    const faces = terrain.geometry.index;
    const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), hit = a.clone();
    return (x,z,top) => {
      const lx = x-terrain.position.x, lz = z-terrain.position.z;
      const fx = (lx+width/2)*nx/width, fz = (lz+height/2)*nz/height;
      if (fx < 0 || fz < 0 || fx > nx || fz > nz) return -Infinity;
      const offset = (Math.min(nz-1,Math.floor(fz))*nx + Math.min(nx-1,Math.floor(fx)))*6;
      ray.set(origin.set(lx,top-terrain.position.y,lz),down);
      for (let i=offset;i<offset+6;i+=3) {
        a.fromBufferAttribute(positions,faces.getX(i));
        b.fromBufferAttribute(positions,faces.getX(i+1));
        c.fromBufferAttribute(positions,faces.getX(i+2));
        if (ray.ray.intersectTriangle(a,b,c,true,hit)) return hit.y+terrain.position.y;
      }
      return -Infinity;
    };
  })();
  let route, previous, result, colliders, unitX, unitZ, start, length, stalled, progress;
  let active = false;

  // Expand instanced targets into individual raycast candidates and use
  // world AABBs to avoid testing the entire park's ironwork per substep.
  function candidates(meshes, a, b) {
    const items = [];
    function add(mesh, world) {
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(world);
      if (bounds.max.x < Math.min(a[0],b[0])-1 || bounds.min.x > Math.max(a[0],b[0])+1 ||
          bounds.max.z < Math.min(a[2],b[2])-1 || bounds.min.z > Math.max(a[2],b[2])+1) return;
      const probe = new THREE.Mesh(mesh.geometry,mesh.material);
      probe.matrixWorld.copy(world);
      items.push({probe,bounds});
    }
    for (const root of meshes) root.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      if (!mesh.isInstancedMesh) return add(mesh,mesh.matrixWorld);
      for (let i=0; i<mesh.count; i++) {
        mesh.getMatrixAt(i,matrix);
        add(mesh,matrix.premultiply(mesh.matrixWorld));
      }
    });
    return items;
  }

  function floorAt(x,z,top) {
    let floor = result?.realm === 'park' ? terrainRay(x,z,top) : -Infinity;
    ray.set(origin.set(x,top,z),down);
    ray.far = 65;
    for (const {probe,bounds} of colliders) {
      if (bounds.min.y > top || bounds.max.y < floor || x < bounds.min.x || x > bounds.max.x ||
          z < bounds.min.z || z > bounds.max.z) continue;
      for (const hit of ray.intersectObject(probe)) {
        normal.copy(hit.face.normal).transformDirection(probe.matrixWorld);
        if (normal.y > .2) floor = Math.max(floor,hit.point.y);
      }
    }
    return floor;
  }

  function mark(metric,p,detail) {
    if (!result.first[metric]) result.first[metric] = {x:p.x,y:p.y,z:p.z,step:result.steps,...detail};
  }

  function sample(p,dt,postClamp) {
    const along = (p.x-start[0])*unitX + (p.z-start[2])*unitZ;
    const floor = floorAt(p.x,p.z,Math.max(previous.y,p.y)+1.35);
    if (Number.isFinite(floor)) {
      result.meshSamples++;
      result.minGap = Math.min(result.minGap,p.y-floor);
      if (p.y < floor-PENETRATION) {
        mark('penetration',p,{floor,postClamp});
        if (!player.grounded && player.vel.y < 0 && previous.y >= floor-PENETRATION)
          mark('fallThrough',p,{floor,postClamp});
      }
    }
    if (!postClamp) {
      if (along-progress > dt*.2) stalled = 0;
      else if (player.moving && player.grounded) stalled += dt;
      if (stalled >= .45) {
        const nextFloor = floorAt(p.x+unitX*.35,p.z+unitZ*.35,p.y+1.35);
        const clear = Math.abs(nextFloor-floor) < .3 && !blocked(p);
        if (clear) mark('snag',p,{progress:along});
      }
    }
    progress = along;
    result.distance = Math.max(result.distance,along);
    previous.copy(p);
  }

  function blocked(p) {
    ray.far = .45;
    for (const y of [.04,.16,.25]) {
      ray.set(origin.set(p.x,p.y+y,p.z),head.set(unitX,0,unitZ));
      if (ray.intersectObjects(colliders.map(c => c.probe)).length) return true;
    }
    return false;
  }

  return Object.freeze({
    active: () => active,
    finish: () => { active = false; },
    prepareApproach(x,y,z,yaw) {
      place(x,y,z,yaw);
      active = true;
    },
    approach(steps) {
      const point=()=>({x:player.pos.x,y:player.pos.y,z:player.pos.z});
      const start=point();
      let maxRise=0,previousY=start.y;
      const sample=()=>{
        maxRise=Math.max(maxRise,player.pos.y-previousY);
        previousY=player.pos.y;
      };
      for (let i=0;i<steps;i++) {
        step(DT,sample);
        sample();
      }
      return {start,end:point(),maxRise,steps};
    },
    inventory: realm => (sweepTargets.get(realm) || []).map(({name,kind}) => ({name,kind})),
    prepare(realm,index,reverse) {
      route = sweepTargets.get(realm)?.[index];
      if (!route) throw Error('missing sweep target '+realm+'/'+index);
      const a = reverse ? route.b : route.a, b = reverse ? route.a : route.b;
      const dx = b[0]-a[0], dz = b[2]-a[2];
      length = Math.hypot(dx,dz);
      unitX = dx/length; unitZ = dz/length;
      scene.updateMatrixWorld(true);
      colliders = candidates(route.meshes,a,b);
      start = a;
      result = {realm,name:route.name,kind:route.kind,reverse,length,distance:0,steps:0,
        meshSamples:0,minGap:Infinity,first:{}};
      const actual = floorAt(a[0],a[2],a[1]+.65);
      place(a[0],Number.isFinite(actual) ? Math.max(a[1],actual) : a[1],a[2],Math.atan2(-dx,-dz));
      previous = player.pos.clone();
      stalled = progress = 0;
      active = true;
      return result.name;
    },
    run() {
      const maxSteps = Math.ceil((length/1.4+4)/DT);
      for (let i=0; i<maxSteps; i++) {
        result.steps++;
        step(DT,dt => sample(player.pos,dt,false));
        if (!previous.equals(player.pos)) sample(player.pos,DT,true);
        if (result.distance >= length*FRACTION || stalled >= .65) break;
      }
      return {...result,completed:result.distance >= length*FRACTION,
        end:{x:player.pos.x,y:player.pos.y,z:player.pos.z},diag:diag().total};
    },
  });
}

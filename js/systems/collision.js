// SCURRY collision math. Pure functions, shared by browser + Node tests.
// Player.position.y is the squirrel's FEET (not its eye height).
const BODY_HEIGHT = 0.25;

export function layeredGroundHeight(tris, bucket, x, z, ceiling, heightCap) {
  let support = -Infinity, side = Infinity;
  for (const i of bucket) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
    const bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5];
    const cx = tris[i + 6], cy = tris[i + 7], cz = tris[i + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const c = 1 - a - b;
    if (a < -.001 || b < -.001 || c < -.001) continue;
    const y = a * ay + b * by + c * cy;
    if (y > heightCap) continue;
    if (y <= ceiling) support = Math.max(support, y);
    else side = Math.min(side, y);
  }
  if (support !== -Infinity) return support;
  return side === Infinity ? 0 : side;
}

export function crossesGroundWall(tris, bucket, x, y, z, dx, dy, dz) {
  for (const i of bucket) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
    const ux = tris[i + 3] - ax, uy = tris[i + 4] - ay, uz = tris[i + 5] - az;
    const vx = tris[i + 6] - ax, vy = tris[i + 7] - ay, vz = tris[i + 8] - az;
    const px = dy*vz-dz*vy, py = dz*vx-dx*vz, pz = dx*vy-dy*vx;
    const det = ux*px+uy*py+uz*pz;
    if (Math.abs(det) < 1e-9) continue;
    const tx = x-ax, ty = y-ay, tz = z-az;
    const u = (tx*px+ty*py+tz*pz)/det;
    if (u < -1e-7 || u > 1+1e-7) continue;
    const qx = ty*uz-tz*uy, qy = tz*ux-tx*uz, qz = tx*uy-ty*ux;
    const v = (dx*qx+dy*qy+dz*qz)/det;
    if (v < -1e-7 || u+v > 1+1e-7) continue;
    const t = (vx*qx+vy*qy+vz*qz)/det;
    if (t > 1e-7 && t <= 1+1e-7) return true;
  }
  return false;
}

export function resolveLayeredStride(pos, x, z, stepUp, heightAt, crossesWall) {
  const oldY = pos.y, ceiling = oldY + stepUp;
  function tryStride(nx, nz) {
    if (nx === pos.x && nz === pos.z) return;
    let floor = heightAt(nx, nz, ceiling);
    if (floor > ceiling) return;
    const hitsWall = y => crossesWall(pos.x, y, pos.z, nx, nz);
    const blocked = hitsWall(oldY);
    if (floor > oldY + BODY_HEIGHT && !blocked) {
      const lower = heightAt(nx, nz, oldY + BODY_HEIGHT);
      if (lower <= oldY + BODY_HEIGHT) floor = lower;
    }
    if (blocked && (floor <= oldY || hitsWall(floor))) return;
    pos.x = nx;
    pos.z = nz;
    return floor;
  }
  return tryStride(x,z) ?? tryStride(x,pos.z) ?? tryStride(pos.x,z) ?? heightAt(pos.x,pos.z,oldY+.015);
}

export function meshTerrainHeight(grid, x, z, minX, maxX, minZ, maxZ, nx, nz) {
  if (!grid || x < minX || x > maxX || z < minZ || z > maxZ) return null;
  const fx = (x - minX) * nx / (maxX - minX);
  const fz = (z - minZ) * nz / (maxZ - minZ);
  const ix = Math.min(nx - 1, Math.floor(fx));
  const iz = Math.min(nz - 1, Math.floor(fz));
  const u = fx - ix, v = fz - iz;
  const a = grid[iz * (nx + 1) + ix];
  const b = grid[(iz + 1) * (nx + 1) + ix];
  const c = grid[(iz + 1) * (nx + 1) + ix + 1];
  const d = grid[iz * (nx + 1) + ix + 1];
  // PlaneGeometry indices: a,b,d and b,c,d, not bilinear interpolation.
  return u + v <= 1
    ? a + (d - a) * u + (b - a) * v
    : c + (b - c) * (1 - u) + (d - c) * (1 - v);
}

// Broad-phase surface cache: 8m XZ buckets, same exact narrow-phase rules.
// Lazily builds and rebuilds when registry lengths change. In-place geometry
// edits require an explicit invalidate(), because registries are normally static.
export function createSurfaceIndex(platforms, boxes, segments, cellSize = 8) {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('invalid cell size');
  let rows = new Map(), large = [], counts = [-1, -1, -1], generation = 0;
  function rebuild() {
    rows = new Map(); large = [];
    for (const [type, collection] of [platforms, boxes, segments].entries()) {
      for (const shape of collection) {
        let minX, maxX, minZ, maxZ;
        if (type === 0) {
          minX = shape.x - shape.r; maxX = shape.x + shape.r;
          minZ = shape.z - shape.r; maxZ = shape.z + shape.r;
        } else if (type === 1 || shape.branchTop) {
          ({ minX, maxX, minZ, maxZ } = shape);
        } else {
          const r = shape.r || 0;
          minX = Math.min(shape.x0, shape.x1) - r; maxX = Math.max(shape.x0, shape.x1) + r;
          minZ = Math.min(shape.z0, shape.z1) - r; maxZ = Math.max(shape.z0, shape.z1) + r;
        }
        const x0 = Math.floor(minX / cellSize), x1 = Math.floor(maxX / cellSize);
        const z0 = Math.floor(minZ / cellSize), z1 = Math.floor(maxZ / cellSize);
        // Unbounded or very wide footprints are always tested instead of
        // allocating thousands of duplicate cell entries.
        if (![x0, x1, z0, z1].every(Number.isFinite) ||
            (x1 - x0 + 1) * (z1 - z0 + 1) > 256) {
          large.push({ type, shape }); continue;
        }
        for (let ix = x0; ix <= x1; ix++) {
          let row = rows.get(ix);
          if (!row) { row = new Map(); rows.set(ix, row); }
          for (let iz = z0; iz <= z1; iz++) {
            let cell = row.get(iz);
            if (!cell) { cell = []; row.set(iz, cell); }
            cell.push({ type, shape });
          }
        }
      }
    }
    counts = [platforms.length, boxes.length, segments.length];
    generation++;
  }
  return {
    query(x, z) {
      if (counts[0] !== platforms.length || counts[1] !== boxes.length ||
          counts[2] !== segments.length) rebuild();
      return { cell: rows.get(Math.floor(x / cellSize))?.get(Math.floor(z / cellSize)), large };
    },
    invalidate() { counts[0] = -1; },
    get generation() { return generation; },
  };
}

// A graded rail's endpoints are also its visible endpoints. Flat legacy
// rails retain .y, while new grades interpolate at the nearest point.
export function segmentHeight(shape, t, a = 'y0', b = 'y1', fallback = 'y') {
  return Number.isFinite(shape[a]) && Number.isFinite(shape[b])
    ? shape[a] + (shape[b] - shape[a]) * t : shape[fallback];
}

// Sidewalk ramps optionally give platform boxes a top plane sloping in X.
// Legacy flat rectangular platforms still return their original constant Y.
export function boxSurfaceHeight(box, x) {
  if(Number.isFinite(box.y0)&&Number.isFinite(box.y1)&&box.maxX>box.minX){
    const t=Math.max(0,Math.min(1,(x-box.minX)/(box.maxX-box.minX)));
    return box.y0+(box.y1-box.y0)*t;
  }
  return box.y;
}

// The same predicates as walkSurface's unindexed reference implementation.
function indexedSurfaceCandidate(entry, x, z, refY, ceiling, best) {
  const s = entry.shape;
  if (entry.type === 0) {
    if (s.y > ceiling || s.y <= best) return best;
    const dx = x - s.x, dz = z - s.z;
    return dx * dx + dz * dz <= s.r * s.r ? s.y : best;
  }
  if (entry.type === 1) {
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) return best;
    const y=boxSurfaceHeight(s,x);
    return y <= ceiling && y > best ? y : best;
  }
  return segmentSurfaceCandidate(s, x, z, refY, ceiling, best);
}

function segmentSurfaceCandidate(s, x, z, refY, ceiling, best) {
  if (s.disabled) return best;
  if (s.branchTop) {
    const y = branchSurfaceHeight(s, x, z);
    return y !== null && y <= ceiling && y > best ? y : best;
  }
  const dx = s.x1 - s.x0, dz = s.z1 - s.z0;
  const projection = ((x - s.x0) * dx + (z - s.z0) * dz) / (dx * dx + dz * dz || 1);
  if (s.squareEnds && (projection < -1e-9 || projection > 1 + 1e-9)) return best;
  const t = Math.max(0, Math.min(1, projection));
  // Draped surfaces (picnic cloths) follow their own height field.
  const y = s.heightAt ? s.heightAt(x, z) : segmentHeight(s,t);
  if (!(y <= ceiling && y > best) || (s.jumpOnly && refY < y - .38)) return best;
  const ex = x - (s.x0 + dx * t), ez = z - (s.z0 + dz * t);
  return ex * ex + ez * ez <= s.r * s.r + (s.squareEnds ? 1e-9 : 0) ? y : best;
}

// Each bark strip registers the same upper triangles sent to WebGL.
export function branchSurfaceHeight(strip, x, z) {
  if (x < strip.minX || x > strip.maxX || z < strip.minZ || z > strip.maxZ) return null;
  for (const [a, b, c] of strip.branchTop) {
    const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z;
    const det = bx * cz - bz * cx;
    if (!det) continue;
    const dx = x - a.x, dz = z - a.z;
    const u = (dx * cz - dz * cx) / det, v = (bx * dz - bz * dx) / det;
    if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) {
      return a.y + u * (b.y - a.y) + v * (c.y - a.y);
    }
  }
  return null;
}

export function walkSurface(x, z, refY, stepTol, base, platforms, boxes, segments, index = null) {
  if (index) {
    const { cell, large } = index.query(x, z);
    const ceiling = refY + stepTol;
    let best = base;
    if (cell) for (const candidate of cell) best = indexedSurfaceCandidate(candidate, x, z, refY, ceiling, best);
    for (const candidate of large) best = indexedSurfaceCandidate(candidate, x, z, refY, ceiling, best);
    return best;
  }
  let best = base;
  const ceiling = refY + stepTol;
  for (const p of platforms) {
    const dx = x - p.x, dz = z - p.z;
    if (dx * dx + dz * dz <= p.r * p.r && p.y <= ceiling && p.y > best) best = p.y;
  }
  for (const b of boxes) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      const y=boxSurfaceHeight(b,x);
      if(y <= ceiling && y > best)best=y;
    }
  }
  for (const s of segments) {
    best = segmentSurfaceCandidate(s, x, z, refY, ceiling, best);
  }
  return best;
}

// Conservative broad phase for horizontal solids. Candidate shapes are
// returned in registry order. If a push leaves its query cell, the solver
// restarts from original coordinates against the full registries.
export function createObstacleIndex(circles, boxes, walls, radius, cellSize = 8) {
  if (!(cellSize > 0) || !(radius >= 0)) throw new RangeError('invalid collision bounds');
  const groups = [circles, boxes, walls];
  let rows = new Map(), far = [[], [], []], counts = [-1,-1,-1], generation = 0;
  const empty = {parts:[[],[],[]],compiled:null};
  const cell = n => Math.floor(n / cellSize);
  function rebuild() {
    rows = new Map(); far = [[],[],[]]; empty.compiled = null;
    for(let type=0;type<3;type++){
      for(let order=0;order<groups[type].length;order++){
        const s=groups[type][order]; let x0,x1,z0,z1;
        if(type===0){
          const r=s.r+radius;
          x0=s.x-r;x1=s.x+r;z0=s.z-r;z1=s.z+r;
        }else if(type===1){
          x0=s.minX-radius;x1=s.maxX+radius;
          z0=s.minZ-radius;z1=s.maxZ+radius;
        }else{
          const r=(s.r||.05)+radius;
          x0=Math.min(s.x0,s.x1)-r;x1=Math.max(s.x0,s.x1)+r;
          z0=Math.min(s.z0,s.z1)-r;z1=Math.max(s.z0,s.z1)+r;
        }
        x0=cell(x0);x1=cell(x1);z0=cell(z0);z1=cell(z1);
        const item={shape:s,order};
        if(![x0,x1,z0,z1].every(Number.isFinite)||(x1-x0+1)*(z1-z0+1)>256){
          far[type].push(item);continue;
        }
        for(let ix=x0;ix<=x1;ix++){
          let row=rows.get(ix);if(!row){row=new Map();rows.set(ix,row);}
          for(let iz=z0;iz<=z1;iz++){
            let box=row.get(iz);
            if(!box){box={parts:[[],[],[]],compiled:null};row.set(iz,box);}
            box.parts[type].push(item);
          }
        }
      }
    }
    counts=groups.map(g=>g.length);generation++;
  }
  function ordered(local, distant) {
    if(!distant.length)return local.map(a=>a.shape);
    const merged=[];let i=0,j=0;
    while(i<local.length||j<distant.length){
      if(j>=distant.length||(i<local.length&&local[i].order<distant[j].order))
        merged.push(local[i++].shape);
      else merged.push(distant[j++].shape);
    }
    return merged;
  }
  return {
    query(x,z){
      if(groups.some((g,i)=>g.length!==counts[i]))rebuild();
      const bucket=rows.get(cell(x))?.get(cell(z))||empty;
      if(!bucket.compiled)bucket.compiled=bucket.parts.map((list,i)=>ordered(list,far[i]));
      return {circles:bucket.compiled[0],boxes:bucket.compiled[1],walls:bucket.compiled[2]};
    },
    sameCell(x,z,oldX,oldZ){return cell(x)===cell(oldX)&&cell(z)===cell(oldZ);},
    invalidate(){counts[0]=-1;},
    get generation(){return generation;}
  };
}

function overlapsY(pos, shape) {
  return pos.y + BODY_HEIGHT > (shape.minY ?? -Infinity)
    && pos.y < (shape.maxY ?? Infinity) - 0.005;
}

function settleHorizontal(pos, circles, boxes, walls, radius, climbing, sameCell = null, stepUp = 0) {
  // A fixed two passes can leave the squirrel embedded in a cluster of
  // trunks or a fence/box corner even when a free solution exists. Iterate
  // until there is no overlap; cap pathological/impossible intersections so
  // gameplay cannot hang. Almost all ordinary positions finish in one pass.
  for (let pass = 0; pass < 48; pass++) {
    let moved = false;
    for (const s of circles) {
      if (!overlapsY(pos, s)) continue;
      if (climbing && Math.abs(s.x - climbing.x) < 0.01 && Math.abs(s.z - climbing.z) < 0.01) continue;
      const dx = pos.x - s.x, dz = pos.z - s.z, rr = s.r + radius, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      if (d2 < 1e-12) pos.x = s.x + rr;
      else { const k = rr / Math.sqrt(d2);
        pos.x = s.x + dx * k; pos.z = s.z + dz * k;
      }
      moved = true;
      if (sameCell && !sameCell()) return false;
    }
    for (const b of boxes) {
      if (!overlapsY(pos, b)) continue;
      if (b.stepable && b.maxY - pos.y <= stepUp) continue;
      const margin = b.stepable ? 0 : radius;
      const loX = b.minX - margin, hiX = b.maxX + margin;
      const loZ = b.minZ - margin, hiZ = b.maxZ + margin;
      if (pos.x <= loX || pos.x >= hiX || pos.z <= loZ || pos.z >= hiZ) continue;
      const l = pos.x - loX, r = hiX - pos.x, n = pos.z - loZ, f = hiZ - pos.z;
      const m = Math.min(l, r, n, f);
      if (m === l) pos.x = loX; else if (m === r) pos.x = hiX;
      else if (m === n) pos.z = loZ; else pos.z = hiZ;
      moved = true;
      if (sameCell && !sameCell()) return false;
    }
    for (const w of walls) {
      const dx = w.x1 - w.x0, dz = w.z1 - w.z0;
      const length2 = dx * dx + dz * dz;
      const projection = ((pos.x - w.x0) * dx + (pos.z - w.z0) * dz) / (length2 || 1);
      if ((projection < 0 && w.joinStart) || (projection > 1 && w.joinEnd)) continue;
      const t = Math.max(0, Math.min(1, projection));
      const top = segmentHeight(w,t,'maxY0','maxY1','maxY');
      if (pos.y + BODY_HEIGHT <= (w.minY ?? -Infinity) ||
          pos.y >= (top ?? Infinity) - .005) continue;
      const cx = w.x0 + dx * t, cz = w.z0 + dz * t;
      const ex = pos.x - cx, ez = pos.z - cz, rr = (w.r || 0.05) + radius;
      const d2 = ex * ex + ez * ez;
      if (d2 >= rr * rr) continue;
      if (d2 < 1e-12) {
        const inv = 1 / (Math.sqrt(length2) || 1);
        pos.x = cx - dz * inv * rr; pos.z = cz + dx * inv * rr;
      } else {
        const k = rr / Math.sqrt(d2);
        pos.x = cx + ex * k; pos.z = cz + ez * k;
      }
      moved = true;
      if (sameCell && !sameCell()) return false;
    }
    if (!moved) break;
  }
  return true;
}

export function resolveHorizontal(pos, circles, boxes, walls, radius, climbing = null, index = null, stepUp = 0) {
  if (!index) return settleHorizontal(pos,circles,boxes,walls,radius,climbing,null,stepUp);
  const x=pos.x,z=pos.z, candidates=index.query(x,z);
  const safe=() => index.sameCell(pos.x,pos.z,x,z);
  if (settleHorizontal(pos,candidates.circles,candidates.boxes,candidates.walls,radius,climbing,safe,stepUp)) return true;
  // Any pushed position leaving the initial cell could contact a shape
  // omitted from its candidate list. Discard partial result and replay the
  // exact two-pass full scan from the original XZ.
  pos.x=x;pos.z=z;
  return settleHorizontal(pos,circles,boxes,walls,radius,climbing,null,stepUp);
}

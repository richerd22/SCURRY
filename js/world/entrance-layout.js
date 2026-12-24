// Authored entrance anchors connected to the existing fence run gaps.
// Source of reference: City of Boston Boston Common Master Plan, chapter 2
// (park entrance architectural family, piers and ornamental ironwork).
// Positions are SCURRY's local stylized world metres, not surveyed GIS.
export const PARK_ENTRANCES = Object.freeze([
  {id:'garden-charles-north',park:'garden',axis:'z',fixed:-62,lo:-76,hi:-56},
  // the two centre gates face each other across Charles Street
  {id:'garden-charles-centre',park:'garden',axis:'z',fixed:-62,lo:-24,hi:-8},
  {id:'garden-charles-south',park:'garden',axis:'z',fixed:-62,lo:20,hi:44},
  {id:'common-charles',park:'common',axis:'z',fixed:-38,lo:-84,hi:-60},
  {id:'common-charles-centre',park:'common',axis:'z',fixed:-38,lo:-26,hi:-10},
  {id:'common-charles-south',park:'common',axis:'z',fixed:-38,lo:22,hi:38},
  {id:'common-beacon',park:'common',axis:'x',fixed:-100,lo:120,hi:150},
]);

export function makeParkEntranceLayout(groundAt,entrances=PARK_ENTRANCES) {
  if(typeof groundAt!=='function')throw new TypeError('entrances require a terrain sampler');
  const piers=[],signs=[];
  for(const gate of entrances){
    const {axis,fixed,lo,hi,id,park}=gate;
    if(!['x','z'].includes(axis)||![fixed,lo,hi].every(Number.isFinite)||hi-lo<4)
      throw new RangeError('invalid gate anchors/clearance');
    const local=[];
    for(const position of [lo,hi]){
      const x=axis==='x'?position:fixed,z=axis==='z'?position:fixed;
      const y=groundAt(x,z);
      if(!Number.isFinite(y))throw new TypeError('nonfinite gate ground');
      // Physical box is matched to the stone shaft footprint.
      const size=park==='garden'?.84:.92,half=size/2;
      const pier={id,park,x,y,z,size,height:1.78,
        collision:{minX:x-half,maxX:x+half,minZ:z-half,maxZ:z+half,
          minY:y-.04,maxY:y+2.14}};
      piers.push(pier);local.push(pier);
    }
    const clear=hi-lo-(local[0].size+local[1].size)/2;
    if(clear<3)throw new RangeError('gate cannot allow safe pedestrian passage');
    // A small authored plaque faces Charles Street for garden entries,
    // or the outside street for Common entries; no geometry bridges gap.
    const p=local[0];
    signs.push({id,park,x:p.x+(axis==='z'?.44:0),y:p.y+1.19,
      z:p.z+(axis==='x'?-.49:0),facing:axis==='z'?'x':'z'});
  }
  return {piers,signs};
}

// The gates stand open: one leaf hangs from the inner face of each pier and is
// swung back into the park, so the whole passage stays clear.
export const GATE_LEAF=Object.freeze({width:2.3,hinge:1.62,latch:1.16,sill:.05});
export function makeGateLeaves(groundAt,entrances=PARK_ENTRANCES){
  return entrances.flatMap(({id,park,axis,fixed,lo,hi})=>[lo,hi].map(end=>{
    const inset=(park==='garden'?.42:.46)+.07,toward=end===lo?1:-1,{width,hinge,latch,sill}=GATE_LEAF;
    // inward: the garden lies west of its Charles Street fence, the Common east
    // of its own, and south of Beacon Street
    const inward=axis==='x'?1:park==='garden'?-1:1;
    const swing=.12*toward,along=end+inset*toward;
    const at=t=>axis==='z'?[fixed+inward*t*Math.cos(swing),along+Math.abs(Math.sin(swing))*toward*t]
      :[along+Math.abs(Math.sin(swing))*toward*t,fixed+inward*t*Math.cos(swing)];
    const [x0,z0]=at(0),[x1,z1]=at(width),y0=groundAt(x0,z0)+sill,y1=groundAt(x1,z1)+sill;
    return {id,x0,z0,x1,z1,y0,y1,
      wall:{x0,z0,x1,z1,r:.045,minY:-2,maxY:Math.max(y0+hinge,y1+latch),maxY0:y0+hinge,maxY1:y1+latch},
      rail:{x0,z0,x1,z1,r:.16,y:(y0+hinge+y1+latch)/2,y0:y0+hinge,y1:y1+latch,jumpOnly:true}};
  }));
}

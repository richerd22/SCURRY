export function residentBlocksStep(x,z,nx,nz,resident,gap) {
  if(!resident.mesh?.visible||resident.underground)return false;
  const {x:rx,z:rz}=resident.pos||resident;
  const next=(rx-nx)**2+(rz-nz)**2;
  return next<gap*gap&&next<(rx-x)**2+(rz-z)**2;
}

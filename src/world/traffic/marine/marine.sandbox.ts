import * as THREE from 'three';
import type { CameraPose, SandboxModule } from '../../../core/world-types';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const initial: CameraPose = { pos: v(-690, 7, -760), target: v(-760, 2, -735), fov: 50 };

/** ?sandbox=traffic-marine&bview=<name>. Params: at=<seconds>, mark=<stop id> (starts just before a boat docks there), passengers, cat (showcase catamaran), speed, scale, racing, lead. */
const sandbox: SandboxModule = {
  id: 'traffic-marine', name: 'Marine traffic', kind: 'vehicle', radius: 20, ground: false, view: initial,
  async build(ctx, args) {
    const { buildSandbox } = await import('./sandboxScene');
    return buildSandbox(ctx, args, new THREE.Group());
  },
};
export default sandbox;

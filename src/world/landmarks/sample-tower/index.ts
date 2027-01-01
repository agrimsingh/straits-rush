import * as THREE from 'three';
import type { LandmarkModule } from '../../../core/world-types';

// Placeholder landmark; hidden automatically once any real landmark exists.
const lm: LandmarkModule = {
  id: 'sample-tower', name: 'Sample Tower', stub: true,
  origin: { x: 400, y: 4, z: 0 }, radius: 60, height: 180,
  footprint: [[[350, -50], [450, -50], [450, 50], [350, 50]]],
  views: { main: { pos: { x: 0, y: 40, z: 150 }, target: { x: 400, y: 90, z: 0 } } },
  build(ctx) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(30, 40, 180, 6).translate(0, 90, 0), ctx.materials.get('glass'));
    m.castShadow = true;
    return m;
  },
};
export default lm;

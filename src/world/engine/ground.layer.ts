import type { WorldLayer } from '../../core/world-types';
// Placeholder ground. A real terrain layer using slot 'ground' replaces it.
const layer: WorldLayer = { id: 'ground', slot: 'ground', stub: true, lodDistances: [2500], tileSize: 1024, worker: { builder: 'world/engine/ground.builder.ts' } };
export default layer;

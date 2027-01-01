import type { SandboxModule } from '../../../core/world-types';

/** ?sandbox=vprobe-faults&faults=all|none|hole,backface,zfight,pop,black */
const sb: SandboxModule = {
  id: 'vprobe-faults', name: 'Visual probe faults', kind: 'other', radius: 80, ground: false,
  view: { pos: { x: 0, y: 5, z: 0 }, target: { x: 0, y: 1.5, z: -16 }, fov: 60 },
  build: async (ctx, args) => (await import('./fixture')).buildFixture(ctx, args),
};
// Registered only when asked for, so the fixture never becomes the default sandbox.
const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
export default q && [q.get('sandbox'), q.get('scene')].some((v) => v?.endsWith(sb.id)) ? sb : [];

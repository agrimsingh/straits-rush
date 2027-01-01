import type { TileBuilder } from '../../core/world-types';
const b: TileBuilder = {
  build({ tile }) {
    const s = tile.size, y = 4;
    return { meshes: [{ material: 'concrete', materialOpts: { color: (tile.tx + tile.tz) & 1 ? 0x77756e : 0x7d7b74 }, castShadow: false,
      positions: new Float32Array([0, y, 0, 0, y, s, s, y, s, s, y, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
      indices: new Uint16Array([0, 1, 2, 0, 2, 3]) }] };
  },
};
export default b;

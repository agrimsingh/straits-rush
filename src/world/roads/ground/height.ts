import type { City } from '../kit/city';
import { Grid } from '../kit/geom';
import { insetY, layoutOf, segInset, type St } from './layout';
import { DROP } from './terrain';

interface Quad { a: St; b: St }

function index(city: City) {
  return city.memo('ground.recess', () => {
    const g = new Grid<Quad>(16);
    for (const r of layoutOf(city).runs) for (let i = 0; i + 1 < r.st.length; i++) {
      const a = r.st[i], b = r.st[i + 1];
      if (!segInset(a, b)) continue;
      const xs = [a.x, b.x, a.x + a.nx * a.d, b.x + b.nx * b.d], zs = [a.z, b.z, a.z + a.nz * a.d, b.z + b.nz * b.d];
      g.insert({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }, { a, b });
    }
    return g;
  });
}

/**
 * How far (metres, >= 0) the waterfront floor at (x, z) lies below the nominal ground inside lowered
 * walks and seating steps. Steps are eased into a ramp. Constant time after the first call.
 */
export function recessAt(city: City, x: number, z: number): number {
  for (const { a, b } of index(city).cell(x, z)) {
    const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
    const t = ((x - a.x) * ex + (z - a.z) * ez) / l2;
    if (t < -0.1 || t > 1.1) continue;
    // inside the quad spanned by the two station normals
    const sa = (x - a.x) * a.nz * -1 + (z - a.z) * a.nx, sb = (x - b.x) * b.nz * -1 + (z - b.z) * b.nx;
    if (sa < 0 || sb > 0) continue;
    const u = sa / (sa - sb || 1), nx = a.nx + (b.nx - a.nx) * u, nz = a.nz + (b.nz - a.nz) * u;
    const off = ((x - a.x - ex * u) * nx + (z - a.z - ez * u) * nz) / (nx * nx + nz * nz);
    if (off < 0 || off >= a.d) continue;
    return Math.max(0, a.top - insetY(a, a.kind, off));
  }
  return 0;
}

/** Walking height of the ground layer's surface, recesses included. */
export const walkHeight = (city: City, x: number, z: number) => layoutOf(city).groundY(x, z) + DROP - recessAt(city, x, z);

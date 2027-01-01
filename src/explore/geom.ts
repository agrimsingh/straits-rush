import type { Ring } from '../core/geo';

/** Closest point on a ring's outline. Writes into a shared record. */
export const near = { x: 0, z: 0, d: 0 };
export function closestOnRing(x: number, z: number, ring: Ring) {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0], az = ring[j][1], dx = ring[i][0] - ax, dz = ring[i][1] - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + dx * t, cz = az + dz * t, d = (x - cx) ** 2 + (z - cz) ** 2;
    if (d < best) { best = d; near.x = cx; near.z = cz; }
  }
  near.d = Math.sqrt(best);
  return near;
}

export function rectRing(cx: number, cz: number, hw: number, hd: number, heading = 0): [number, number][] {
  const c = Math.cos(heading), s = Math.sin(heading);
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as const).map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
}

/** Circle versus oriented box (half extents along local x and z, rotated like three.js rotation.y). */
export function boxContact(x: number, z: number, r: number, cx: number, cz: number, hw: number, hd: number, heading: number) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const dx = x - cx, dz = z - cz;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const qx = Math.max(-hw, Math.min(hw, lx)), qz = Math.max(-hd, Math.min(hd, lz));
  let nx = lx - qx, nz = lz - qz, depth: number;
  const d = Math.hypot(nx, nz);
  if (d > 1e-6) {
    if (d >= r) return null;
    nx /= d; nz /= d; depth = r - d;
  } else {
    const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
    if (px < pz) { nx = lx < 0 ? -1 : 1; nz = 0; depth = px + r; } else { nx = 0; nz = lz < 0 ? -1 : 1; depth = pz + r; }
  }
  return { nx: nx * c + nz * s, nz: -nx * s + nz * c, depth };
}

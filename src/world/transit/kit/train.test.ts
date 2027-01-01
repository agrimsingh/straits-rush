import { describe, expect, it } from 'vitest';
import type { UV } from './atlas';
import { LIGHT_MAX, P, type MeshArrays } from './mesh';
import { CAR, DOORS, DOOR_H, DOOR_W, HALF_W } from './stock';
import { STYLES, buildCar, type CarGeo, type TrainSigns } from './train';

const r = (w: number, h: number, o = 0.1): UV => [o, o, o + w / 2048, o + h / 2048];
const signs: TrainSigns = { map: [r(768, 80, 0.1), r(768, 80, 0.3)], ad: [r(384, 48, 0.5), r(384, 48, 0.55)], pcp: r(64, 80, 0.6), info: r(128, 192, 0.9), dest: r(256, 36, 0.7), seat: r(64, 80, 0.6), wheel: r(64, 64, 0.8) };

const tris = (m: MeshArrays) => m.idx.length / 3;
const cache = new Map<string, CarGeo>();
const car = (k: string, cab: number, lod: number) => {
  const key = `${k}${cab}${lod}`;
  if (!cache.has(key)) cache.set(key, buildCar(STYLES[k], cab + 1, cab, signs, lod));
  return cache.get(key)!;
};

/** Distance along a ray to the nearest triangle, or Infinity. */
function cast(m: MeshArrays, o: number[], d: number[], skip?: (cx: number, cy: number, cz: number) => boolean) {
  let best = Infinity; const p = m.pos;
  for (let i = 0; i < m.idx.length; i += 3) {
    const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3;
    // rays here are axis-aligned, so two quick slab tests reject most triangles
    if (d[1] === 0 && ((p[a + 1] > o[1] && p[b + 1] > o[1] && p[c + 1] > o[1]) || (p[a + 1] < o[1] && p[b + 1] < o[1] && p[c + 1] < o[1]))) continue;
    const e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [o[0] - p[a], o[1] - p[a + 1], o[2] - p[a + 2]], f = 1 / det;
    const u = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]);
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = f * (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]);
    if (v < 0 || u + v > 1) continue;
    const t = f * (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]);
    if (t > 0 && t < best && !skip?.(p[a], p[a + 1], p[a + 2])) best = t;
  }
  return best;
}

for (const k of Object.keys(STYLES)) for (const cab of [-1, 0, 1]) for (const lod of [0, 1]) {
  describe(`${k} cab ${cab} lod ${lod}`, () => {
    it('stays within the triangle budget', () => {
      const c = car(k, cab, lod), n = tris(c.body) + tris(c.glass);
      expect(n).toBeGreaterThan(500);
      expect(n).toBeLessThan(lod ? 6000 : 60000);
    });

    it('has finite data, matching winding and bounded light', () => {
      const c = car(k, cab, lod);
      for (const m of [c.body, c.glass, c.leaf]) {
        const n = m.pos.length / 3;
        let bad = 0, inverted = 0, peak = 0;
        for (let i = 0; i < n; i++) {
          const l = Math.hypot(m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]);
          if (!(Math.abs(l - 1) < 0.01) || !Number.isFinite(m.pos[i * 3] + m.pos[i * 3 + 1] + m.pos[i * 3 + 2] + m.uv[i * 2] + m.uv[i * 2 + 1])) bad++;
          if (m.light[i * 4 + 3] !== 255 || m.light[i * 4] === 0) bad++;
          peak = Math.max(peak, (m.light[i * 4] / 255) * LIGHT_MAX);
        }
        const p = m.pos;
        for (let i = 0; i < m.idx.length; i += 3) {
          const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, d = m.idx[i + 2] * 3;
          const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const N = m.nrm, dotn = nx * (N[a] + N[b] + N[d]) + ny * (N[a + 1] + N[b + 1] + N[d + 1]) + nz * (N[a + 2] + N[b + 2] + N[d + 2]);
          if (dotn < 0) inverted++;
        }
        expect(bad).toBe(0);
        expect(inverted).toBe(0);
        expect(peak).toBeLessThan(2.5);
      }
    });

    it('leaves doorways, gangways and the aisle clear', () => {
      const { body } = car(k, cab, lod);
      for (const d of DOORS) for (const s of [-1, 1]) for (const [o, y] of [[-0.6, 0.3], [0.6, 1.8]]) expect(cast(body, [s * 0.5, y, d + o], [s, 0, 0])).toBeGreaterThan(1.5);
      if (cab === 0) for (const x of [-0.7, 0.7]) expect(cast(body, [x, 1.0, -CAR], [0, 0, 1])).toBe(Infinity);
      const nearPole = (x: number, _y: number, z: number) => Math.abs(x) < 0.2 && DOORS.some((d) => Math.abs(z - d) < 0.2);
      for (const x of [-0.93, -0.4, 0.4, 0.93]) for (const y of [0.3, 1.2, 1.55]) {
        expect(cast(body, [x, y, -10], [0, 0, 1], nearPole)).toBeGreaterThan(20);
      }
    });

    it('encloses the door leaves when they slide open', () => {
      const { body, leaf } = car(k, cab, lod);
      let t = 0, z0 = 0, z1 = 0, top = 0;
      for (let i = 0; i < leaf.pos.length; i += 3) { t = Math.max(t, Math.abs(leaf.pos[i])); z0 = Math.min(z0, leaf.pos[i + 2]); z1 = Math.max(z1, leaf.pos[i + 2]); top = Math.max(top, leaf.pos[i + 1]); }
      expect(z0).toBeCloseTo(-DOOR_W / 4, 2); expect(z1).toBeCloseTo(DOOR_W / 4, 2); expect(top).toBeLessThanOrEqual(DOOR_H + 1e-3);
      const d = DOORS[1];
      for (const s of [-1, 1]) for (const x of [-t + 0.005, t - 0.005]) for (const y of [0.2, 1.0, 1.9]) for (const dir of [-1, 1]) {
        // nothing inside the travel of the leaf
        expect(cast(body, [s * (1.52 + x), y, d], [0, 0, dir])).toBeGreaterThan(DOOR_W - 0.01);
        const z = d + dir * (DOOR_W / 2 + 0.4);
        expect(cast(body, [s * 1.52, y, z], [s, 0, 0])).toBeLessThan(HALF_W - 1.5);
        expect(cast(body, [s * 1.52, y, z], [-s, 0, 0])).toBeLessThan(0.2);
      }
    });

    it('centres a pole on every doorway and puts each route map on its side', () => {
      const { body, seats } = car(k, cab, lod);
      // the refurbished C751A and the R151 trade some seats for perches
      expect(seats.filter((s) => s.seat).length).toBeGreaterThanOrEqual(k === 'NEL' && !cab ? 28 : k === 'NSL' ? 36 : 42);
      const m = body, side = [0, 0];
      for (let i = 0; i < m.pos.length / 3; i++) {
        if (m.surf[i * 4] !== P.sign) continue;
        const v = m.uv[i * 2 + 1], u = m.uv[i * 2];
        signs.map.forEach((q, j) => { if (u > q[0] - 1e-5 && u < q[2] + 1e-5 && v > q[1] - 1e-5 && v < q[3] + 1e-5) { side[j]++; expect(Math.sign(m.pos[i * 3])).toBe(j ? -1 : 1); } });
      }
      expect(side[0]).toBeGreaterThan(0); expect(side[1]).toBe(side[0]);
      const d = DOORS[2];
      for (const y of [0.4, 2.05]) {
        const a = cast(m, [-0.3, y, d], [1, 0, 0]), b = cast(m, [0.3, y, d], [-1, 0, 0]);
        expect(a).toBeLessThan(0.3); expect(Math.abs(a - b)).toBeLessThan(0.01);
      }
    });
  });
}

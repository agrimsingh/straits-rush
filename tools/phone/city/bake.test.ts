import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CITY_TRACKS, VIEW_TRIS, decodeMesh, parseCity } from '../../../src/phone/city/format';
import { tracks } from '../../../src/sim/registry';
import { trackOf } from '../../../src/sim/track/adapter';
import { loadWorld } from '../../../src/sim/world';
import { area } from '../../../src/world/buildings/core/geom';
import type { Vec2 } from '../../../src/world/buildings/core/types';
import { Corridor } from './corridor';
import { OPENINGS, deepWall, topShadow } from './depth';
import { Sink, TILE, frame, pack, triangulate } from './mesh';

const DIR = 'public/__cursor/assets/phone/city';

describe('city baker', () => {
  it('winds caps upward and walls outward', () => {
    const sq: Vec2[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const { pts, idx } = triangulate(sq);
    const [a, b, c] = idx.slice(0, 3).map((i) => pts[i]);
    expect((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])).toBeGreaterThan(0);
    const s = new Sink(); s.set('grid', [255, 0, 0]); s.prism(sq, 0, 5);
    for (let i = 0; i < s.count; i++) {
      const v = s.v.slice(i * 13, i * 13 + 6);
      if (Math.abs(v[4]) < 0.5) expect((v[0] - 5) * v[3] + (v[2] - 5) * v[5]).toBeGreaterThan(0);
    }
    expect(pack(s, 'solid')[0].info.i).toBe(30);
  });

  it('models facades with recessed openings and crisp local shadows', () => {
    const f = frame([0, 0], [20, 0]);
    for (const name of Object.keys(OPENINGS)) {
      const g = new Sink();
      deepWall(g, { f, y0: 0, y1: 12, bays: 5, floors: 3, tile: TILE[name], col: [200, 200, 200], trim: [220, 220, 220], plain: 'plaster', glass: false, u0: 0, v0: 0, front: 0.3, maxDepth: 1.5, sun: [0.3, 0.7, 0.648], tier: 0, ao: 0.8, seed: 3, hood: 0.5, proud: 0.5 });
      let lo = Infinity, hi = -Infinity, shaded = 0;
      for (let i = 0; i < g.count; i++) {
        const z = g.v[i * 13 + 2]; lo = Math.min(lo, z); hi = Math.max(hi, z);
        if (((g.v[i * 13 + 12] & 0xffff) >> 8) > 0) shaded++;
      }
      expect(g.tris, name).toBeGreaterThan(20);
      expect(lo, name).toBeGreaterThan(-1.25);
      expect(hi - lo, name).toBeGreaterThan(0.3);
      expect(shaded, name).toBeGreaterThan(0);
    }
    const [bottom, , top] = topShadow(0.25);
    expect((top - 0.5) / (top - bottom)).toBeCloseTo(0.25);
  });

  it('trims footprints out of the corridor', async () => {
    await loadWorld();
    const cor = new Corridor(trackOf(tracks.get('chinatown-sprint')!)!);
    const s = cor.segs[40], L = Math.hypot(s.bx - s.ax, s.bz - s.az), nx = (s.bz - s.az) / L, nz = -(s.bx - s.ax) / L, tx = -nz, tz = nx;
    const P = (u: number, d: number): Vec2 => [s.ax + tx * u + nx * d, s.az + tz * u + nz * d];
    const poly = [P(-5, s.l - 3), P(5, s.l - 3), P(5, s.l + 15), P(-5, s.l + 15)];
    expect(cor.hit(poly, s.y, s.y + 10)).not.toBeNull();
    const t = cor.trim(poly, s.y, s.y + 10, P(0, s.l + 6))!;
    expect(cor.hit(t, s.y, s.y + 10)).toBeNull();
    expect(area(t)).toBeGreaterThan(80);
    expect(cor.hit(poly, s.y + 100, s.y + 120)).toBeNull();
  });

  it.skipIf(!existsSync(`${DIR}/river-run.bin`))('keeps baked geometry off every route', async () => {
    await loadWorld();
    for (const id of CITY_TRACKS) {
      const raw = gunzipSync(readFileSync(`${DIR}/${id}.bin`));
      const d = parseCity(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      const cor = new Corridor(trackOf(tracks.get(id)!)!);
      let bad = 0;
      for (const c of d.header.chunks) {
        if (c.kind !== 'solid') continue;
        const { pos } = decodeMesh(d.body, c);
        for (let i = 0; i < c.n; i += 3) {
          const x = c.o[0] + pos[i * 4] * c.q, y = c.o[1] + pos[i * 4 + 1] * c.q, z = c.o[2] + pos[i * 4 + 2] * c.q;
          if (cor.far(x, z) > 60) continue;
          const n = cor.near(x, z, 0, y - 4, y - 0.5, (s) => !s.air && s.kind !== 'water' && s.style !== 'arcade');
          if (n && n.d < -0.5 && y > n.seg.y + 0.5 && y < n.seg.y + 4) bad++;
        }
      }
      expect(bad, id).toBe(0);
      expect(d.header.stats.tris).toBeLessThan(1100000);
      expect(d.header.chunks.length).toBeLessThanOrEqual(150);
      // what always draws leaves room for detail, which the runtime trims to fit
      expect(d.header.stats.baseTris, id).toBeLessThan(VIEW_TRIS - 60000);
    }
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileTrack, trackOf } from '../../../sim/track';
import { FENCED } from '../../../tracks/marina-night/circuit';
import { dressMarina, dressingFor } from '../../../tracks/marina-night/setpieces';
import marina from '../../../tracks/marina-night/track';
import { patchRoad } from '../../lookdev/stretches/raffles/road';
import { buildTrackside } from '../build';
import { chaseRoad, chaseRoadHead } from '../chase';
import type { Ctx } from '../ctx';
import { Geo } from '../geo';
import { SCAN_ROAD, SCAN_ROAD_HEAD } from '../scan';
import { injectDetail } from '../street/detail/shader';
import { TEXELS, packLayout, type Layout, type Row, type Run } from '../street/layout';
import { patchStreet } from '../street/shader';
import type { Cut } from '../street/yield';
import type { DressingMeta } from '../types';
import { cutRelief } from './index';
import { buildDecks, cutView, packDecks, syncCuts, type Decks } from './layout';
import { buildRelief, tagOf, untag } from './relief';
import { DECK_BODY, DECK_LEAN, DECK_OPTIONAL, DECK_SAVINGS, DECK_SKIPS, patchDecks } from './shader';
import { DEFAULTS } from './styles';

describe('decks', () => {
  const track = compileTrack({ id: 'd', name: 'd', closed: false, start: 60, defaults: { width: 18 }, main: [[0, 0], [0, -600]] });
  let ctx!: Ctx, l!: Layout, d!: Decks;
  const near = new Geo();
  const run = { groups: [{ n: 2, dir: 1, bus: 0, drop: 0 }], median: 0, laneW: 3 } as Run;
  const kit = buildTrackside(track, {
    theme: 'river', drawCrowd: false, scanned: true,
    dress: (c) => {
      ctx = c;
      const pi = c.paths[0]!;
      pi.styles.forEach((st, i) => { pi.styles[i] = { ...st, surface: 'asphalt', off: new Set() }; });
      const L = c.paths[0]!.p.length;
      const rows = Array.from({ length: Math.ceil(L) + 1 }, (_, i) => ({ run: i < 200 ? run : null, w: i < 200 ? 0.5 : 0, left: 3, laneW: 3 }) as Row);
      l = { rows, runs: [run], length: L, covered: 200 };
      d = buildDecks(c, l);
      for (const r of d.stretches) r.st = { ...DEFAULTS.bridge };
      const seen = new Map([...c.lods].map(([i, x]) => [i, x.jobs.length]));
      buildRelief(c, d);
      for (const [i, x] of c.lods) x.jobs.slice(seen.get(i) ?? 0).forEach((j) => j(near));
    },
  });

  it('fills only the rows the street leaves bare', () => {
    expect(d.covered).toBeGreaterThan(300);
    expect(d.rows[100]!.r).toBeNull();
    expect(l.rows[199]!.w).toBe(1);
    const data = packLayout({ ...l, rows: l.rows.map((r) => ({ ...r, run: null })) });
    packDecks(d, data);
    expect(data[100 * TEXELS * 4 + 3]).toBe(0);
    expect(data[400 * TEXELS * 4 + 2]).toBeLessThan(0);
  });

  it('finds its place in both road shaders', () => {
    const both = [patchStreet(SCAN_ROAD_HEAD + SCAN_ROAD), patchStreet(chaseRoadHead(SCAN_ROAD_HEAD) + chaseRoad(SCAN_ROAD))];
    for (const src of both) {
      expect(patchDecks(src)).toContain(DECK_BODY);
      expect(patchDecks(src, true)).toContain(DECK_LEAN);
      expect(patchDecks(src, true)).not.toContain(DECK_BODY);
      for (const head of DECK_SKIPS) expect(patchDecks(src)).toContain(`if (!dkOver()) {\n${head}`);
      for (const head of DECK_SAVINGS) expect(patchDecks(src, true)).toContain(`if (!dkOver()) {\n${head}`);
      expect(injectDetail(patchDecks(src, true))).toContain('sdPaint(int(S4.y)');
    }
    for (const [a] of DECK_OPTIONAL) expect(both.some((src) => src.includes(a)), a).toBe(true);
  });

  it('leaves the anchors of the raffles stretch in place', () => {
    const src = patchStreet(chaseRoadHead(SCAN_ROAD_HEAD) + chaseRoad(SCAN_ROAD)), look = { karts: 4, casts: 2, rich: false };
    const base = patchRoad(src, look);
    expect(base.missed).not.toContain('lines');
    expect(base.missed).not.toContain('wear');
    for (const lean of [true, false]) {
      const r = patchRoad(injectDetail(patchDecks(src, lean)), look);
      expect(r.missed).toEqual(base.missed);
      expect(r.src).toContain('if (tmK <= 0.0 && (fam == 0 || fam == 2)) {');
    }
  });

  it('hands cut rows back to the kit', () => {
    const data = new Float32Array(l.rows.length * TEXELS * 4), o = 400 * TEXELS * 4;
    packDecks(d, data);
    expect(data[o + 2]).toBeLessThan(0);
    data[o + 18] = 1; syncCuts(d, data);
    expect(data[o + 3]).toBe(0);
    data[o + 18] = 0; syncCuts(d, data);
    expect(data[o + 3]).toBe(1);
  });

  it('keeps clear of the run-off marina-night paints', () => {
    const t = trackOf(marina)!;
    let m!: Decks, c!: Ctx;
    const k = buildTrackside(t, {
      theme: 'night-circuit', quality: 'low', groundHeight: () => 4, walledSpans: FENCED, dressing: dressingFor(t.data.meta?.dressing as DressingMeta),
      dress: (x) => {
        dressMarina(x); c = x;
        const L = x.paths[0]!.p.length;
        m = buildDecks(x, { rows: Array.from({ length: Math.ceil(L) + 1 }, () => ({ run: null, w: 0 }) as Row), runs: [], length: L, covered: 0 });
      },
    });
    const hook = c.paths[0]!.corners.find((q) => q.id === 'hook')!, side = hook.dir > 0 ? 1 : 0;
    const rows = m.rows.slice(Math.ceil(hook.s0), Math.floor(hook.s1)).filter((r) => r.r && r.taken[side]);
    expect(rows.length).toBeGreaterThan(10);
    for (const r of rows) { expect(r.runoff[side]).toBe(0); expect(r.kerb[side]).toBe(0); }
    k.dispose();
  });

  it('models relief and drops it under decal cuts', () => {
    expect(near.idx.length).toBeGreaterThan(300);
    expect(d.stretches[0]!.joints.length).toBeGreaterThan(0);
    expect(untag(tagOf(321, 2))).toEqual([321, 2]);
    expect(untag(0)).toBeNull();
    const calls: Cut[] = [];
    const k = Object.assign(kit, { cut: (c: Cut) => { calls.push(c); return () => {}; } });
    cutRelief(k, ctx, cutView(l, d), d);
    const box = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
    k.cut({ layers: ['decal'], box, hit: (_x, _y, _z, v, g) => g.attributes.aUv!.getY(v) > 400 });
    expect(calls[1]!.layers).toEqual(['solid']);
    const g = near.build();
    let hit = 0, kept = 0;
    for (let v = 0; v < near.count; v++) {
      const [row] = untag(g.attributes.aExt!.getW(v))!;
      const h = calls[1]!.hit(0, 0, 0, v, g);
      expect(h).toBe(row > 400);
      if (h) hit++; else kept++;
    }
    expect(hit * kept).toBeGreaterThan(0);
    kit.dispose();
  });
});

import { describe, expect, it } from 'vitest';
import { splitCell } from '../hero/batch';
import type { Part } from '../hero/batch';
import type { HeroEntry } from '../hero/format';
import { ViewTrack, drawsAlone, heroBudget, heroReach, placeCandidate, planLods, planLodsLegacy, screenSize, viewWeight } from '../hero/plan';
import type { Candidate, PlanState } from '../hero/plan';

const entry = (x: number, z: number, h: number, tris = [60000, 8000, 1500], w = 40, more: Partial<HeroEntry> = {}): HeroEntry => ({
  id: `t${x}_${z}`, replaces: ['w1'], min: [x - w / 2, 4, z - w / 2], max: [x + w / 2, 4 + h, z + w / 2], ground: 4,
  lods: tris.map((t) => ({ file: '', tris: t, bytes: 0 })), lights: [], ...more,
});

/** A deterministic field of towers around the origin. */
function field(n: number, radius = 1600): HeroEntry[] {
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => {
    const a = r() * Math.PI * 2, d = 80 + Math.sqrt(r()) * radius, h = 40 + r() * 200;
    return entry(Math.cos(a) * d, Math.sin(a) * d, h, h > 80 ? [60000, 8000, 1500] : [40000, 5000, 800]);
  });
}

function cands(list: HeroEntry[], x = 0, z = 0, yaw: number | null = 0, prev?: number[]): Candidate[] {
  return list.map((e, i) => {
    const d = Math.hypot(Math.max(e.min[0] - x, 0, x - e.max[0]), Math.max(e.min[2] - z, 0, z - e.max[2]));
    const c: Candidate = { d, tris: e.lods.map((l) => l.tris), reach: heroReach(e, 'medium'), prev: prev?.[i] ?? -1, solo: drawsAlone(e) };
    return yaw === null ? c : placeCandidate(c, e, x, z, Math.sin(yaw), -Math.cos(yaw));
  });
}
const sum = (cs: Candidate[], p: number[], lod?: number) => p.reduce((s, w, i) => s + (w >= 0 && (lod === undefined || w === lod) ? cs[i].tris[w] : 0), 0);
const inRange = (c: Candidate) => c.d <= c.reach.cull;

describe('hero LOD plan', () => {
  const B = heroBudget(1);

  it('matches the single pass while few heroes are in range', () => {
    const cs = cands(field(60)), st: PlanState = { crowded: false };
    expect(planLods(cs, B, st)).toEqual(planLodsLegacy(cs, B));
    expect(st.crowded).toBe(false);
  });

  it('keeps every hero in range when crowded, within the total budget', () => {
    const cs = cands(field(200)), st: PlanState = { crowded: false };
    const old = planLodsLegacy(cs, B), now = planLods(cs, B, st);
    expect(st.crowded).toBe(true);
    expect(old.filter((w) => w >= 0).length).toBe(B.count);
    cs.forEach((c, i) => expect(now[i] >= 0).toBe(inRange(c)));
    expect(sum(cs, now)).toBeLessThanOrEqual(B.total);
    expect(sum(cs, now, 0)).toBeLessThanOrEqual(B.near);
    expect(sum(cs, now, 1)).toBeLessThanOrEqual(B.mid);
    expect(planLods(cs, { ...B, legacy: true })).toEqual(old);
  });

  it('holds the far allowance and the count of heroes that draw alone', () => {
    const list = field(700, 1200).map((e, i) => (i % 3 ? e : { ...e, atlas: { maps: 1, bytes: 1 } }));
    const cs = cands(list), p = planLods(cs, B);
    const shown = cs.filter((_, i) => p[i] >= 0);
    expect(shown.length).toBeLessThanOrEqual(B.farCount!);
    expect(shown.filter((c) => c.solo).length).toBeLessThanOrEqual(B.soloCount!);
    expect(shown.reduce((s, c) => s + c.tris[2], 0)).toBeLessThanOrEqual(B.far!);
  });

  it('prefers the larger building on screen over a nearer small one', () => {
    const small = entry(0, -450, 90, [60000, 8000, 1500], 25), big = entry(60, -600, 280, [60000, 8000, 1500], 60);
    const cs = cands([small, big, ...field(150, 1500).map((e) => ({ ...e, min: [e.min[0], 4, e.min[2] + 2600] as HeroEntry['min'], max: [e.max[0], e.max[1], e.max[2] + 2600] as HeroEntry['max'] }))]);
    expect(screenSize(cs[1])).toBeGreaterThan(screenSize(cs[0]));
    const p = planLods(cs, { ...B, count: 20, mid: 9000 });
    expect(p.slice(0, 2)).toEqual([2, 1]);
  });

  it('spends LOD1 ahead of the camera first', () => {
    const ring = Array.from({ length: 160 }, (_, i) => { const a = (i * Math.PI) / 20, d = 380 + 90 * Math.floor(i / 40); return entry(Math.sin(a) * d, -Math.cos(a) * d, 160); });
    for (const yaw of [0, 2, 4]) {
      const cs = cands(ring, 0, 0, yaw), p = planLods(cs, B);
      const n = (f: (o: number) => boolean) => cs.filter((c, i) => p[i] === 1 && f(c.off!)).length;
      expect(n((o) => o < 0.8)).toBeGreaterThan(10);
      expect(n((o) => o > 2)).toBe(0);
    }
  });

  it('gives full weight past the frame edge and close by', () => {
    const c = cands([entry(0, -500, 150)])[0];
    expect(viewWeight({ ...c, off: 1 })).toBe(1);
    expect(viewWeight({ ...c, off: 3 })).toBeLessThan(0.6);
    expect(viewWeight({ ...c, off: 3, d: 40 })).toBe(1);
    expect(viewWeight({ ...c, off: undefined })).toBe(1);
  });

  it('never adds or removes a hero when the camera turns, and rarely swaps one in view', () => {
    const list = field(260), st: PlanState = { crowded: false };
    let prev = planLods(cands(list), B, st), swaps = 0;
    for (let k = 1; k <= 36; k++) {
      const cs = cands(list, 0, 0, (k * Math.PI) / 18, prev), p = planLods(cs, B, st);
      p.forEach((w, i) => {
        expect(w >= 0).toBe(prev[i] >= 0);
        if (w > prev[i] && cs[i].off! < 0.8) swaps++;
      });
      prev = p;
    }
    expect(swaps).toBeLessThanOrEqual(6);
  });

  it('is stable when replanned on the spot', () => {
    const list = field(260), st: PlanState = { crowded: false };
    let p = planLods(cands(list), B, st);
    p = planLods(cands(list, 0, 0, 0, p), B, st);
    expect(planLods(cands(list, 0, 0, 0, p), B, st)).toEqual(p);
  });

  it('leaves the crowded allocation only well below the threshold', () => {
    const list = field(400).filter((e) => inRange(cands([e])[0]));
    const st: PlanState = { crowded: false };
    planLods(cands(list.slice(0, B.count + 2)), B, st); expect(st.crowded).toBe(true);
    planLods(cands(list.slice(0, B.count - 4)), B, st); expect(st.crowded).toBe(true);
    planLods(cands(list.slice(0, 40)), B, st); expect(st.crowded).toBe(false);
  });

  it('honours forced LODs and heroes with fewer LODs', () => {
    const cs = cands([entry(0, -900, 150), entry(100, -100, 150, [20000]), entry(-100, -100, 150, [20000, 5000]), ...field(200)]);
    cs[0].force = 0;
    const p = planLods(cs, B);
    expect(p[0]).toBe(0); expect(p[1]).toBe(0); expect(p[2]).toBeGreaterThanOrEqual(0);
  });

  it('shows no fewer heroes that draw alone than the single pass on low', () => {
    const low = heroBudget(0), list = field(90, 900).map((e) => ({ ...e, atlas: { maps: 1, bytes: 1 } }));
    const cs = cands(list).map((c, i) => ({ ...c, reach: heroReach(list[i], 'low') }));
    const n = (p: number[]) => p.filter((w) => w >= 0).length;
    expect(n(planLods(cs, low))).toBeGreaterThanOrEqual(Math.min(48, n(planLodsLegacy(cs, low))));
  });

  it('holds more heroes on high than on medium', () => {
    const high = heroBudget(2), cs = cands(field(400)), p = planLods(cs, high);
    expect(high.far!).toBeGreaterThan(B.far!);
    expect(p.filter((w) => w >= 0).length).toBeGreaterThan(high.count);
    expect(sum(cs, p)).toBeLessThanOrEqual(high.total);
  });

  it('skips LOD0 on low', () => {
    const cs = cands(field(260)), p = planLods(cs, heroBudget(0));
    expect(p).not.toContain(0);
    expect(p.filter((w) => w >= 0).length).toBeGreaterThan(heroBudget(0).count);
  });
});

describe('view tracking', () => {
  it('follows smoothly, snaps on request and asks for a replan after a real turn', () => {
    const v = new ViewTrack();
    expect(v.turned()).toBe(false);
    v.follow(0, -1, 0.016); expect(v.turned()).toBe(true); v.mark();
    v.follow(0.1, -1, 1); expect(v.turned()).toBe(false);
    v.follow(1, 0, 0.1); expect(v.x).toBeGreaterThan(0.1); expect(v.x).toBeLessThan(0.5);
    for (let i = 0; i < 120; i++) v.follow(1, 0, 1 / 60);
    expect(v.x).toBeGreaterThan(0.99); expect(v.turned()).toBe(true);
    v.follow(-1, 0, 0, true); expect(v.x).toBe(-1);
    v.mark(); v.clear(); expect(v.turned()).toBe(true);
  });
});

describe('splitting crowded cells', () => {
  const mk = (n: number, w = 10): Part[] => Array.from({ length: n }, () => ({ w }));
  it('keeps a light cell whole', () => { expect(splitCell(mk(8), 100).length).toBe(1); });
  it('bounds each part and keeps members where they were', () => {
    const list = mk(30), parts = splitCell(list, 100);
    expect(parts.length).toBe(3);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(10);
    list.forEach((m) => (m.held = true));
    const was = list.map((m) => m.part), more = [...mk(5), ...list.slice(3)];
    splitCell(more, 100);
    expect(list.slice(3).map((m) => m.part)).toEqual(was.slice(3));
    expect(more.slice(0, 3).every((m) => m.part === 0)).toBe(true);
  });
  it('does not strand a single member', () => { expect(splitCell(mk(11), 100).map((p) => p.length)).toEqual([11]); });
});

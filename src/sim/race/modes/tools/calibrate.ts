// Measures and surveys one generated errand, whatever its kind.
import type { RaceSim } from '../../../sim';
import { goldOf, type FreeRoam } from '../roam/runtime';
import { goldFor, limitFor, planChase, tierOf } from '../roam/targets';
import type { ErrandDef } from '../roam/types';
import { MODES_TUNING } from '../tuning';
import { baseline, chaseTrace, claimer, follow, lineScore, offPace, settle, tail, TRACE, type ClaimStyle, type Drive, type DriveOpts, type P } from './drive';

const R = MODES_TUNING.roam;
const f1 = (v: number) => Math.round(v * 10) / 10;
const took = (d: Drive) => (d.done ? f1(d.res.time) : null);

export interface Bench {
  open: (e: ErrandDef) => RaceSim;
  path: P[];
  half: number;
  corners?: boolean;
  route?: ClaimStyle['route'];
  /** Another driver for this layout, such as the course's racing line. */
  alt?: (sim: RaceSim, limit: number) => number | null;
}

const STYLES: ClaimStyle[] = [{ top: 28 }, { top: 28, park: true }, { top: 24, brake: 0.9 }, { top: 22, park: true, brake: 0.45 }];
const LANES: ClaimStyle[] = [{ top: 28, lane: true }, { top: 26, lane: true, brake: 0.8 }, { top: 24, lane: true, brake: 0.5 }, { top: 28, park: true }];
const claimRuns = (b: Bench, e: ErrandDef, limit = 40) => ((e.objective as { driver?: { backward?: boolean } }).driver?.backward ? LANES : STYLES).map((s) => claimer(b.open(e), 28, limit, { ...s, route: b.route }));
const slowClaim = (b: Bench, e: ErrandDef, limit = 40) => claimer(b.open(e), 16, limit, { top: 16, brake: 0.4, route: b.route, lane: (e.objective as { driver?: { backward?: boolean } }).driver?.backward });

const SLIDES: DriveOpts[] = [{ drift: true, corner: 22 }, { drift: true, corner: 25 }, { drift: true, corner: 28 }, { drift: true, half: 4 }, { drift: true, half: 6 }];
export function stuntScores(b: Bench, e: ErrandDef): number[] {
  if (e.theme === 'rail') return [60, 24, 20].map((v) => lineScore(b.open(e), b.path, v < 60 ? { pace: { of: { trace: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => i * v * TRACE) } as Drive, share: 1 } } : {}));
  return SLIDES.map((o) => lineScore(b.open(e), b.path, o));
}

/** The errand with targets taken from driven runs, or null when it cannot be driven cleanly. */
export function calibrate(e0: ErrandDef, b: Bench): ErrandDef | null {
  const { estimated: _, ...e } = e0;
  const o = e.objective, t = tierOf(e.difficulty), open = (x: ErrandDef) => () => b.open(x);
  switch (o.type) {
    case 'chase': {
      const tr = chaseTrace(b.open, e, b.path, b.half, b.corners), d = { ...e, ...planChase(o.path, tr.main, TRACE, e.difficulty, tr.grip) };
      if (o.racerId) Object.assign(d.objective, { racerId: o.racerId, kartId: o.kartId });
      const base = baseline(open(d), b.path, b.half, 20, b.corners);
      return base.done ? settle(d, base, open(d), b.path) : null;
    }
    case 'shadow': {
      const a = tail(b.open(e), b.path), s = tail(b.open(e), b.path, 21);
      if (!a.done) return null;
      const par = f1(a.res.time);
      return { ...e, par, gold: f1(par * R.shadowGold[t]), time: Math.ceil(Math.max(par + 5, Math.min(e.time + 6, Math.max(par * R.shadowPass, s.done ? s.res.time + 3 : 0)))) };
    }
    case 'claim': {
      const d = o.driver;
      if (!d) return e;
      const solo = { ...e, time: 90, objective: { ...o, driver: { ...d, speed: 0.5 } } };
      const runs = claimRuns(b, solo, 0).filter((r) => r.done).map((r) => r.res.time).sort((x, y) => x - y);
      if (runs.length < 2 || runs[0] > 55) return null;
      const slow = slowClaim(b, solo, 0);
      // Pace the rival so its deciding claim lands a little after a slow driver finishes.
      const spare = o.zones.length - (o.count ?? o.zones.length) + 1;
      const roomy = !!d.backward && R.clearClaims.includes(e.district);
      const deadline = roomy ? Math.min(60, Math.max(runs[0] * 2, runs[runs.length - 1] * 1.3, slow.done ? slow.res.time * 1.3 : 0)) : Math.min(runs[0] * 2, Math.max(runs[runs.length - 1] * 1.15, runs[0] * 1.5, slow.done ? slow.res.time * 1.1 : 0));
      let live: ErrandDef = { ...e, time: Math.ceil(Math.min(80, Math.max(30, deadline))) };
      for (let k = 0; k < 5; k++) {
        const probe = { ...live, time: 120, objective: { ...(live.objective as typeof o), count: o.zones.length } };
        const sim = b.open(probe), r = sim.services.freeroam as FreeRoam;
        r.holdOpen = true;
        let lost = 0;
        while (r.active && lost < spare) { sim.stepSeconds(0.25); lost = r.active ? r.active.taken.filter(Boolean).length : spare; }
        const at = r.active?.elapsed ?? 120;
        const cur = (live.objective as typeof o).driver!;
        if (Math.abs(at - deadline) < 2 && k) break;
        const f = Math.max(0.5, Math.min(2, deadline / at));
        const speed = f1(Math.max(12, Math.min(26, cur.speed / Math.sqrt(f))));
        live = { ...live, objective: { ...o, driver: { ...cur, speed, hold: f1(Math.max(1, Math.min(20, cur.hold! + (deadline - at) / spare * 0.8))) } } };
      }
      if (runs[runs.length - 1] > runs[0] * 1.8) return null;
      const got = claimRuns(b, live, 0).filter((r) => r.done).map((r) => r.res.time).sort((x, y) => x - y);
      if (got.length < 3) return null;
      // Gold sits between the quickest style and the middle of the pack.
      const par = f1(got[0]), mid = got[Math.floor(got.length / 2)];
      if (roomy) return { ...live, par, gold: f1(Math.max(par * 1.1, mid * 1.05)) };
      return { ...live, par, gold: f1(Math.max(par * 1.06, Math.min(par * 1.15, (par + mid) / 2 + 0.5))) };
    }
    case 'stunts': {
      const v = stuntScores(b, e).sort((x, y) => x - y);
      const low = v[e.theme === 'rail' ? 0 : 2], high = v[v.length - 1];
      if (low < 200) return null;
      const target = Math.round((low * (e.theme === 'rail' ? 0.7 : 0.6 + t * 0.07)) / 10) * 10;
      return { ...e, objective: { ...o, target }, gold: Math.round((e.theme === 'rail' ? Math.max(target * 1.15, Math.min(high * 0.9, target * 1.5)) : low * (0.85 + t * 0.05)) / 10) * 10 };
    }
    default: {
      const base = baseline(open(e), b.path, b.half, 60, b.corners);
      const line = b.alt?.(b.open(e), 60) ?? null;
      if (!base.done && line === null) return null;
      if (b.corners && base.fast.knocks > 1) return null;
      const grip = f1(base.done ? base.grip.res.time : line!), par = f1(Math.min(base.done ? base.fast.res.time : Infinity, line ?? Infinity));
      const full = Math.max(e.theme ? 20 : 0, limitFor(par, e.difficulty, grip));
      const { grip: _g, gold: _o, ...rest } = e;
      const out: ErrandDef = { ...rest, time: full, par, ...(grip > par ? { grip } : {}) };
      if (o.type === 'gates' && o.extend) return { ...out, time: Math.max(8, Math.ceil(full - o.extend * (o.gates.length - 1)) + 4), gold: goldFor(par, e.difficulty, grip) };
      return out;
    }
  }
}

/** Drive one errand at several paces. */
export function examine(e: ErrandDef, b: Bench) {
  const o = e.objective, open = () => b.open(e);
  const ext = o.type === 'gates' && o.extend ? o.extend * (o.gates.length - 1) : 0;
  const head = { id: e.id, kind: o.type, ...(e.theme ? { theme: e.theme } : {}), difficulty: e.difficulty ?? 1, district: e.district, par: e.par ?? null, gold: goldOf(e), limit: e.time + ext };
  if (o.type === 'stunts') return { ...head, driven: null, target: o.target, scores: stuntScores(b, e).map(Math.round) };
  if (o.type === 'claim') {
    const runs = claimRuns(b, e), ok = runs.filter((r) => r.done).sort((x, y) => x.res.time - y.res.time);
    return { ...head, driven: ok[0] ? took(ok[0]) : null, grip: ok.length ? took(ok[ok.length - 1]) : null, styles: runs.map(took), slow: took(slowClaim(b, e)), knocks: ok[0]?.knocks ?? 0, rival: o.driver ? { speed: o.driver.speed, hold: o.driver.hold } : o.rival };
  }
  if (o.type === 'shadow') {
    const a = tail(open(), b.path);
    return { ...head, driven: took(a), grip: took(a), at25: took(tail(open(), b.path, 25)), at80: took(tail(open(), b.path, 22.4)), slow: took(tail(open(), b.path, 20)), knocks: a.knocks };
  }
  const base = baseline(open, b.path, b.half, 50, b.corners);
  const line = b.alt?.(open(), 50) ?? null;
  return {
    ...head,
    driven: took(base.fast) ?? (line === null ? null : f1(line)), grip: took(base.grip), drift: took(base.drift), boosts: base.drift.boosts,
    at97: base.done ? took(offPace(open(), b.path, base.grip)) : null,
    at25: took(follow(open(), b.path, 40, 25)), at80: took(follow(open(), b.path, 40, 22.4)), slow: took(follow(open(), b.path, 40, 22)),
    ...(o.type === 'chase' ? { peak: f1(base.fast.peak), catches: o.catches, speed: o.speed } : {}),
    ...(b.alt ? { line: line === null ? null : f1(line) } : {}),
    knocks: base.fast.knocks,
  };
}

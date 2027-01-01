import { trackOutline, type TrackRuntime } from '../../../src/sim/trackTypes';
import type { SimApi, StepHooks } from '../../../src/sim/sim';
import { r1, type OutlineRoute, type Section, type ShortcutInfo, type TrackInfo } from './model';

export const forwardSpan = (a: number, b: number, L: number, loop: boolean) => (loop && b < a ? b + L - a : b - a);

export function shortcutInfos(t: TrackRuntime): ShortcutInfo[] {
  return (t.def.shortcuts ?? []).map((c) => {
    let length = 0;
    const p = c.points ?? [];
    for (let i = 1; i < p.length; i++) length += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
    return { id: c.id, s0: c.sStart, s1: c.sEnd, span: forwardSpan(c.sStart, c.sEnd, t.length, t.loop), length, requires: c.requires };
  }).filter((c) => c.span > 1);
}

/** Authored sections if the track has any, else evenly sized slices. */
export function sectionsOf(t: TrackRuntime, want = 0): Section[] {
  const L = t.length;
  if (!want) {
    const anyT = t as any;
    const raw: any[] = [anyT.sections, anyT.track?.data?.sections, anyT.data?.sections, (t.def as any).sections, t.def.params?.sections].find((x) => Array.isArray(x) && x.length) ?? [];
    if (raw.length && !raw.every((c) => c?.tag === 'auto')) {
      const out = raw.filter((c) => !c.path && !(c.route && c.route !== 'main' && c.route !== t.def.main?.id))
        .map((c, i) => ({ name: String(c.name ?? c.id ?? `S${i + 1}`), s0: Number(c.sStart ?? c.s0), s1: Number(c.sEnd ?? c.s1) }))
        .filter((c) => Number.isFinite(c.s0) && Number.isFinite(c.s1) && c.s1 !== c.s0)
        .sort((a, b) => a.s0 - b.s0);
      const covered = out.reduce((a, c) => a + forwardSpan(c.s0, c.s1, L, t.loop), 0);
      if (out.length > 1 && covered > L * 0.8) return out;
    }
    const cuts = (t.def.sectors ?? []).filter((s) => s > 0 && s < L).sort((a, b) => a - b);
    if (cuts.length >= 3) {
      const e = [0, ...cuts, L];
      return e.slice(1).map((s1, i) => ({ name: `Sector ${i + 1}`, s0: e[i], s1 }));
    }
  }
  const n = want || Math.max(4, Math.min(16, Math.round(L / 150)));
  return Array.from({ length: n }, (_, i) => ({ name: `S${i + 1}`, s0: (L * i) / n, s1: (L * (i + 1)) / n }));
}

export function sectionAt(secs: Section[], s: number, L: number): number {
  for (let i = 0; i < secs.length; i++) {
    const c = secs[i];
    if (c.s1 >= c.s0 ? s >= c.s0 && s < c.s1 : s >= c.s0 || s < c.s1) return i;
  }
  return s >= L - 1e-6 && secs.length && secs[secs.length - 1].s1 >= L - 1e-6 ? secs.length - 1 : -1;
}

function outline(t: TrackRuntime): OutlineRoute[] {
  const step = Math.max(2, t.length / 600);
  const mainId = t.def.main?.id ?? 'main';
  const build = (route: string, a: number, b: number): OutlineRoute => {
    const pts: number[][] = [];
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n;
      const m = t.sampleAt(s, route);
      const l = t.pointAt(m.s, m.halfWidth, route), r = t.pointAt(m.s, -m.halfWidth, route);
      pts.push([m.center.x, m.center.z, l.x, l.z, r.x, r.z, s].map(r1));
    }
    return { route, pts };
  };
  let out: OutlineRoute[] = [];
  try {
    out = trackOutline(t, step).map((o) => ({ route: o.route, pts: o.center.map((c, i) => [c.x, c.z, o.left[i].x, o.left[i].z, o.right[i].x, o.right[i].z, o.s[i]].map(r1)) }));
  } catch {
    try { out = [build(mainId, 0, t.length)]; } catch { out = []; }
  }
  // Shortcuts that wrap past the finish or failed to sample: fall back to authored points.
  for (const c of t.def.shortcuts ?? []) {
    const o = out.find((q) => q.route === c.id);
    if (o && o.pts.length > 1 && c.sEnd > c.sStart) continue;
    out = out.filter((q) => q.route !== c.id);
    if (c.points?.length > 1) out.push({ route: c.id, pts: fromPolyline(c.points) });
  }
  if (!out.length && t.def.main?.points?.length) out = [{ route: mainId, pts: fromPolyline(t.def.main.points) }];
  return out;
}

function fromPolyline(p: { x: number; z: number; width: number }[]) {
  let s = 0;
  return p.map((a, i) => {
    const b = p[Math.min(i + 1, p.length - 1)], c = p[Math.max(i - 1, 0)];
    if (i) s += Math.hypot(a.x - c.x, a.z - c.z);
    const dx = b.x - c.x, dz = b.z - c.z, l = Math.hypot(dx, dz) || 1, h = (a.width || 10) / 2;
    const nx = (dz / l) * h, nz = (-dx / l) * h;
    return [a.x, a.z, a.x + nx, a.z + nz, a.x - nx, a.z - nz, s].map(r1);
  });
}

export function describeTrack(sim: SimApi & { hooks?: StepHooks[] }, id: string, sections = 0): TrackInfo {
  const t = sim.track, ol = outline(t);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const o of ol) for (const p of o.pts) for (const i of [0, 2, 4]) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]);
  }
  if (!Number.isFinite(x0)) { x0 = z0 = -100; x1 = z1 = 100; }
  const size = Math.max(x1 - x0, z1 - z0, 50), pad = size * 0.06 + 10;
  const cell = Math.max(1, (size + 2 * pad) / 400);
  const bounds: [number, number, number, number] = [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
  return {
    id, name: t.def.name ?? id, layout: t.def.layout, length: t.length, loop: t.loop,
    laps: sim.status.laps || sim.config.laps, speedClass: sim.config.speedClass, itemsOn: sim.config.items,
    hooks: (sim.hooks ?? []).map((h) => h.id), sections: sectionsOf(t, sections), shortcuts: shortcutInfos(t),
    hazards: (t.def.hazards ?? []).flatMap((h) => [h.id, h.kind]).filter(Boolean),
    outline: ol, bounds, cell,
    gw: Math.ceil((bounds[2] - bounds[0]) / cell), gh: Math.ceil((bounds[3] - bounds[1]) / cell),
    bins: Math.max(8, Math.min(400, Math.round(t.length / 20))),
  };
}

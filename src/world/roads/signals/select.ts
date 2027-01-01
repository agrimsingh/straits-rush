// Selective masks (`signs`, `signals`) and object reporting, applied when a tile is drawn. Pure.
import type { PropKind } from '../kit/clearance';
import type { TileCtx } from '../kit/layer';
import type { Placing } from './draw';
import type { Gantry } from './gantries';
import type { Pole } from './layout';
import type { Sign } from './signs';

type P = { x: number; y: number; z: number };

const signHeight = (s: Sign) => (s.kind === 'camera' ? 4.2 : s.base + s.plates.reduce((a, p) => a + p.h + 0.08, s.plates.length ? 0 : 0.6));
const signRadius = (s: Sign) => (s.kind === 'twin' || s.fit?.mount === 'twin' ? Math.max(1.2, ...s.plates.map((p) => p.w / 2)) : 0.4);

function spanPicked(ctx: TileCtx, kind: PropKind, ax: number, az: number, bx: number, bz: number, y0: number, y1: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
  for (let i = 0; i <= n; i++) if (ctx.clear.picked(kind, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.5, y0, y1)) return true;
  return false;
}

/** False when a `signals` mask removes this pole. */
export function keepPole(ctx: TileCtx, p: Pole, r: Placing): boolean {
  if (ctx.clear.selective) {
    const M = r.mast ? p.mast : undefined;
    if (ctx.clear.picked('signals', r.x, r.z, 0.4, r.y, M ? M.y + 2 : r.y + 4)) return false;
    if (M && spanPicked(ctx, 'signals', r.x, r.z, M.x, M.z, M.y, M.y + 2)) return false;
  }
  if (ctx.note) {
    const M = r.mast ? p.mast : undefined;
    ctx.note({ target: 'signals', kind: M ? 'mast' : p.kind, x: r.x, y: r.y, z: r.z, heading: (M?.heads[0] ?? p.heads[0])?.heading ?? 0, height: M ? M.y + 1.5 - r.y : 3.6, ...(M ? { to: [M.x, M.z] as [number, number] } : {}) });
  }
  return true;
}

export function keepSign(ctx: TileCtx, s: Sign): boolean {
  if (ctx.clear.selective && ctx.clear.picked('signs', s.x, s.z, signRadius(s), s.y, s.y + signHeight(s))) return false;
  ctx.note?.({ target: 'signs', kind: s.plates[0]?.face.k === 'dir' ? 'board' : s.kind, x: s.x, y: s.y, z: s.z, heading: s.face, height: signHeight(s) });
  return true;
}

export function keepGantry(ctx: TileCtx, g: Gantry, r: { L: P | null; R: P | null; y0: number; y1: number }): boolean {
  const a = r.L ?? r.R ?? g.f, b = r.R ?? g.f, A = r.L ?? g.f;
  if (ctx.clear.selective) {
    for (const q of [r.L, r.R]) if (q && ctx.clear.picked('signs', q.x, q.z, 0.6, q.y, r.y1)) return false;
    if (spanPicked(ctx, 'signs', A.x, A.z, b.x, b.z, r.y0, r.y1)) return false;
  }
  ctx.note?.({ target: 'signs', kind: 'gantry-' + g.kind, x: a.x, y: a.y, z: a.z, heading: g.face, height: r.y1 - a.y, to: r.L ? [b.x, b.z] : [g.f.x, g.f.z] });
  return true;
}

import { BUDGETS, type LandmarkMeta } from './pure';

/** Returns human-readable data problems. */
export function validateMeta(m: LandmarkMeta): string[] {
  const err: string[] = [];
  const ok = (c: unknown, msg: string) => { if (!c) err.push(`${m.id}: ${msg}`); };
  ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.id), 'bad id');
  ok(BUDGETS[m.tier], 'bad tier');
  ok(m.bounds?.radius > 0 && m.height > 0, 'bounds/height');
  ok(m.origin[1] > -20 && m.origin[1] < 120, 'origin y implausible');
  ok(m.exclusion?.length > 0, 'no exclusion');
  ok(m.colliders?.length > 0, 'no colliders');
  ok(m.colliders.length <= (m.tier === 'hero' ? 160 : 80), 'too many colliders');
  ok(m.sources?.length > 0, 'no sources');
  for (const e of m.exclusion) ok(e.ring.length >= 3, 'exclusion ring');
  for (const c of m.colliders) { ok(c.y1 > c.y0, 'collider y range'); if (c.shape === 'prism') ok(c.ring.length >= 3, 'collider ring'); }
  for (const p of m.paths ?? []) {
    ok(p.points.length >= 2 && p.width > 0, `path ${p.id}`);
    for (const q of p.points) ok(q.every(Number.isFinite), `path ${p.id} NaN`);
  }
  return err;
}

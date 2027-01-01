import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/skyline-glide/track';
import { makeFrame } from '../../src/sim/track/surface';
export default async function () {
  const t = trackOf(def)!, F = makeFrame(), D: any = t.data;
  for (let s = 2980; s < 3860; s += 40) { const p = t.pointAt(0, s, 0, 0), f = t.frameAt(0, s, F), q: any = t.sampleAt(0, s); console.log(s, p.x.toFixed(0), p.y.toFixed(1), p.z.toFixed(0), ((Math.atan2(f.fx, -f.fz) * 180 / Math.PI + 360) % 360).toFixed(0), q.kind, q.halfWidth.toFixed(1), q.shoulderL, q.shoulderR, q.wallL, q.wallR, q.style); }
  const inb = (s: number) => s > 2950 && s < 3900;
  for (const k of Object.keys(D)) {
    const a = D[k]; if (!Array.isArray(a)) continue;
    for (const r of a) { if (!r || typeof r !== 'object') continue; const s = r.s ?? r.s0 ?? r.apex; if (s !== undefined && inb(s)) console.log(k, JSON.stringify(r, (kk, v) => (Array.isArray(v) && v.length > 6) || kk === 'samples' ? `[${v.length}]` : typeof v === 'number' ? Math.round(v * 10) / 10 : v).slice(0, 400)); }
  }
  console.log(Object.keys(D), D.paths.map((p: any) => [p.index, p.id ?? p.name, p.from, p.to, p.samples[0]?.mainS]));
  console.log(Object.keys(D.meta ?? {}));
}

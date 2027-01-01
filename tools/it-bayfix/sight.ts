import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/skyline-glide/track';
import { sightlines } from '../../src/world/trackside/it/bayfix/sight';
import { UP, Xf, cross, norm, add, type V3 } from '../../src/world/trackside/it/leap-c/geo';
export default async function () {
  const t = trackOf(def)!, gl = t.data.glides[0]!;
  for (const r of [...gl.rings].sort((a, b) => a.s - b.s)) {
    const o: V3 = [r.pos.x, r.pos.y, r.pos.z], h = norm([r.dir.x, 0, r.dir.z]), z = norm([-h[0], -r.dir.y * 0.6, -h[2]]), x = norm(cross(UP, z));
    const f = new Xf(o, x, cross(z, x), z), top = r.radius + 0.4 + 1.95, see = sightlines(t, gl, r.s);
    const inner = Math.sign(t.locateOn(0, o[0], o[1], o[2]).offset);
    const row = (s: number) => [-1.3, -1.1, -0.8, -0.5, -0.15, 0.2, 0.5, 0.8, 1.1].map((e) => { const a = s > 0 ? e : Math.PI - e; return `${e}:${see(add(f.p(Math.cos(a) * top, Math.sin(a) * top, 0), f.x, s * 1.8), 2.5).toFixed(2)}`; }).join(' ');
    console.log(r.id, 'inner', inner, 'under', see(f.p(0, -top - 1.3, 0), 2.5).toFixed(2), 'over', see(f.p(0, top + 1.3, 0), 2.5).toFixed(2));
    console.log('  L', row(-1)); console.log('  R', row(1));
  }
}

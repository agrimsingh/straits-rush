import { clearanceMask, type Track } from '../../sim/track';
import { SIGN, at, frame, P, up, v3, type Mesh } from './kit';

/** Entrance marker of the sand cut through Telok Ayer Park. The trackside kit draws its surface, fence and lights. */
export function parkCut(g: Mesh, track: Track): void {
  const path = track.data.paths.find((p) => p.id === 'park-cut');
  if (!path?.branch) return;
  const sand = path.samples.filter((q) => q.surface === 'sand');
  if (sand.length < 2) return;
  const pi = path.index, s0 = sand[0].s, mask = clearanceMask(track);
  const hw = (s: number) => track.strips[pi].lin(track.strips[pi].hw, s);
  const Pt = (s: number, d: number, h = 0) => v3(track.pointAt(pi, s, d, h));
  g.cover = 0; g.fill = 0.5;
  // Entrance gantry.
  const gs = s0 - 1, w = hw(gs) + 0.9, f = frame(Pt(gs, 0), track.sampleAt(pi, gs).heading), H = 5.6;
  for (const x of [-w, w]) {
    g.contact(at(f, x, 0, 0), 0.8);
    g.m(0x5a3c26, P.wood).prism(f, x, -0.5, 0, 0.4, H + 1.3, 0.4, 0.06, 0.7);
    g.m(0x4ab8a8, P.glow, 0.9).box(f, x, 1.2, 0.21, 0.12, 3.6, 0.04, 1, 0);
  }
  g.m(0x5a3c26, P.wood).box(f, 0, H, 0, 2 * w + 0.8, 0.9, 0.3);
  g.sign(SIGN.cut, 1.4).panel(f, 0, H + 0.05, 0.17, 4.6, 0.8);
  g.m(0x4ab8a8, P.glow, 0.9); for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) g.box(f, sx * (2.9 + i * 0.5), H + 0.25, 0.17, 0.25, 0.4, 0.04, 1, 0);
  // Marker posts leading in from the main road.
  for (let s = 8; s < gs - 3; s += 5) {
    const p = Pt(s, path.branch.side * (hw(s) + 0.7));
    if (mask.distance(p[0], p[2], 10) < 0.4) continue;
    g.m(0x5a3c26, P.wood).lathe(up(p, -0.3), [[0.12, 0], [0.1, 2.3]], 6);
    g.m(0x4ab8a8, P.glow, 1.0).lathe(up(p, 1.6), [[0.13, 0], [0.13, 0.35], [0, 0.4]], 6);
  }
  g.fill = 0;
}


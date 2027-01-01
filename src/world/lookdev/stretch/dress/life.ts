// Street life on Smith and Trengganu Streets, after photos of both: diners and boards outside the restaurants,
// lanterns hung along the fronts, souvenir stalls by the junction and people walking in twos and threes.
import type { Probe } from './chinatown';
import { Xf } from './geo';
import { aframe, banner, dining, display, kiosk, parasol, spinner } from './props';
import { TENANTS } from './shophouse';
import type { Site } from './site';

/** Tables, boards and lanterns in front of a shopfront that an authored building draws. `f` sits on its wall. */
export function outside(site: Site, f: Xf, w: number, room: number, i: number, near: number) {
  const T = TENANTS[i], hw = w / 2;
  site.seed(300 + i); const r = site.rng;
  if (T.k === 'hall' || room < 1.7) return;
  const g = site.g('detail'); g.f = f;
  const z = Math.min(1.1, room * 0.5), face = near;
  if (T.k === 'food' || T.k === 'cafe') {
    const seat = { chair: T.chair ? parseInt(T.chair.slice(1), 16) : 0x4a4038, fill: 0.8 };
    dining(site, g, -near * (hw - 1.3), z, seat);
    if (T.front === 'tables' && hw > 2.2) dining(site, g, near * (hw - 1.3), z, seat);
    else if (r.p(0.5)) banner(site, g, near * (hw - 0.7), z, face, T.hoard ?? 6 + (i % 2));
    else aframe(site, g, near * (hw - 0.8), z, face, i % 3);
  } else {
    display(site, g, -near * (hw - 1.4), z, 1.5, 2);
    spinner(site, g, near * (hw - 0.8), z);
    site.person(f, 0, z + 0.3, -near * 1.5, 'browse');
  }
}

/** Stalls by the junction and the people on the square. */
export function streetLife(site: Site, pr: Probe, front: (s: number, side: number) => number) {
  const R = site.route;
  site.seed(55); const r = site.rng;
  const seat = (s: number, side: number, e: number) => { const f = R.face(s, side, e); f.o = [f.o[0], Math.max(f.o[1], pr.ground(f.o[0], f.o[2])) + 0.06, f.o[2]]; return f; };

  // More souvenir stalls and parasols on the open ground south of the junction.
  for (let i = 0; i < 5; i++) {
    const s = 808 + i * 3.5;
    if (pr.free(s, -1, 8) < 6) continue;
    site.at(s); const g = site.g('props'); g.f = seat(s, -1, 4.4);
    if (i % 2) { display(site, g, 0, 0, 1.8, i); parasol(g, 0, -0.2, i === 1 ? 0xc82a20 : 0x2a6a4a, 1.4, 2.6); site.person(g.f, 0.2, 1.0, Math.PI, 'browse'); site.lamp(g.f.p(0, 2.1, 0.5), 0xfff0e0, 6, 7); }
    else kiosk(site, g, i);
  }
  for (let i = 0; i < 4; i++) {
    const s = 837 + i * 3.6;
    if (pr.free(s, -1, 8) < 6) continue;
    site.at(s); const g = site.g('props'); g.f = seat(s, -1, 4.4); kiosk(site, g, i + 1);
  }

  // Others strolling across the square.
  for (let i = 0; i < 24; i++) {
    const s = r.r(858, 902), side = i % 2 ? 1 : -1, room = front(s, side);
    if (room > 6) site.person(seat(s, side, r.r(4, Math.min(room - 1, 14))), 0, 0, r.r(-3, 3), r.pick(['talk', 'look', 'photo', 'phone']));
  }
}

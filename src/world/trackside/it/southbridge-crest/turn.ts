// The approach to the turn into Upper Hokien Street, with open railings and street-sized chevron signs.
import { G, M, S, Xf } from '../../../lookdev/stretch/dress/geo';
import type { Site } from '../../../lookdev/stretch/dress/site';
import { moduleAt } from '../../../lookdev/stretches/hokien/props';
import { TURN_END, type Mode } from './flag';
import { buildsOf, type Pick } from './live';

const RAIL = 0x2c4a3a, STEEL = 0x8c9094;

/** Holds the earlier dressing of the turn apart and draws its replacements. */
export class Turn {
  /** Receives the earlier dressing, so it draws on the same random stream. */
  readonly old = new G();
  readonly sets = new Map<Pick, { g: G; shade: G }>();
  private shade = new G();

  constructor(mode: Mode, private site: Site) {
    this.old.q = site.hi ? 1 : 0.55;
    for (const how of buildsOf(mode)) { const g = how ? new G() : this.old; g.q = this.old.q; this.sets.set(how, { g, shade: how ? new G() : this.shade }); }
  }
  owns(s: number) { return s < TURN_END; }
  /** Run `fn` with contact shadows going to the earlier dressing. */
  aside(s: number, fn: () => void) {
    if (!this.owns(s)) { fn(); return; }
    const was = this.site.shade; this.site.shade = this.shade;
    try { fn(); } finally { this.site.shade = was; }
  }
  each(fn: (g: G) => void) {
    for (const [how, set] of this.sets) if (how) fn(set.g);
  }
}

/** Dark green pedestrian railing, as surveyed along this footway. */
export function railing(g: G, w: number, hi: boolean) {
  const h = w / 2, top = 1.05, lo = 0.15;
  g.m(M.paint, RAIL, 0, 0.5);
  g.bx(-h, top - 0.045, -0.025, h, top, 0.025, 3);
  g.bx(-h, lo, -0.018, h, lo + 0.035, 0.018, 3);
  g.bx(-h, -0.1, -0.035, -h + 0.07, top + 0.04, 0.035, 8);
  const st = hi ? 0.16 : 0.24;
  for (let x = -h + st; x < h - 0.05; x += st) g.quad2([x - 0.014, lo, 0], [x + 0.014, lo, 0], [x + 0.014, top, 0], [x - 0.014, top, 0]);
}

/** A modest chevron sign held clear of the heads of the crowd, turned toward drivers 30 m back. */
export function chevronSign(site: Site, g: G, s: number, e: number, h: number, y = 2.25) {
  const p = site.route.out(s, 1, e, h), c = site.route.p(s - 30, 0), W = 1.25, H = 0.78;
  g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  g.metal(STEEL, 0.5);
  for (const x of [-0.8, 0.8]) g.cyl(x, -0.1, -0.06, 0.04, y + H, 6);
  g.flat(0x6e7072, 0.6).bx(-W, y, -0.03, W, y + H, 0, 16);
  g.img(site.img('chevR', 0), 0.2, S.atlas, 0xe0e0e0).panel(-W, y, W, y + H, 0.002);
}

/** Edge module between two stations. */
export function turnEdge(site: Site, T: Turn, s: number, L: number, side: number, lift: number) {
  const [f, w] = moduleAt(site, s, s + L, side, 0.3, lift);
  T.each((g) => { g.f = f; railing(g, w, site.hi); });
}

export function turnSign(site: Site, T: Turn, s: number, lift: number) {
  T.each((g) => chevronSign(site, g, s, 1.3, lift));
}

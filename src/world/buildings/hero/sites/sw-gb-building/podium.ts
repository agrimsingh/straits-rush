// Podium of GB Building: stepped, cantilevered office floors over an open ground storey.
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';
import { M } from './look';
import { across, block, clad, coping, glaze, louvre, soffit, turned } from './parts';
import { C1, C2, C3, CD, DEP, END, F, fr, FRONT, L0, L1, LOW0, LOW1, LOWD, OUTD, REAR, SOF, STEPS, TOP, W0, W1 } from './plan';
import type { Side } from './plan';

/** Glazed band between two clad bands. */
function storey(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, y: [number, number, number, number], seed: number, rich: boolean, o: { lit?: number; pale?: boolean; top?: number } = {}) {
  const [a, b, c, e] = y, n = Math.max(1, Math.round((s1 - s0) / 1.435));
  clad(k, f, s0, a, s1, b, d, { rich, nx: n, ny: 1 });
  clad(k, f, s0, c, s1, e, d, { rich, nx: n, ny: o.top ?? 2, worn: true });
  glaze(k, f, s0, b, s1, c, d, o.pale
    ? { n, seed, lit: 0, tint: '#7c8696', gain: 1.0, reflect: 0.5, blind: 1, cheap: !rich }
    : { n, seed, lit: o.lit ?? 0.18, cheap: !rich });
}
const UP: [number, number, number, number] = [SOF, W0, W1, TOP], DN: [number, number, number, number] = [L0, L1, SOF, SOF];

function side(k: Kit, S: Side) {
  const f = S.f, rich = S.front, sd = rich ? 10 : 60, back = -DEP / 2;
  // The return of each step faces the McCallum end.
  const ret = (s: number, d0: number, d1: number) => across(f, S.x(s), d0, d1 - d0, -S.dir);
  const ret2 = (s: number, d0: number, d1: number) => across(f, S.x(s), d0, d1 - d0, S.dir);
  STEPS.forEach(([p, q, set], i) => {
    const [a, b] = S.span(p, q), d = OUTD - set;
    storey(k, f, a, b, d, UP, sd + i, rich, { pale: i === 1 && rich, lit: i === 4 ? 0.12 : 0 });
    coping(k, f, a, b, TOP, d);
    if (i) {
      const prev = OUTD - STEPS[i - 1][2], g = ret(p, prev, d);
      storey(k, g, 0, g.len, 0, UP, sd + 10 + i, rich, { lit: 0 });
      coping(k, g, 0, g.len, TOP, 0);
    }
    soffit(k, f, a, back, b, d, SOF);
    // Roof deck, stopping at the cores.
    k.use(M.deck); k.floor(f, a, -CD, b, d, TOP);
    const [m0, m1] = S.span(Math.max(p, C1), Math.min(q, C2));
    if (m1 > m0) k.floor(f, m0, back, m1, -CD, TOP - 1.2);
  });
  // Inner parapet faces above the sunken deck under the tower.
  const [m0, m1] = S.span(6.8, C2);
  k.use(M.plant); k.rect(turned(f, m1, -CD, Math.PI), 0, TOP - 1.2, m1 - m0, TOP);
  const [e0, e1] = S.span(C3, END);
  k.use(M.deck); k.floor(f, e0, back, e1, -CD, TOP);
  // The first step is a parapet in front of the sunken deck.
  const [z0, z1] = S.span(C1, 6.8);
  k.use(M.clad); k.box(f, z0, TOP - 1.2, -CD - 0.3, z1, TOP, -CD, 30 & ~1);

  // Lower floor, set a little behind the upper one.
  const [a, b] = S.span(LOW0, LOW1), d = OUTD - LOWD;
  clad(k, f, a, L0, b, L1, d, { rich, ny: 1 });
  glaze(k, f, a, L1, b, SOF, d, { seed: sd + 20, lit: 0, cheap: !rich });
  for (const g of [ret(LOW0, back, d), ret2(LOW1, back, d)]) {
    clad(k, g, 0, L0, g.len, L1, 0, { rich, ny: 1 });
    glaze(k, g, 0, L1, g.len, SOF, 0, { seed: sd + 21 + Math.round(g.o[0]), lit: 0, cheap: !rich });
  }
  soffit(k, f, a, back, b, d, L0);
}

export function podium(k: Kit) {
  side(k, FRONT); side(k, REAR);
  // Party wall against SBF Center.
  const e = fr(END, OUTD, END, -DEP - OUTD);
  clad(k, e, 0, -0.5, e.len, TOP);
  // Roof plant on the podium.
  if (k.far) return;
  block(k, F, 40, TOP, -13, 47, TOP + 2.8, -7, { top: true });
  louvre(k, fr(40, -7, 47, -7), 1, TOP + 0.6, 6, TOP + 2.3, 0.12, M.slatD, 0.1, 0.2, true);
  if (!k.near) return;
  for (let i = 0; i < 4; i++) {
    const s = 52 + i * 3.2;
    k.use({ mat: 'paint', tint: '#b4b8ba', rough: 0.6, wear: 0.4 }); k.box(F, s, TOP, -12, s + 2.2, TOP + 1.4, -9.5, 31);
    k.use(M.void); k.post(F, s + 1.1, -10.75, 0.7, TOP + 1.4, TOP + 1.5, 12);
  }
  k.use(M.steel); k.box(F, 47, TOP, -11, 52, TOP + 0.7, -10.2, 29);
}

// Refits the baked bridge over McCallum Street to kartaview-1877766185-r71 and kartaview-1877766233:
// the same outline, re-clad in the photographed courses (a narrow band under the coping over two deeper
// ones), with a post on every second cassette joint and ribs under the roof.
import type { Model } from '../cecil-bake/pack';
import { Rng, clamp, type Mesh, type UV, type V } from './mesh';

// Outline of the baked span (cecil-bake/build.py, mccallum).
const L = 21.5, HW = 2.0;
const arch = (x: number) => 0.8 * (1 - (2 * clamp(x / (L - 1.5)) - 1) ** 2);
const deck = (x: number) => 6.9 + arch(x);
const top = (x: number) => deck(x) + 1.15;
const eave = (x: number) => deck(x) + 2.75;
const soff = (x: number) => { const y = deck(x) - 0.85; return x < 3 ? 5.62 : x < 4 ? 5.62 + (y - 5.62) * (x - 3) : y; };

/** Warm light from the two rows of downlights. */
const downlight = (p: V) => {
  const x = -2.6 - p[0], z = 26.6 - p[2], i = clamp(Math.round((x - 1.9) / 2.5), 0, 7);
  const d = Math.hypot(x - (1.9 + i * 2.5), Math.abs(z) - 1.3, (eave(x) - 0.3 - p[1]) * 0.8);
  return 0.04 + 0.24 * Math.max(0, 1 - d / 3.4) ** 1.5;
};

function strip(m: Mesh, xs: number[], f: (x: number) => [[number, number], [number, number]], out: V) {
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i]!, b = xs[i + 1]!, [p, q] = f(a), [r, s] = f(b);
    m.poly([[a, p[0], p[1]], [b, r[0], r[1]], [b, s[0], s[1]], [a, q[0], q[1]]], out);
  }
}

export function refitBridge(m: Mesh, src: Model, limit: readonly number[]) {
  const R = new Rng(58), far = m.far;
  const onSpan = (p: V) => p[0] < -2.59 && Math.abs(p[2] - 26.6) < 2.4;
  const drop = new Set(['clad', 'post', 'dark', 'steel', 'sign', 'rib', 'soffit', 'ceiling', 'lamp']);
  const clad = m.mats.id('clad'), fit = m.mats.id('cfclad');
  m.copy(src, (mat, p) => !(onSpan(p) && drop.has(mat)), (i) => {
    // The Robinson span keeps its courses and takes the same finish.
    if (m.mat[i] === clad) { m.mat[i] = fit; const y = m.pos[i * 3 + 1]!; m.ext[i] = y > 9.5 ? (y - 9.6) / 0.7 : clamp((y - 6.0) / 2.2); }
  });

  m.at(-2.6, 0, 26.6, -1, 0);
  const n = 17, pitch = L / n;
  const xs: number[] = [];
  for (let i = 0; i <= n; i++) xs.push(i * pitch);
  const cuts = [...new Set([...xs.filter((x) => Math.abs(x - 3) > 0.3 && Math.abs(x - 4) > 0.3), 3, 4])].sort((a, b) => a - b);

  // Courses hang from the coping; the lowest takes up the haunch.
  const course = (x: number, c: number) => (c === 0 ? soff(x) : c === 1 ? top(x) - 1.14 : c === 2 ? top(x) - 0.32 : top(x));
  for (const sg of [-1, 1]) {
    const z = sg * HW, out: V = [0, 0, sg];
    m.occ(0.95).lit(0).use('cfclad');
    m.extAt = (p) => clamp((p[1] - soff(p[0])) / (top(p[0]) - soff(p[0])));
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i]!, b = cuts[i + 1]!, u0 = a / pitch + (sg > 0 ? 40 : 0), u1 = b / pitch + (sg > 0 ? 40 : 0);
      for (let c = 0; c < 3; c++) {
        // The haunch's deep lower course is split once more.
        const rows = c === 0 && b <= 3.01 ? 2 : 1;
        for (let k = 0; k < rows; k++) {
          const Y = (x: number, f: number) => course(x, c) + (course(x, c + 1) - course(x, c)) * f;
          const f0 = k / rows, f1 = (k + 1) / rows, v = c + (rows > 1 ? 10 + k : 0);
          const uv: UV[] = [[u0, v], [u1, v], [u1, v + 1], [u0, v + 1]];
          m.poly([[a, Y(a, f0), z], [b, Y(b, f0), z], [b, Y(b, f1), z], [a, Y(a, f1), z]], out, uv);
        }
      }
    }
    m.extAt = null;

    // A post on every second joint, with a base plate.
    const pz = z - sg * 0.12;
    m.occ(0.7).lit(downlight);
    for (let i = 1; i < n; i += 2) {
      const x = i * pitch;
      m.use('cfpost', R.r(0.92, 1.05)).beam([x, top(x), pz], [x, eave(x), pz], 0.08, 0.09);
      if (!far) m.use('dark').box(x - 0.08, top(x), pz - 0.08, x + 0.08, top(x) + 0.05, pz + 0.08);
    }
    // Handrail inside the parapet.
    if (!far) {
      m.use('steel');
      for (let i = 0; i + 2 < cuts.length; i += 2) m.tube([cuts[i]!, deck(cuts[i]!) + 0.95, z - sg * 0.4], [cuts[i + 2]!, deck(cuts[i + 2]!) + 0.95, z - sg * 0.4], 0.025, 0.025, 5);
    }
    // Height limit plate on a short stand-off.
    m.occ(1).lit(0);
    const x = 10.5, y = deck(x) - 0.22;
    m.disc(limit, [x, y, z + sg * 0.04], [sg, 0, 0], 0.36, far ? 12 : 22);
    if (!far) m.use('grey').tube([x, y, z], [x, y, z + sg * 0.035], 0.365, 0.365, 22);
  }

  // Ceiling in bays between transverse ribs.
  m.occ(0.9).lit(downlight);
  const zs = far ? [-HW - 0.25, HW + 0.25] : [-HW - 0.25, -1.3, 0, 1.3, HW + 0.25];
  for (let i = 0; i + 1 < cuts.length; i++) {
    m.use('cfceil', R.r(0.95, 1.04));
    for (let j = 0; j + 1 < zs.length; j++) strip(m, [cuts[i]!, cuts[i + 1]!], (x) => [[eave(x), zs[j]!], [eave(x), zs[j + 1]!]], [0, -1, 0]);
  }
  m.use('cfrib');
  for (let i = 1; i < n; i++) {
    const x = i * pitch;
    if (far && i % 2 === 0) continue;
    m.box(x - 0.035, eave(x) - 0.09, -HW + 0.1, x + 0.035, eave(x), HW - 0.1, 'tfk');
  }
  if (!far) for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!, b = cuts[i + 1]!;
    m.beam([a, eave(a) - 0.04, 0], [b, eave(b) - 0.04, 0], 0.06, 0.07);
  }
  for (let i = 0; i < 8; i++) {
    const x = 1.9 + i * 2.5;
    for (const z of [-1.3, 1.3]) {
      const y = eave(x);
      m.use('lamp').lathe(x, y - 0.12, z, [[0, 0], [0.15, 0.02], [0.15, 0.12]], 8);
    }
  }

  // Soffit: grey bays between dark cross girders.
  m.occ(0.6).lit(0);
  if (far) { m.use('cfsoffit'); strip(m, cuts, (x) => [[soff(x), -HW], [soff(x), HW]], [0, -1, 0]); }
  else {
    for (let i = 0; i + 1 < cuts.length; i++) {
      m.use('cfsoffit', R.r(0.95, 1.05));
      strip(m, [cuts[i]!, cuts[i + 1]!], (x) => [[soff(x) + 0.22, -HW + 0.35], [soff(x) + 0.22, HW - 0.35]], [0, -1, 0]);
    }
    m.use('cfgirder');
    const g0 = m.mat.length;
    for (const sg of [-1, 1]) {
      strip(m, cuts, (x) => [[soff(x), sg * HW], [soff(x), sg * (HW - 0.35)]], [0, -1, 0]);
      strip(m, cuts, (x) => [[soff(x), sg * (HW - 0.35)], [soff(x) + 0.22, sg * (HW - 0.35)]], [0, 0, -sg]);
    }
    for (let i = 4; i < n; i++) {
      const x = i * pitch;
      m.box(x - 0.09, soff(x) + 0.03, -HW + 0.35, x + 0.09, soff(x) + 0.3, HW - 0.35, 'tfk');
    }
    // Girders sit in the deck's shade, so they take light as the soffit does.
    for (let i = g0; i < m.mat.length; i++) { m.nrm[i * 3] *= 0.3; m.nrm[i * 3 + 1] = -0.95; m.nrm[i * 3 + 2] *= 0.3; }
  }
  // End walls where the span meets each building.
  m.use('dark').occ(0.3).lit(0.1);
  for (const [x, d] of [[0.4, 1], [L - 1.6, -1]] as const) m.poly([[x, deck(x), -HW], [x, deck(x), HW], [x, eave(x), HW], [x, eave(x), -HW]], [d, 0, 0]);
  m.home();
}

// Hand-modelled Suntec City towers: three stepped tiers, punched windows in granite on the square faces,
// ribbon glazing between aluminium spandrels on the cut diagonals, and a glazed notch under each setback.
import { Face, K, Mesh, type Shell } from './mesh';
import { outline, type Cut, type P2, type Plan } from './plan';
import { BASE, BAYS, FLOORS, OPEN, RIB, RING, SHORT, STOREY, TIERS } from './spec';

const yOf = (floor: number) => BASE + floor * STOREY;
const CUT = BAYS - SHORT;
const SILL = OPEN[2] * STOREY, HEAD = OPEN[3] * STOREY;

/** Side of the plan a square face lies on, in the order of `outline`. */
const sideOf = (n: P2) => (n[1] > 0.9 ? 0 : n[0] > 0.9 ? 1 : n[1] < -0.9 ? 2 : 3);
/** Packs the first cell of a side with the end of it that every tier keeps. */
const pack = (cell: number, right: boolean) => cell + (right ? 512 : 0);

function tower(m: Mesh, p: Plan, k: number, lod: number) {
  const bx = (2 * p.hw) / BAYS, bz = (2 * p.hd) / BAYS;
  const snap = (c: Cut): Cut => ({ ...c, cx: CUT * bx, cz: CUT * bz });
  const low = snap(p.low!), high = snap(p.high!);
  const rings = [outline(p, []), outline(p, [low]), outline(p, [low, high])];
  const head = yOf(FLOORS), top = Math.max(p.h, head + 3);
  const ys = [BASE, yOf(TIERS[0]), yOf(TIERS[0] + TIERS[1]), head];
  const col = (k % 4) * RING;
  const outer = p.n === 1 || p.n === 4;
  // The two pairs are mirrored: on towers 1 and 2 the upper curtain panel sits at the left end of its face.
  const panelLeft = p.n <= 2;

  /** Position around the perimeter, in bays. */
  const around = (q: P2, side: number) => {
    const fx = (q[0] + p.hw) / (2 * p.hw), fz = (q[1] + p.hd) / (2 * p.hd);
    return (side + [fx, 1 - fz, 1 - fx, fz][side]) * BAYS;
  };
  const corner = (q: P2, c: Cut) => Math.hypot(q[0] - c.sx * p.hw, q[1] - c.sz * p.hd) < 0.5;
  m.at(p.x, p.y, p.z, p.rot);

  rings.forEach((ring, ti) => {
    const a = ys[ti], c = ys[ti + 1], last = ti === 2, n = ring.length;
    const next = ti === 0 ? low : ti === 1 ? high : null;
    for (let i = 0; i < n; i++) {
      const f = new Face(m, ring[i], ring[(i + 1) % n]), L = f.len;
      if (Math.abs(f.n[0]) > 0.3 && Math.abs(f.n[1]) > 0.3) {
        const isLow = f.n[0] * low.sx > 0 && f.n[1] * low.sz > 0;
        diagonal(m, f, a, c, last ? top : c, col + 64 + (isLow ? 0 : 32), lod, last && outer);
        continue;
      }
      const side = sideOf(f.n), bay = side % 2 ? bz : bx, len = BAYS * bay, cell = col + side * BAYS;
      const u0 = (around(f.a, side) - side * BAYS) * bay, flag = last ? 1 : 0;
      const i0 = Math.round(u0 / bay), nb0 = Math.round(L / bay);
      // The start of this side, on the ground plan.
      const a0 = rings[0][side];
      const key = pack(cell, corner(a0, low) || corner(a0, high));
      m.spans.push({ cell: cell + i0, n: nb0, f0: Math.round((a - BASE) / STOREY), f1: Math.round((c - BASE) / STOREY) });
      // Flag 2 marks the stretch under an open ledge.
      const grid = (t0: number, t1: number, y0: number, y1: number, fl = flag) => {
        if (t1 - t0 < 0.01 || y1 - y0 < 0.01) return;
        f.u0 = u0;
        if (lod > 0) { m.set(K.grid, len, key, bay, a, c, 1, fl); f.rect(t0, t1, y0, y1); f.u0 = 0; return; }
        // Close up, piers and spandrels stand proud of the glazing.
        const D = 0.32, pier = bay * OPEN[0], nb = Math.round((t1 - t0) / bay);
        m.set(K.grid, len, key, bay, a, c, 0.9, fl + 4); f.rect(t0, t1, y0, y1, -D);
        m.set(K.stone, len, cell, bay, a, c, 1, 0);
        for (let j = 0; j <= nb; j++) f.box(Math.max(t0, t0 + j * bay - pier), Math.min(t1, t0 + j * bay + pier), y0, y1, -D, 0, 12);
        f.box(t0, t1, y0, y0 + SILL, -D, 0.04, 9);
        for (let y = y0; y < y1 - 1; y += STOREY) f.box(t0, t1, y + HEAD, Math.min(y1, y + STOREY + SILL), -D, 0.04, y + STOREY < y1 - 1 ? 11 : 10);
        f.u0 = 0;
      };
      const end = next ? (corner(f.a, next) ? 0 : corner(f.b, next) ? 1 : -1) : -1;
      // Span measured inward from the cut corner.
      const span = (x0: number, x1: number): [number, number] => (end ? [L - x1, L - x0] : [x0, x1]);
      if (end < 0) grid(0, L, a, c);
      else {
        const panel = (end === 0) === (ti === 1 ? panelLeft : !panelLeft);
        const nh = c - 2 * STOREY;
        grid(0, L, a, nh);
        if (panel) {
          // Curtain glazing three bays wide at the corner, reaching a little below its two floors.
          const w = 3 * bay, [t0, t1] = span(0, w), lo = nh - 1.2, D = lod < 2 ? 0.3 : 0.15;
          grid(...span(w, CUT * bay), nh, c, 2); grid(...span(CUT * bay, L), nh, c);
          f.u0 = -t0; m.set(K.curtain, w, cell, w / 8, lo, c, 1, 0); f.rect(t0, t1, lo, c, D); f.u0 = 0;
          if (lod < 2) {
            m.set(K.alu, len, 0, 1, lo, c, 0.8);
            f.side(t0, -1, lo, c, 0, D); f.side(t1, 1, lo, c, 0, D); f.under(t0, t1, lo, 0, D);
          }
        } else {
          // Framed opening beside the shaft above.
          const [q0, q1] = span((CUT - 3) * bay, CUT * bay), [o0, o1] = span((CUT - 3) * bay, (CUT - 0.3) * bay);
          grid(...span(0, (CUT - 3) * bay), nh, c, 2); grid(...span(CUT * bay, L), nh, c);
          const D = lod < 2 ? 1.6 : 0, i0 = o0 + 0.9, i1 = o1 - 0.9, j0 = nh + 0.3, j1 = c - 1.0;
          m.set(K.stone, len, 0, 1, nh, c, 1, 0);
          f.rect(q0, i0, nh, c); f.rect(i1, q1, nh, c); f.rect(i0, i1, j1, c); f.rect(i0, i1, nh, j0);
          if (D) {
            m.set(K.stone, len, 0, 1, nh, c, 0.4);
            f.side(i0, 1, j0, j1, -D, 0); f.side(i1, -1, j0, j1, -D, 0); f.under(i0, i1, j1, -D, 0); f.top(i0, i1, j0, -D, 0);
          }
          f.u0 = -i0; m.set(K.curtain, i1 - i0, cell, (i1 - i0) / 4, j0, j1, 0.6, 1); f.rect(i0, i1, j0, j1, -D); f.u0 = 0;
        }
      }
      if (last) {
        // Grooved parapet over the top floor.
        m.set(K.parapet, L, 0, bay, c, top, 1, 1); f.rect(0, L, c, top);
        if (lod < 2) {
          m.set(K.stone, L, 0, 1, top - 0.6, top + 0.3, 1, 1); f.box(0, L, top - 0.5, top + 0.3, -0.7, 0.1, 11);
          m.set(K.stone, L, 0, 1, top - 2.5, top, 0.7); new Face(m, f.b, f.a).rect(0, L, top - 2.5, top, -0.7);
        }
      } else if (end >= 0) {
        // Terrace parapet along the stretch the next tier leaves open.
        const [t0, t1] = span(0, CUT * bay);
        m.set(K.stone, L, 0, 1, c, c + 1.1, 1, 1);
        if (lod < 2) {
          f.box(t0, t1, c - 0.3, c + 1.3, -0.5, 0.3, 15);
          m.set(K.stone, L, 0, 1, c, c + 1.3, 0.75); new Face(m, f.b, f.a).rect(L - t1, L - t0, c, c + 1.3, -0.5);
        } else f.rect(t0, t1, c - 0.3, c + 1.5);
      }
    }
    m.set(K.roof, 0, 0, 1);
    m.cap(ring, last ? (lod < 2 ? top - 2.5 : top) : c);
  });

  // Plant and window-cleaning cranes along the long axis of the roof.
  const ang = Math.atan2(high.sz * p.hd, high.sx * p.hw) + Math.PI / 2, roof = lod < 2 ? top - 2.5 : top;
  const along = (s: number, o = 0): P2 => [Math.cos(ang) * s - Math.sin(ang) * o, Math.sin(ang) * s + Math.cos(ang) * o];
  m.set(K.louvre, 0, 0, 1, roof, top + 1.6, 1);
  const plant = m.block(0, roof, 0, 18, top + 1.6 - roof, 9, ang, false);
  m.set(K.roof, 0, 0, 1); m.cap(plant, top + 1.6);
  if (lod < 2) {
    const [hx, hz] = along(6);
    m.set(K.alu, 0, 0, 1, top, top + 3.4, 0.9); m.block(hx, top + 1.6, hz, 5, 1.8, 5, ang);
    for (const s of [-12, 12]) {
      const [x, z] = along(s, 1.5);
      m.set(K.alu, 0, 0, 1, roof, top + 2.4, 0.85); m.block(x, roof, z, 2.6, top + 2.2 - roof, 2.2, ang);
      if (lod === 0) m.block(x, top + 2.2, z, 0.6, 0.6, 7, ang);
    }
  }
  const bs = lod === 2 ? 1.8 : 1.5;
  // Aviation lights on the two square corners of the roof.
  for (const q of rings[2]) if (Math.abs(Math.abs(q[0]) - p.hw) < 0.1 && Math.abs(Math.abs(q[1]) - p.hd) < 0.1) { m.set(K.beacon, 1, 0, 1, top, top + 1.5); m.block(q[0] * 0.96, top + 0.3, q[1] * 0.96, bs, bs, bs); }

  // Transfer band over a recessed lobby.
  const band = BASE - 2 * STOREY, D = 8;
  for (let i = 0; i < 4; i++) {
    const f = new Face(m, rings[0][i], rings[0][(i + 1) % 4]), L = f.len, cell = col + i * BAYS;
    const front = f.n[0] * p.face[0] + f.n[1] * p.face[1] > 0.3;
    if (front) m.set(K.parapet, L, 0, L / BAYS, band, BASE, 1, 0); else m.set(K.slots, L, cell, L / BAYS, band, BASE, 1, 0);
    f.rect(0, L, band, BASE);
    if (lod < 2) { m.set(K.stone, L, 0, 1, BASE - 0.6, BASE, 1, 1); f.box(0, L, BASE - 0.6, BASE, 0, 0.35, 11); }
    if (front && lod < 2) {
      // A solid pier holds the corner nearest the fountain.
      const right = f.dir[0] * p.face[0] + f.dir[1] * p.face[1] > 0, w = 7;
      const t0 = right ? 0 : w, t1 = right ? L - w : L;
      m.set(K.parapet, L, 0, L / BAYS, -3, band, 0.95); f.rect(right ? t1 : 0, right ? L : t0, -3, band);
      m.set(K.stone, L, 0, 1, -3, band, 0.7); f.side(right ? t1 : t0, right ? -1 : 1, -3, band, -D, 0);
      m.set(K.lobby, L, cell, 6, 0, band, 0.7); f.rect(right ? D : t0, right ? t1 : L - D, -3, band, -D);
      if (lod === 0) { m.set(K.stone, L, 0, 1, -3, band, 0.85); for (let t = t0 + 10; t < t1 - 5; t += 11) f.box(t - 0.9, t + 0.9, -3, band, -3.5, -1.7, 12); }
    } else if (front) { m.set(K.lobby, L, cell, 6, 0, band, 0.7); f.rect(0, L, -3, band); }
    else { m.set(K.parapet, L, 0, L / BAYS, -3, band, 0.9); f.rect(0, L, -3, band); }
  }
  if (lod < 2) { m.set(K.stone, 0, 0, 1, 0, band, 0.5); m.cap(rings[0], band, false); }
}

function diagonal(m: Mesh, f: Face, a: number, c: number, top: number, cell: number, lod: number, slotted: boolean) {
  const L = f.len, last = top > c;
  const edge = 1.3, slot = lod < 2 ? 2 : 0, t0 = edge, t1 = L - edge - slot;
  const n = CUT * 2, pitch = (t1 - t0) / n, D = lod < 2 ? 0.45 : 0;
  m.spans.push({ cell, n, f0: Math.round((a - BASE) / STOREY), f1: Math.round((c - BASE) / STOREY) });
  f.u0 = -t0;
  m.set(K.ribbon, t1 - t0, cell, pitch, a, c, 1, 0); f.rect(t0, t1, a, c, -D);
  if (last) {
    // The outer towers carry a row of tall slots over their diagonals.
    if (slotted) m.set(K.slots, t1 - t0, cell, (t1 - t0) / 10, c, top, 1, 1); else m.set(K.alu, t1 - t0, 0, 1, c, top, 1, 0);
    f.rect(t0, t1, c, top, -D);
  }
  f.u0 = 0;
  m.set(K.alu, L, 0, 1, a, top, 1, 0);
  if (lod === 2) { f.rect(0, t0, a, top); f.rect(t1, L, a, top); return; }
  f.box(0, t0, a, top, -D, 0, 12); f.box(L - edge, L, a, top, -2.2, 0, 12);
  f.side(t1, 1, a, top, -2.2, -D);
  f.u0 = -t1; m.set(K.ribbon, slot, cell + n - 1, slot, a, top, 0.55, 1); f.rect(t1, L - edge, a, top, -2.2); f.u0 = 0;
  m.set(K.alu, L, 0, 1, a, c, 1, 1);
  for (let y = a; y < c - 1; y += STOREY) {
    const y0 = y + RIB[1] * STOREY;
    if (lod === 0) f.box(t0, t1, y0, Math.min(c, y + STOREY + RIB[0] * STOREY), -D, -D + 0.3, 11);
    else f.box(t0, t1, y0, y0 + 0.6, -D, -D + 0.35, 10);
  }
  m.set(K.alu, L, 0, 1, top - 0.5, top + 0.5, 1, 1); f.box(0, L, top - 0.45, top + (last ? 0.3 : 1.1), -2.2, 0, 11);
  if (last) { m.set(K.alu, L, 0, 1, top - 2.5, top, 0.7); new Face(m, f.b, f.a).rect(0, L, top - 2.5, top, -2.2); }
}

/** Tower 5, the eighteen-storey block beside the convention centre. */
function block(m: Mesh, p: Plan, lod: number) {
  m.at(p.x, p.y, p.z, p.rot);
  const ring = outline(p, []), F = 3.8, b0 = 11, b1 = b0 + 12 * F, c0 = b1 + 5.5, top = p.h;
  const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
  for (let i = 0; i < 4; i++) {
    const f = new Face(m, ring[i], ring[(i + 1) % 4]), L = f.len, cell = 256 + i * 40;
    m.spans.push({ cell, n: Math.min(40, Math.round(L / 3)), f0: 44, f1: 56 });
    // Faces toward the convention centre and the road carry ribbon glazing; the others staggered slots.
    const kind = f.n[0] * cs + f.n[1] * sn < 0 ? K.strip : K.stagger;
    const r = lod < 2 ? 3 : 0, d = lod < 2 ? 4 : 0;
    m.set(K.lobby, L, cell, 8, 0, 7, 0.6); f.rect(0, L, -3, 7, -r);
    if (r) { m.set(K.alu, L, 0, 1, 0, 7, 0.6); f.under(0, L, 7, -r, 0); f.side(0, 1, -3, 7, -r, 0); f.side(L, -1, -3, 7, -r, 0); }
    m.set(K.alu, L, 0, 1, 7, b0); f.rect(0, L, 7, b0);
    m.set(kind, L, cell, L / Math.round(L / 3), b0, b1, 1, F); f.rect(0, L, b0, b1);
    m.set(K.lobby, L, cell, 6, b1, c0, 0.6); f.rect(0, L, b1, c0, -d);
    if (d) {
      m.set(K.alu, L, 0, 1, b1, c0, 0.7); f.under(0, L, c0, -d, 0); f.top(0, L, b1, -d, 0); f.side(0, 1, b1, c0, -d, 0); f.side(L, -1, b1, c0, -d, 0);
      m.set(K.alu, L, 0, 1, b1, c0);
      for (let j = 0; j <= 5; j++) { const t = Math.min(L - 1.2, Math.max(0, (j / 5) * L - 0.6)); f.box(t, t + 1.2, b1, c0, -2, -0.8, 12); }
    }
    m.set(K.crown, L, 0, L / 5, c0, top); f.rect(0, L, c0, top);
    if (lod === 0 && kind === K.strip) {
      m.set(K.alu, L, 0, 1, b0, b1);
      for (let j = 1; j < 5; j++) f.box((j * L) / 5 - 0.15, (j * L) / 5 + 0.15, b0, b1, 0, 0.4, 12);
      for (let y = b0; y < b1 - 1; y += F) f.box(0, L, y + 0.74 * F, y + 0.74 * F + 0.3, 0, 0.3, 11);
    }
  }
  m.set(K.roof, 0, 0, 1); m.cap(ring, top);
  if (lod < 2) { m.set(K.louvre, 0, 0, 1, top, top + 3); const r = m.block(0, top, 0, 24, 3, 16, 0, false); m.set(K.roof, 0, 0, 1); m.cap(r, top + 3); }
}

export function buildTowers(plans: Plan[], lod: number): Shell {
  const m = new Mesh();
  let k = 0;
  for (const p of plans) if (p.low && p.high) tower(m, p, k++, lod); else block(m, p, lod);
  return m.done();
}

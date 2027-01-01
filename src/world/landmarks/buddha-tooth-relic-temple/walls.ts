// Tang timber bays: columns, infill panels, bracket sets, balconies and railings.
import { ringCCW, type Vec2 } from '../_kit/kit';
import { packDoor, packWin, type G } from './g';
import { M, SLAT } from './mats';
import { edges, inset, offsetPath, pathEdges } from './roof';

export type Infill = 'w' | 'd' | 'p' | 'g' | 'r' | 's' | 'n' | 'v' | 'c' | 'x';
// w slat window, d lattice door, p plain, g glazed doors, c curtained glazing,
// r red lattice door in a red wall, s solid red panel, n solid red panel with notice boards, v vent, x skip

export interface Style {
  /** height of the wall from floor to the column head */
  h: number;
  /** height of the bracket zone above h */
  br: number;
  /** bracket projection */
  out?: number;
  col?: number;
  sill?: number;
  /** lower edge of the transom band; 0 for none */
  head?: number;
  light?: number;
  fill?: string;
  /** 2: chamfers and modelled slats (faces the route sees); 1: standard; 0: lean */
  detail?: number;
  /** Ground storey: no uplights, the canopy downlights do the work. */
  ground?: boolean;
  /** Face the route sees: stronger, tighter highlights. */
  hot?: boolean;
  /** Multipliers on bracket, eave and baked uplight strength. */
  brK?: number;
  eaveK?: number;
  upK?: number;
}

let seed = 0;
export const reseedWalls = () => { seed = 0; };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const farCode = (f: string) => (f === 'w' ? 0 : f === 'd' || f === 'r' ? 1 : f === 'g' || f === 'c' ? 3 : f === 's' || f === 'n' ? 4 : 2);

/** Shift along u that tells the shader an opening is on a face the route sees. */
const HOT = 100;
export function windowQuad(g: G, kind: 'w' | 'd', x: number, y0: number, y1: number, hw: number, z: number, id = seed++, o = 0) {
  const hh = (y1 - y0) / 2;
  g.ph = packWin(hw, hh, Math.floor(hash(id + 0.37) * 500));
  g.front(kind === 'w' ? M.slat : M.door, x - hw, x + hw, y0, y1, z, [o - hw, -hh, o + hw, hh]);
  g.ph = 0;
}
export function glazed(g: G, x: number, y0: number, y1: number, hw: number, z: number, clear = false, id = seed++, sheer = false) {
  const h = y1 - y0;
  g.ph = packDoor(hw, h, Math.floor(hash(id + 9.1) * 200));
  g.front(sheer ? M.sheer : clear ? M.glazing : M.glassDoor, x - hw, x + hw, y0, y1, z, [-hw, 0, hw, h]);
  g.ph = 0;
}
function panel(g: G, x: number, y0: number, y1: number, hw: number, z: number) {
  g.ph = packDoor(hw, y1 - y0, 0);
  g.front(M.panel, x - hw, x + hw, y0, y1, z, [-hw, 0, hw, y1 - y0]);
  g.ph = 0;
}

/** Modelled mullions, transom and kick rail in front of glazing at z. */
function mullions(g: G, a: number, b: number, y0: number, y1: number, z: number, fine: boolean) {
  const n = Math.max(2, Math.round((b - a) / 1.0)), m = (p: number, q: number, r: number, s: number) => (fine ? g.bar(M.trim, p, q, r, s, z, z + 0.07) : g.strip(M.trim, p, q, r, s, z, z + 0.06));
  for (let i = 1; i < n; i++) { const x = a + ((b - a) * i) / n; m(x - 0.04, x + 0.04, y0, y1); }
  const t = y0 + (y1 - y0) * 0.78;
  m(a, b, t - 0.04, t + 0.04);
  m(a, b, y0, y0 + 0.14);
  m(a, b, y1 - 0.07, y1);
  if (fine) for (const s of [-1, 1]) { const x = a + ((b - a) * Math.floor(n / 2)) / n + s * 0.1; g.cbox(M.gold, x, 0.03, y0 + 0.9, y0 + 1.3, z + 0.04, z + 0.1, 'k'); }
}

/** Notice boards pinned to a solid panel. */
function notices(g: G, cx: number, hw: number, z: number, id: number) {
  const n = hash(id + 2.2) > 0.5 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x = cx + (i ? 0.5 : -0.45) * Math.min(1, hw), w = 0.3 + 0.06 * hash(id + i), y = 1.05 + 0.1 * hash(id + i * 3.1);
    g.box(M.bracketDark, x - w - 0.03, x + w + 0.03, y - 0.03, y + 1.03, z, z + 0.03, 'kf');
    g.ph = Math.floor(hash(id + i * 5.7) * 3);
    g.front(M.notice, x - w, x + w, y, y + 1.0, z + 0.03, [0, 0, 1, 1]);
    g.ph = 0;
  }
}

/** Frame members around an opening on a wall. */
function casing(g: G, x0: number, x1: number, y0: number, y1: number, z: number, fine: boolean, w = 0.12, d = 0.07) {
  const m = (a: number, b: number, c: number, e: number, dd = d) => (fine ? g.bar(M.trim, a, b, c, e, z, z + dd) : g.strip(M.trim, a, b, c, e, z, z + dd));
  m(x0 - w, x0, y0, y1); m(x1, x1 + w, y0, y1);
  m(x0 - w, x1 + w, y1, y1 + w);
  if (y0 > 0.05) m(x0 - w - 0.03, x1 + w + 0.03, y0 - w, y0, d + 0.05);
}

/** Infill of one bay between x0 and x1 on plane z. Frame y=0 is the floor. */
export function bay(g: G, x0: number, x1: number, f: Infill, st: Style, L: number, z = 0, id = seed++) {
  const H = st.h, cx = (x0 + x1) / 2, W = x1 - x0;
  const old = g.liF, oldA = g.aoF;
  const br = st.br, o = st.hot && !st.ground ? HOT : 0;
  if (f === 'x') return;
  const head = st.head ?? H * 0.72, sill = st.sill ?? (f === 'd' || f === 'g' || f === 'r' ? 0.1 : H * 0.2);
  if (g.fx && f !== 'v' && !st.ground) {
    const off = Math.min(0.8, 0.25 + H * 0.12);
    g.light('up', L * (st.upK ?? 1), [cx, Math.max(0.15, sill - 0.45), z + off], [cx, H * 0.75, z]);
  }
  if (g.lod > 0) {
    const fo = st.hot ? HOT : 0;
    g.ph = farCode(f) + 10 * (id % 90); g.li = L; g.ao = 0.95;
    g.front(M.bay, x0, x1, 0, H, z + 0.02, [fo + (id % 50), 0, fo + (id % 50) + 1, 1]);
    g.ph = 0; g.li = L * 0.9; g.ao = 0.7;
    if (br > 0) g.front(M.red, x0, x1, H, H + br, z);
    return;
  }
  const det = st.detail ?? 1, fine = det > 1;
  const m = (a: number, b: number, c: number, d: number, dd: number) => (fine ? g.bar(M.trim, a, b, c, d, z, z + dd) : g.strip(M.trim, a, b, c, d, z, z + dd));
  // uplight from the floor and spill from the brackets
  g.liF = (x, y) => {
    const t = Math.max(0, y) / H;
    if (st.ground) return st.hot ? 0.35 + 0.7 * t * t : 0.25 + 0.5 * t * t;
    const side = 1 - 0.75 * Math.min(1, (Math.abs(x - cx) / (W / 2)) ** 2);
    return 0.05 + 1.4 * Math.exp(-t * 4) * side + 0.3 * Math.max(0, t - 0.8) / 0.2;
  };
  g.aoF = (_x, y) => 1 - 0.45 * Math.max(0, (y - H * 0.5) / (H * 0.6));
  g.li = L; g.ao = 1;
  const wallTop = H - Math.min(0.42, H * 0.14);
  const solid = f === 'r' || f === 's' || f === 'n', glass = f === 'g' || f === 'c';
  const wall = solid ? M.redDark : M.cream;
  // lintel
  if (fine) g.bar(M.red, x0, x1, wallTop, H, z, z + 0.14); else g.box(M.red, x0, x1, wallTop, H, z, z + 0.12, 'ktlr');
  if (br > 0) g.front(M.cream, x0, x1, H, H + br + 0.2, z);
  const c = (st.col ?? 0.25) + (solid || glass ? 0.08 : Math.max(0.14, W * 0.07));
  const a = x0 + c, b = x1 - c, hw = (b - a) / 2;
  if (head > 0) {
    m(x0, x1, head, head + 0.2, 0.08);
    if (head + 0.3 < wallTop) m(cx - 0.08, cx + 0.08, head + 0.2, wallTop, 0.06);
  }
  const top = (head > 0 ? head : wallTop) - 0.1;
  const y0 = f === 'd' && H > 3.5 ? Math.min(sill, 0.15) : f === 'w' && st.ground ? 0.95 : sill;
  const open = (p: number, q: number, r: number, s: number, dep: number) => {
    g.holed(wall, x0, x1, 0, wallTop, p, q, r, s, z);
    g.reveal(M.bracketDark, p, q, r, s, z - dep, z);
    casing(g, p, q, r, s, z, fine);
    return z - dep;
  };
  const dep = det ? 0.16 : 0.1;
  switch (f) {
    case 'w': {
      const zb = open(a, b, y0, top, dep);
      if (fine) {
        const mid = (y0 + top) / 2 - (top - y0) * 0.075, hb = hash(id + 6.3);
        const lf = g.liF; g.liF = null;
        // blinds sit behind some sashes; an open sash stays dark
        const U = (x: number) => o + (x - cx) / hw, V = (y: number) => (st.ground ? 1 : (y - y0) / (top - y0));
        const back = (s: typeof M.blind, p: number, q: number) => g.front(s, a, b, p, q, zb, [o - 1, V(p), o + 1, V(q)]);
        if (hb > 0.5 && !st.ground) {
          back(M.blind, mid, top);
          back(hb > 0.85 ? M.slatBack : M.blind, y0, mid);
        } else back(M.slatBack, y0, top);
        const n = Math.max(6, Math.round((hw * 2) / SLAT)), w = (hw / n) * 0.56;
        for (let i = 0; i < n; i++) {
          // diamond-section slat: two faces
          const x = a + ((i + 0.5) * hw * 2) / n;
          g.quad(M.slatBar, [x - w, y0, zb + 0.02], [x, y0, zb + 0.06], [x, top, zb + 0.06], [x - w, top, zb + 0.02], [U(x - w), V(y0), U(x), V(top)]);
          g.quad(M.slatBar, [x, y0, zb + 0.06], [x + w, y0, zb + 0.02], [x + w, top, zb + 0.02], [x, top, zb + 0.06], [U(x), V(y0), U(x + w), V(top)]);
        }
        const sash = (d: G, p: number, q: number, r: number, s: number) => d.front(M.slatBar, p, q, r, s, zb + 0.08, [U(p), V(r), U(q), V(s)]);
        sash(g, a, b, mid - 0.04, mid + 0.04);
        g.more('high', (d) => {
          for (const y of [y0, top - 0.06]) sash(d, a, b, y, y + 0.06);
          for (const x of [a, b - 0.06]) sash(d, x, x + 0.06, y0, top);
        });
        g.liF = lf;
      } else windowQuad(g, 'w', cx, y0, top, hw, zb, id, o);
      m(x0, x1, 0, 0.22, 0.05);
      break;
    }
    case 'd': case 'r': {
      const zb = open(a, b, y0, top, dep);
      windowQuad(g, 'd', cx, y0, top, hw, zb, id, o);
      if (det) {
        g.strip(M.trim, cx - 0.05, cx + 0.05, y0, top, zb, zb + 0.06);
        const mid = (y0 + top) / 2 - (top - y0) * 0.125;
        g.strip(M.trim, a, b, mid - 0.06, mid + 0.06, zb, zb + 0.05);
        if (fine) for (const s of [-1, 1]) g.cbox(M.gold, cx + s * 0.16, 0.08, mid - 0.25, mid - 0.13, zb, zb + 0.05, 'k');
        if (fine) g.more('high', (d) => {
          for (let y = mid + 0.3; y < top - 0.1; y += 0.32) d.box(M.trim, a, b, y, y + 0.03, zb, zb + 0.03, 'ktlr');
          for (const s of [-1, 1]) d.strip(M.trim, cx + s * hw * 0.5 - 0.02, cx + s * hw * 0.5 + 0.02, mid, top, zb, zb + 0.03);
        });
      }
      break;
    }
    case 'g': case 'c': {
      const zb = open(a, b, y0, top, dep + 0.06);
      glazed(g, cx, y0, top, hw, zb, det > 0, id, f === 'c');
      if (det) mullions(g, a, b, y0, top, zb, fine);
      break;
    }
    case 's': case 'n': {
      g.holed(wall, x0, x1, 0, wallTop, a, b, y0, top, z);
      panel(g, cx, y0, top, hw, z);
      casing(g, a, b, y0, top, z, fine, 0.1, 0.09);
      if (f === 'n') notices(g, cx, hw, z, id);
      else if (st.ground && hash(id + 1.1) > 0.55) for (const k of [-1, 0, 1]) g.front(M.fan, cx + k * 0.45 - 0.16, cx + k * 0.45 + 0.16, top - 0.5, top - 0.22, z + 0.01);
      if (fine) g.more('ultra', (d) => {
        d.strip(M.trim, cx - 0.03, cx + 0.03, y0, top, z, z + 0.02);
        const y = y0 + (top - y0) * 0.42; d.strip(M.trim, a, b, y - 0.03, y + 0.03, z, z + 0.02);
      });
      break;
    }
    case 'v': {
      // plain plaster bay with two rails and a small pale louvre low down
      const p = cx - hw * 0.6, q = cx + hw * 0.6, r = y0, s = y0 + 0.42;
      g.holed(wall, x0, x1, 0, wallTop, p, q, r, s, z);
      g.reveal(M.mortar, p, q, r, s, z - 0.05, z);
      g.front(M.vent, p, q, r, s, z - 0.05);
      m(x0, x1, H * 0.55, H * 0.55 + 0.14, 0.05);
      break;
    }
    case 'p':
      g.front(wall, x0, x1, 0, wallTop, z);
      m(x0, x1, sill, sill + 0.2, 0.06);
      m(x0, x1, 0, 0.28, 0.05);
      break;
  }
  g.liF = old; g.aoF = oldA;
}

export function column(g: G, x: number, z: number, y0: number, y1: number, r: number, L: number, full = false) {
  if (g.lod === 2) return;
  const H = y1 - y0;
  g.ao = 0.95; g.li = L;
  if (g.lod === 1) {
    g.cyl(M.red, x, z, y0, y1, r, full ? 6 : 3, r, full ? 0 : -1.8, full ? Math.PI * 2 : 1.8);
    return;
  }
  g.liF = (_x, y) => { const t = (y - y0) / H; return 0.08 + 0.9 * Math.exp(-t * 4) + 0.45 * t ** 3; };
  g.aoF = (_x, y) => 1 - 0.4 * ((y - y0) / H) ** 2;
  g.cyl(M.red, x, z, y0, y1, r, full ? 14 : 7, r * 0.94, full ? 0 : -2.0, full ? Math.PI * 2 : 2.0, full ? 3 : 2);
  g.liF = null; g.aoF = null;
}

/** Tapered arm: wider at the top. */
function wedge(g: G, x: number, w0: number, w1: number, y0: number, y1: number, z0: number, z1: number, sides = true) {
  const a = w0 / 2, b = w1 / 2;
  g.quad(M.bracket, [x - a, y0, z1], [x + a, y0, z1], [x + b, y1, z1], [x - b, y1, z1]);
  g.quad(M.bracket, [x - a, y0, z0], [x + a, y0, z0], [x + a, y0, z1], [x - a, y0, z1]);
  if (sides) {
    g.quad(M.bracket, [x + a, y0, z1], [x + a, y0, z0], [x + b, y1, z0], [x + b, y1, z1]);
    g.quad(M.bracket, [x - a, y0, z0], [x - a, y0, z1], [x - b, y1, z1], [x - b, y1, z0]);
  }
}

/** Bow-shaped bracket arm across x: flat top, ends sweeping up in two steps. */
function arm(g: G, x: number, w: number, y0: number, y1: number, z0: number, z1: number, steps = 2) {
  const b = w / 2, h = y1 - y0, sw = Math.min(h * 1.3, b * 0.6), a = b - sw;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) { const t = (i / steps) * Math.PI / 2; pts.push([a + sw * Math.sin(t), y0 + h * 0.6 * (1 - Math.cos(t))]); }
  g.front(M.bracket, x - a, x + a, y0, y1, z1);
  g.flat(M.bracket, x - a, x + a, z0, z1, y0, false);
  for (const s of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      const [p, q] = s > 0 ? [pts[i], pts[i + 1]] : [pts[i + 1], pts[i]];
      g.quad(M.bracket, [x + s * p[0], p[1], z1], [x + s * q[0], q[1], z1], [x + s * q[0], y1, z1], [x + s * p[0], y1, z1]);
      g.quad(M.bracket, [x + s * p[0], p[1], z0], [x + s * q[0], q[1], z0], [x + s * q[0], q[1], z1], [x + s * p[0], p[1], z1]);
    }
    g.side(M.bracket, x + s * b, y0 + h * 0.6, y1, z0, z1, s);
  }
}
/** Cantilever arm reaching out along z with a curved nose. */
function nose(g: G, x: number, w: number, y0: number, y1: number, z0: number, z1: number) {
  const a = x - w / 2, b = x + w / 2, h = y1 - y0, zc = z1 - h * 0.9, ym = y0 + h * 0.55;
  g.side(M.bracket, a, y0, y1, z0, zc, -1); g.side(M.bracket, b, y0, y1, z0, zc, 1);
  g.flat(M.bracket, a, b, z0, zc, y0, false);
  g.quad(M.bracket, [b, y0, zc], [b, ym, z1], [b, y1, z1], [b, y1, zc]);
  g.quad(M.bracket, [a, ym, z1], [a, y0, zc], [a, y1, zc], [a, y1, z1]);
  g.quad(M.bracket, [a, y0, zc], [b, y0, zc], [b, ym, z1], [a, ym, z1]);
  g.front(M.bracket, a, b, ym, y1, z1);
}

/** Dougong bracket set rising from y0 to y0+h and reaching `out`. */
export function dougong(g: G, x: number, y0: number, z: number, h: number, out: number, L: number, rich = false, k = 1, deep = false) {
  g.ao = 0.7; g.li = L;
  if (g.lod === 1) { wedge(g, x, 0.35 * k, 1.3 * k, y0, y0 + h, z, z + out * 0.7, true); return; }
  if (g.lod === 2) return;
  const n = rich ? 3 : 2, sh = h / n, d = 0.26 * k;
  // light falls off toward the wall and into the upper tiers
  const lf = g.liF, af = g.aoF;
  g.liF = deep
    ? (_x, y, zz) => (0.2 + 1.1 * Math.min(1, Math.max(0, (zz - z) / out))) * (1.25 - 0.6 * Math.min(1, Math.max(0, (y - y0) / h)))
    : (_x, y, zz) => (0.35 + 0.85 * Math.min(1, Math.max(0, (zz - z) / out))) * (1.15 - 0.5 * Math.min(1, Math.max(0, (y - y0) / h)));
  g.aoF = (_x, _y, zz) => 0.6 + 0.5 * Math.min(1, Math.max(0, (zz - z) / out));
  // base block
  wedge(g, x, 0.4 * k, 0.6 * k, y0 - 0.1, y0 + sh * 0.5, z - 0.1, z + 0.4 * k);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * sh + sh * 0.15, zo = z + (out * (i + 1)) / n;
    const s = (1.15 + (0.45 * i * 3) / n) * k;
    nose(g, x, d, y, y + sh * 0.5, z, zo + d * 0.8);
    // bearing block and cross arm
    wedge(g, x, d * 1.2, d * 1.7, y + sh * 0.45, y + sh * 0.75, zo - d * 0.8, zo + d * 0.6, false);
    arm(g, x, s, y + sh * 0.6, y + sh * 1.05, zo - d, zo + d * 0.1, rich ? 2 : 1);
    if (rich) {
      arm(g, x, s * 0.9, y + sh * 0.6, y + sh * 1.05, z - 0.05, z + 0.22, 1);
      for (const sd of [-1, 1]) g.cbox(M.bracketDark, x + sd * (s / 2 - d * 0.7), d * 1.4, y + sh * 1.05, y + sh * 1.35, zo - d, zo + d * 0.2, 'tb');
    }
    // on the top tier these blocks would pierce the thin skirt roofs
    if (rich || i < n - 1) g.more('high', (m) => {
      if (!rich) for (const sd of [-1, 1]) m.cbox(M.bracketDark, x + sd * (s / 2 - d * 0.7), d * 1.3, y + sh * 1.05, y + sh * 1.3, zo - d, zo + d * 0.2, 'tb');
      m.cbox(M.bracketDark, x, d * 1.3, y + sh * 1.05, y + sh * 1.3, zo - d, zo + d * 0.2, 'tbk');
    });
  }
  // top purlin seat
  nose(g, x, d, y0 + h - sh * 0.4, y0 + h - 0.05, z, z + out + 0.15);
  g.liF = lf; g.aoF = af;
}

/** Short bracket under a balcony slab. */
export function corbel(g: G, x: number, y: number, out: number, L: number) {
  g.ao = 0.7; g.li = L;
  if (g.lod === 2) return;
  if (g.lod === 1) { wedge(g, x, 0.4, 1.3, y - 0.8, y, 0, out * 0.6, false); return; }
  arm(g, x, 0.9, y - 0.85, y - 0.6, 0, out * 0.4, 1);
  arm(g, x, 1.3, y - 0.6, y - 0.3, 0, out * 0.62, 1);
  nose(g, x, 0.28, y - 0.3, y, 0, out * 0.9);
  nose(g, x, 0.28, y - 0.8, y - 0.35, 0, out * 0.75);
  arm(g, x, 1.6, y - 0.3, y, out * 0.55, out * 0.55 + 0.25, 1);
}

export interface Run extends Style {
  n?: number; pitch?: number;
  /** weights for bays */
  ratios?: number[];
  rich?: boolean;
  first?: boolean; last?: boolean;
  ext?: number;
  id?: number;
}

export function stations(len: number, r: Run): number[] {
  let w = r.ratios;
  if (!w) { const n = r.n ?? Math.max(1, Math.round(len / (r.pitch ?? 3.3))); w = Array(n).fill(1); }
  const tot = w.reduce((a, b) => a + b, 0), xs = [0];
  for (const v of w) xs.push(xs[xs.length - 1] + (v / tot) * len);
  return xs;
}

/** A row of bays in the current frame from x=0 to len. */
export function run(g: G, len: number, r: Run): number[] {
  const xs = stations(len, r), fill = r.fill ?? 'w', L = r.light ?? 1;
  const id0 = r.id ?? (seed += 17);
  const id = (i: number) => id0 + i * 3;
  if (g.lod === 2) {
    const code = farCode(r.ground ? fill[0] : /[gc]/.test(fill) ? 'g' : fill[0]);
    g.ph = code + 10 * (id0 % 90); g.li = L; g.ao = 0.95;
    g.front(M.bay, 0, len, 0, r.h + r.br, 0.05, r.hot ? [HOT, 0, HOT + xs.length - 1, 1.0] : [0, 0, xs.length - 1, 1.0]);
    g.ph = 0;
    return xs;
  }
  if (r.h > 0.5) for (let i = 0; i < xs.length - 1; i++) {
    const f = fill[i % fill.length] as Infill;
    bay(g, xs[i], xs[i + 1], f, r, L * (r.hot ? 0.8 + 0.45 * hash(id(i)) : 0.45 + 0.95 * hash(id(i))), 0, id(i));
  }
  for (let i = 0; i < xs.length; i++) {
    if ((i === 0 && r.first === false) || (i === xs.length - 1 && r.last === false)) continue;
    if (r.h > 0.5) column(g, xs[i], 0.06, 0, r.h, r.col ?? 0.25, L);
    if (r.br > 0) dougong(g, xs[i], r.h, 0.05, r.br, r.out ?? 1.2, L * (r.brK ?? 1), r.rich, Math.min(1.1, Math.max(0.6, r.br / 1.1)), r.hot);
  }
  if (r.br > 0 && r.h > 0.5) {
    g.ao = 0.65; g.li = L;
    const o = (r.out ?? 1.2) + 0.05, e = r.ext ?? 0;
    // short runs under each bracket set
    if (g.fx) for (let i = 0; i < xs.length; i++) {
      const x = Math.min(len - 0.5, Math.max(0.5, xs[i])), w = Math.min(0.6, len / 3);
      g.light('eave', L * (r.eaveK ?? 1) * (0.7 + 0.5 * hash(id(i) + 1)), [x - w, r.h - 0.1, o + 0.4], [x - w, r.h + r.br + 1, 0.2], [x + w, r.h - 0.1, o + 0.4]);
    }
    if (g.lod === 0) {
      g.box(M.red, -e, len + e, r.h + r.br - 0.2, r.h + r.br + 0.1, o - 0.25, o + 0.1, 'ktlr');
      g.box(M.red, -e * 0.3, len + e * 0.3, r.h + r.br * 0.45, r.h + r.br * 0.45 + 0.25, 0, 0.55, 'ktlr');
    } else g.front(M.redDark, 0, len, r.h + r.br - 0.35, r.h + r.br + 0.05, o);
  }
  return xs;
}

/** Diagonal bracket at a convex corner. */
export function cornerSet(g: G, x: number, z: number, y: number, ang: number, h: number, out: number, L: number) {
  if (g.lod > 0) return;
  g.at(x, y, z, ang, () => {
    g.ao = 0.7; g.li = L;
    g.liF = (_x, _y, zz) => 0.4 + 0.7 * Math.min(1, zz / out);
    for (let i = 0; i < 3; i++) nose(g, 0, 0.28, (h * i) / 3, (h * (i + 1)) / 3 - 0.05, 0, (out * 1.2 * (i + 1)) / 3);
    arm(g, 0, 1.1, h * 0.55, h - 0.1, out * 0.8, out * 1.05);
    g.liF = null;
  });
}

/** Railing along x in the current frame. */
export function railing(g: G, x0: number, x1: number, z: number, y = 0, h = 1.1, L = 0.35, bays = 0) {
  const len = x1 - x0;
  if (len < 0.3 || g.lod === 2) return;
  const n = Math.max(1, Math.round((bays || len / 3.2) * 2));
  g.ao = 0.9; g.li = L;
  if (g.lod === 1) { g.front(M.railFar, x0, x1, y, y + h, z, [0, 0, n, 1]); return; }
  const R = M.rail;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (len * i) / n, tall = i % 2 === 0;
    g.cbox(R, x, tall ? 0.16 : 0.11, y, y + h + (tall ? 0.1 : 0.04), z - 0.07, z + 0.07, 'tb');
    if (tall) g.cyl(R, x, z, y + h + 0.1, y + h + 0.24, 0.11, 4, 0.02, Math.PI / 4, Math.PI * 2.25);
  }
  const bar = (yy: number, t: number, d: number) => {
    g.front(R, x0, x1, y + yy, y + yy + t, z + d);
    g.flat(R, x0, x1, z - d, z + d, y + yy + t);
    g.flat(R, x0, x1, z - d, z + d, y + yy, false);
    g.back(R, x0, x1, y + yy, y + yy + t, z - d);
  };
  const top = h - 0.09, mid = h * 0.66;
  bar(top, 0.09, 0.06);
  bar(mid, 0.07, 0.04);
  // four slats below the open fret band
  for (let k = 0; k < 4; k++) {
    const yy = y + 0.06 + (k * (mid - 0.06)) / 4;
    g.front(R, x0, x1, yy, yy + 0.065, z + 0.02);
    g.flat(R, x0, x1, z - 0.03, z + 0.02, yy + 0.065);
  }
  // fret band: short posts carrying a stepped arch in each cell
  const y0 = y + mid + 0.07, y1 = y + top, fh = y1 - y0;
  const cells = Math.max(1, Math.round(len / n / 0.8));
  for (let i = 0; i < n; i++) for (let c = 0; c < cells; c++) {
    const cw = len / n / cells, a = x0 + (len * i) / n + c * cw, m = a + cw / 2, s = cw * 0.28;
    for (const k of [-1, 1]) {
      const px = m + k * s;
      g.front(R, px - 0.025, px + 0.025, y0, y0 + fh * 0.6, z + 0.02);
      g.quad(R, [px - 0.025, y0 + fh * 0.6, z + 0.02], [px + 0.025, y0 + fh * 0.6, z + 0.02], [m + k * s * 0.5 + 0.025, y1, z + 0.02], [m + k * s * 0.5 - 0.025, y1, z + 0.02]);
    }
    g.front(R, m - s, m + s, y0 + fh * 0.55, y0 + fh * 0.55 + 0.04, z + 0.02);
    if (c) g.front(R, a - 0.025, a + 0.025, y0, y1, z + 0.02);
  }
  g.more('high', (d) => {
    for (let k = 0; k < 4; k++) {
      const yy = y + 0.06 + (k * (mid - 0.06)) / 4;
      d.back(R, x0, x1, yy, yy + 0.065, z - 0.03);
      d.flat(R, x0, x1, z - 0.03, z + 0.02, yy, false);
    }
  });
  g.more('ultra', (d) => {
    for (let i = 0; i < n; i++) for (let c = 0; c < cells; c++) {
      const cw = len / n / cells, m = x0 + (len * i) / n + (c + 0.5) * cw;
      d.front(R, m - 0.02, m + 0.02, y0, y0 + fh * 0.55, z + 0.02);
      d.back(R, m - cw * 0.28, m + cw * 0.28, y0 + fh * 0.55, y0 + fh * 0.55 + 0.04, z - 0.02);
    }
  });
}

/** Cantilevered balcony slab around a wall ring (or along an open path), top at y. */
export function balcony(g: G, wall: readonly Vec2[], y: number, out: number, o: { t?: number; open?: boolean; corbels?: number; rail?: boolean; L?: number } = {}) {
  const t = o.t ?? 0.7, L = o.L ?? 1;
  const E = o.open ? pathEdges(offsetPath(wall, out)) : edges(inset(ringCCW(wall), out)), Ew = o.open ? pathEdges(wall) : edges(wall);
  for (const e of E) {
    g.along(e.a, e.b, y, (len) => {
      g.ao = 1; g.li = 0.8 * L;
      if (g.lod === 0) {
        // chamfered slab edge
        const c = 0.05;
        g.front(M.slab, 0, len, -t + c, -c, 0);
        const ch = g.pick(M.slab, 0, 0);
        g.quad(ch, [0, -c, 0], [len, -c, 0], [len - e.c1 * c, 0, -c], [e.c0 * c, 0, -c]);
        g.quad(ch, [e.c0 * c, -t, -c], [len - e.c1 * c, -t, -c], [len, -t + c, 0], [0, -t + c, 0]);
      } else g.front(M.slab, 0, len, -t, 0, 0);
      const a = e.c0 * out, b = len - e.c1 * out;
      g.ao = 0.7; g.li = 0.9 * L;
      g.quad(M.slabUnder, [0, -t, 0], [a, -t, -out - 0.05], [b, -t, -out - 0.05], [len, -t, 0]);
      if (g.lod < 2) {
        g.li = 0.5; g.quad(M.stone, [0, 0, 0], [len, 0, 0], [b, 0, -out - 0.05], [a, 0, -out - 0.05]);
        if (!e.c0) { g.li = 0.8 * L; g.side(M.slab, 0, -t, 0, -out, 0, -1); }
        if (!e.c1) { g.li = 0.8 * L; g.side(M.slab, len, -t, 0, -out, 0, 1); }
      }
      if (o.rail !== false) railing(g, e.c0 * 0.15, len - e.c1 * 0.15, -0.15, 0, 1.1, 0.4 * L);
      if (o.corbels !== 0 && g.lod < 2) {
        const w = Ew[e.i], n = Math.max(1, Math.round(w.len / (o.corbels ?? 3.1)));
        g.at(a, -t, -out, 0, () => { for (let i = 0; i < n; i++) corbel(g, (w.len * i) / n, 0, out, 0.35 * L); });
      }
    });
  }
}

/** Plain band wall with two timber lines under a slab. */
export function frieze(g: G, len: number, y0: number, y1: number, L = 0.4, pitch = 3.2) {
  g.ao = 0.75; g.li = L;
  g.front(M.cream, 0, len, y0, y1, 0);
  if (g.lod === 2) return;
  const h = y1 - y0;
  const yb = y1 - Math.min(1.0, h * 0.55);
  if (g.lod === 1) { g.front(M.red, 0, len, yb - 0.3, yb + 0.1, 0.12); return; }
  g.strip(M.red, 0, len, yb - 0.1, yb + 0.12, 0, 0.08);
  g.strip(M.red, 0, len, yb - 0.45, yb - 0.2, 0, 0.06);
  const n = Math.max(1, Math.round(len / pitch));
  for (let i = 0; i <= n; i++) g.cbox(M.red, (len * i) / n, 0.4, y0, y1, 0, 0.14, 'ktb');
}

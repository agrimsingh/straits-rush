import { clamp, mixHex, shadeHex } from '../../core/geom';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_NOBACK, F_RIGHT, F_TOP, at } from '../../core/sink';
import type { FontFace, Frame } from '../../core/sink';
import type { Hex, Vec2 } from '../../core/types';
import { estimateAspect } from '../../text/measure';
import { hasHan } from './copy';
import { oncoming } from './props';
import type { SignCopy } from './copy';
import { SIDES, UNDER } from './draw';
import type { Pen } from './draw';
import { emit, lum } from './style';

const cased = (P: Pen, t: string) => (P.L.upper ? t.toUpperCase() : t);

/** Emission for lettering and board of a mounted sign. */
function lightOf(P: Pen, bg: Hex, fg: Hex, kind = P.L.mount) {
  const k = P.L.glow;
  if (!k) return { glow: 0, board: 0 };
  const lightBg = lum(bg) > lum(fg) + 0.1;
  if (kind === 'lightbox') {
    // Backlit: the lighter element carries the light so the letters keep contrast.
    return lightBg ? { board: emit(bg, 0.27) * k, glow: emit(fg, 0.035) * k } : { board: Math.min(0.9, emit(bg, 0.07)) * Math.min(k, 1.2), glow: emit(fg, 0.5) * k };
  }
  if (kind === 'letters') return { board: 0, glow: emit(fg, 0.5) * k };
  // front-lit painted board
  return lightBg ? { board: emit(bg, 0.22) * k, glow: emit(fg, 0.03) * k } : { board: Math.min(0.6, emit(bg, 0.04)) * k, glow: emit(fg, 0.4) * k };
}

/** Lettering fitted inside a rectangle, hugging the text so the atlas isn't wasted on margins. */
export function lettering(P: Pen, fr: Frame, a: number, b: number, c: number, d: number, z: number, copy: { main: string; sub?: string }, fg: Hex, glow: number, face: FontFace = P.L.face, far = false, lift = 0) {
  let w = c - a, h = d - b; if (w < 0.2 || h < 0.1) return;
  const main = cased(P, copy.main), sub = copy.sub ? cased(P, copy.sub) : undefined;
  const asp = clamp(estimateAspect(main, sub, face) * 1.04, 0.3, 40);
  // leave room for long single lines to wrap
  if (w / h > asp) w = Math.min(w, h * asp * (sub ? 1.08 : 1.02)); else h = Math.min(h, (w / asp) * (!sub && w / h < asp / 1.6 ? 2 : sub ? 1.02 : 1.15));
  // Invented lettering shares a few aspect steps, so each name takes one or two atlas slots.
  if (far) { const q = w / h < asp / 1.6 ? asp / 2 : asp * 1.02; w = Math.min(c - a, (d - b) * q); h = w / q; }
  else if (!P.f.name && (copy as SignCopy).face) {
    const snug = asp * (sub ? 1.08 : 1.02), q = (c - a) / (d - b) >= snug ? snug : w / h >= asp * 0.75 ? Math.min(snug, asp * 0.95) : asp * 0.5;
    if (q >= asp * 0.9 || (c - a) / q <= d - b + 1e-3) { w = Math.min(c - a, (d - b) * q); h = w / q; }
  }
  const cx = (a + c) / 2, cy = (b + d) / 2;
  // stacked darker copies give raised letters their returns
  const n = lift > 0 && !far && P.q > 1 ? (P.rich ? 3 : 2) : 0, edge = shadeHex(fg, 0.5);
  for (let i = 0; i < n; i++) P.g.sign(fr, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, z + (lift * i) / n, { text: main, sub, face, fg: edge, glow: glow * 0.25, cutout: true });
  P.g.sign(fr, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, z + (n ? lift : 0), { text: main, sub, face, fg, glow, cutout: true, far });
}

/** Raised rim around a recessed panel whose face lies at z. */
export function rim(P: Pen, fr: Frame, a: number, b: number, c: number, d: number, z: number, w: number, dep = 0.03) {
  const g = P.g, f = z + dep, A = a + w, B = b + w, C = c - w, D = d - w;
  g.rect(fr, a, b, c, B, f); g.rect(fr, a, D, c, d, f); g.rect(fr, a, B, A, D, f); g.rect(fr, C, B, c, D, f);
  const p = (s: number, h: number, k: number) => at(fr, s, h, k);
  g.quad(p(A, B, f), p(C, B, f), p(C, B, z), p(A, B, z));
  g.quad(p(A, D, z), p(C, D, z), p(C, D, f), p(A, D, f), [0.6, 0.6, 0.8, 0.8]);
  g.quad(p(A, B, f), p(A, B, z), p(A, D, z), p(A, D, f), [1, 0.7, 0.7, 1]);
  g.quad(p(C, B, z), p(C, B, f), p(C, D, f), p(C, D, z), [0.7, 1, 1, 0.7]);
}

/** A sign board standing off the wall at depth z. */
export function board(P: Pen, fr: Frame, a: number, b: number, c: number, d: number, z = 0, o: { copy?: SignCopy; depth?: number; kind?: Pen['L']['mount']; hang?: boolean } = {}) {
  const L = P.L, copy = o.copy ?? L.copy; if (!copy) return;
  const h = d - b, g = P.g;
  // freestanding letters need a dark ground to glow against
  const kind = (o.kind ?? L.mount) === 'letters' && lum(L.bg) > lum(L.fg) ? 'board' : o.kind ?? L.mount, lit = lightOf(P, L.bg, L.fg, kind);
  const dep = Math.max(o.depth ?? 0, kind === 'lightbox' ? 0.24 : kind === 'letters' ? 0.08 : 0.14);
  const w = kind === 'lightbox' ? 0.05 : kind === 'board' ? Math.min(0.07, h * 0.09) : 0;
  const faces = o.hang ? F_ALL & ~F_FRONT : F_NOBACK & ~F_FRONT;
  if (kind === 'lightbox') g.surf({ mat: 'metal', color: '#8e9294', ao: P.ao });
  else if (L.scheme === 'heritage') g.surf({ mat: 'metal', color: '#9a7a44', ao: P.ao });
  else g.surf({ mat: L.frameMat, color: lum(L.bg) > 0.5 ? shadeHex(L.bg, 0.7) : mixHex(L.bg, L.fg, 0.35), ao: P.ao });
  const front = z + dep, lip = w && P.q ? 0.035 : 0;
  if (P.q) g.box(fr, a, b, z, c, d, front + lip, faces, o.hang ? 1 : 0.7);
  if (lip) rim(P, fr, a, b, c, d, front, w, lip);
  // heritage boards carry a capping moulding
  if (kind === 'board' && L.scheme === 'heritage' && P.q > 1) g.box(fr, a - 0.04, d, z, c + 0.04, d + 0.05, front + lip + 0.04, F_NOBACK);
  const e = P.q ? w : 0;
  g.surf({ mat: 'paint', color: L.bg, glow: lit.board });
  g.rect(fr, a + e, b + e, c - e, d - e, front + 0.002);
  const padY = h * (copy.sub ? 0.12 : 0.18), padX = Math.max(0.12, h * 0.22);
  compose(P, fr, a + padX, b + padY, c - padX, d - padY, front + 0.012, copy, L.bg, L.fg, lit.glow, kind === 'lightbox' ? 0 : kind === 'letters' ? 0.07 : 0.04, [a + e, b + e, c - e, d - e]);
}

/** Set the lettering out in the tenant's own arrangement inside a panel. */
export function compose(P: Pen, fr: Frame, a: number, b: number, c: number, d: number, z: number, copy: SignCopy, bg: Hex, fg: Hex, glow: number, lift: number, panel: [number, number, number, number]) {
  const g = P.g, w = c - a, h = d - b, lay = P.q ? P.L.tenant.sign.layout : 'centre', k = P.L.glow;
  const pale = lum(bg) > lum(fg) + 0.1, acc = pale ? fg : mixHex(P.L.tenant.accent, fg, 0.25);
  switch (lay) {
    case 'split':
      if (copy.sub && w > h * 5) {
        const m = a + w * (hasHan(copy.main) ? 0.42 : 0.58), y = h * 0.1;
        lettering(P, fr, a, b + y, m - h * 0.2, d - y, z, { ...copy, sub: undefined }, fg, glow, P.L.face, false, lift);
        lettering(P, fr, m + h * 0.2, b + h * 0.22, c, d - h * 0.22, z, { main: copy.sub }, fg, glow, P.L.face);
        g.surf({ mat: 'paint', color: fg, glow: glow * 0.6 }); g.rect(fr, m - 0.015, b + y, m + 0.015, d - y, z);
        return;
      }
      break;
    case 'stripe': {
      const s = (panel[3] - panel[1]) * 0.14;
      g.surf({ mat: 'paint', color: acc, glow: pale ? 0 : Math.min(0.8, emit(acc, 0.1)) * k });
      g.rect(fr, panel[0], panel[1], panel[2], panel[1] + s, z - 0.006);
      lettering(P, fr, a, b + s * 0.8, c, d + s * 0.3, z, copy, fg, glow, P.L.face, false, lift);
      return;
    }
    case 'emblem':
      if (w > h * 4) {
        const r = h * 0.36, need = Math.min(w - r * 2.5, estimateAspect(cased(P, copy.main), copy.sub, P.L.face) * h * 1.08);
        const x = (a + c - need - r * 2.5) / 2 + r, y = (b + d) / 2, n = P.L.tenant.seed % 2 ? 12 : 4;
        const ring = (q: number): Vec2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * q, y + Math.sin((i / n) * Math.PI * 2) * q]);
        g.surf({ mat: 'paint', color: fg, glow: pale ? 0 : glow * 0.8 }); g.shape(fr, ring(r), z);
        g.surf({ mat: 'paint', color: bg, glow: pale ? emit(bg, 0.25) * k : 0 }); g.shape(fr, ring(r * 0.6), z + 0.006);
        lettering(P, fr, x + r * 1.5, b, x + r * 1.5 + need, d, z, copy, fg, glow, P.L.face, false, lift);
        return;
      }
      break;
    default: break;
  }
  lettering(P, fr, a, b, c, d, z, copy, fg, glow, P.L.face, false, lift);
}

/** Main fascia. Returns the height range used, or null. */
export function fascia(P: Pen, outside = false): [number, number, number] | null {
  const { f, L } = P;
  if (!L.copy) return null;
  const head = P.ctx.plan.height - (f.floorY - P.ctx.b.groundY);
  let lo = f.sign.bottom, hi = f.sign.top;
  const S = L.tenant.sign, want = (L.copy.sub ? (L.scheme === 'podium' ? 1.1 : 1.0) : L.scheme === 'podium' ? 0.95 : 0.78) * S.tall;
  const fit = (half: number) => Math.max(Math.min(half, 1.4), half * S.size);
  if (outside) {
    // Over an arcade awning the board sits on the outer face, above the canvas.
    const half = fit(Math.min(f.width, 7) / 2 - 0.3), lo2 = head + 0.02, hi2 = lo2 + want;
    board(P, P.fr, f.width / 2 - half, lo2, f.width / 2 + half, hi2, f.recess + 0.12);
    return [lo2, hi2, f.recess];
  }
  if (f.recess > 1.2 && f.opening.to - f.opening.from > 2.4) {
    // Under a deep arcade the main sign hangs just inside the outer line, where the street sees it.
    const z = Math.max(0.8, f.recess - 0.8), top = Math.min(head - 0.3, f.opening.top + 0.95);
    const bot = Math.max(2.5, top - want);
    if (top - bot < 0.4) { if (hi - lo < 0.35) return null; }
    else {
      const half = fit(Math.min(f.width, 8) / 2 - Math.min(0.45, f.width * 0.08)), len = P.part.edges[f.edge]?.len ?? f.width;
      const m = clamp(P.s0 + P.w / 2 + f.s, half, Math.max(half, len - half)) - f.s, a = m - half, c = m + half;
      const dep = 0.12;
      // hangers up to the soffit
      if (P.q) {
        P.surf('metal', '#3a3a3a');
        for (const s of [a + (c - a) * 0.15, c - (c - a) * 0.15]) P.box(s - 0.025, top, z + 0.05, s + 0.025, head, z + 0.1, SIDES | F_BACK);
      }
      board(P, P.fr, a, bot, c, top, z, { depth: dep, hang: true });
      return [bot, top, z];
    }
  }
  lo = f.opening.top + 0.06; hi = Math.min(Math.max(hi, f.opening.top + 0.06), f.opening.top + 0.06 + Math.max(want, Math.min(hi - lo, want + 0.3)));
  if (hi - lo < 0.42) {
    // shallow band: mount a header across the top of the opening
    lo = Math.max(f.opening.top - 0.6, Math.min(lo, 2.25)); hi = Math.max(f.sign.top, lo + 0.5);
    if (hi - lo < 0.3) return null;
  }
  if (f.sign.top - f.sign.bottom > want + 0.8 && L.scheme === 'podium') { lo += 0.15; hi += 0.15; }
  let a = f.opening.from, c = f.opening.to;
  const ext = Math.min(0.15, f.opening.from);
  if (L.scheme === 'heartland' || L.scheme === 'bazaar') { a -= ext; c += ext; }
  const maxW = L.scheme === 'podium' ? 8 : 7;
  const half = fit(Math.min(c - a, maxW) / 2), m = (a + c) / 2; a = m - half; c = m + half;
  board(P, P.fr, a, lo, c, hi, 0);
  P.under(lo);
  // gooseneck lamps over some painted boards
  if (L.mount === 'board' && P.q > 1 && P.can(40) && f.recess < 1 && P.r.chance(0.35)) {
    for (const t of [0.25, 0.75]) {
      const s = a + (c - a) * t;
      P.surf('metal', '#2c2c2c'); P.box(s - 0.02, hi, 0, s + 0.02, hi + 0.05, 0.4, UNDER);
      P.g.box(P.fr, s - 0.15, hi - 0.04, 0.36, s + 0.15, hi + 0.05, 0.48, F_NOBACK & ~F_BOTTOM);
      if (L.glow) { P.g.light('#ffdcae', 1.2); P.g.box(P.fr, s - 0.13, hi - 0.04, 0.37, s + 0.13, hi, 0.47, F_BOTTOM); }
    }
  }
  return [lo, hi, 0];
}

/** Inks and light of a projecting sign. These are always lit when the shop trades. */
function flagLight(P: Pen) {
  const [bg, fg] = P.L.tenant.flagInks, k = Math.max(P.L.glow, 0);
  const pale = lum(bg) > lum(fg) + 0.1;
  return { bg, fg, board: !k ? 0 : pale ? emit(bg, 0.34) * k : Math.min(1.2, emit(bg, 0.1)) * k, glow: !k ? 0 : (pale ? emit(fg, 0.03) : emit(fg, 0.6)) * k };
}

/** Double-sided projecting sign perpendicular to the wall. */
export function blade(P: Pen, text: string, s: number, b: number, hgt: number, len: number, z0: number, vertical = false, gap = 0.18) {
  const L = P.L, t = P.deep ? 0.2 : 0.16, d0 = z0 + gap, d1 = d0 + len, g = P.g, lit = flagLight(P);
  P.surf('metal', '#2e2e30');
  if (gap > 0.02) for (const y of [b + 0.1, b + hgt - 0.15]) g.box(P.fr, s - 0.025, y, z0, s + 0.025, y + 0.05, d0, F_TOP | F_BOTTOM | F_LEFT | F_RIGHT);
  // near the player the face sits back inside a raised frame
  const lip = P.deep ? 0.04 : P.rich ? 0.025 : 0, e = lip ? 0.05 : 0;
  g.box(P.fr, s - t / 2 - lip, b - 0.03, d0 - 0.03, s + t / 2 + lip, b + hgt + 0.03, d1 + 0.03, F_FRONT | F_BACK | F_TOP | F_BOTTOM, 1);
  const face = L.face === 'serif' ? 'serif' : 'bold';
  for (const side of [1, -1] as const) {
    const fr = P.cross(s + (side * t) / 2, d0, len, side);
    if (lip) { P.surf('metal', '#2e2e30'); rim(P, fr, 0, b, len, b + hgt, 0, e, lip); }
    g.surf({ mat: 'paint', color: lit.bg, glow: lit.board }); g.rect(fr, e, b + e, len - e, b + hgt - e, 0);
    const m = 0.08 + e * 0.5;
    g.sign(fr, m, b + m, len - m, b + hgt - m, 0.012, { text: hasHan(text) ? text : text.toUpperCase(), face, fg: lit.fg, glow: lit.glow, cutout: true, vertical });
  }
}

/** Round double-sided lightbox on a bracket. */
function roundel(P: Pen, text: string, s: number, y: number, r: number, z0: number, gap = 0.2) {
  const g = P.g, lit = flagLight(P), t = 0.08, n = P.rich ? 20 : 12, zc = z0 + gap + r;
  P.surf('metal', '#2e2e30');
  g.box(P.fr, s - 0.025, y - 0.03, z0, s + 0.025, y + 0.03, zc - r + 0.05, F_TOP | F_BOTTOM | F_LEFT | F_RIGHT);
  const ring = (q: number): Vec2[] => Array.from({ length: n }, (_, i) => [r + Math.cos((i / n) * Math.PI * 2) * q, y + Math.sin((i / n) * Math.PI * 2) * q]);
  const R = ring(r);
  for (let i = 0; i < n; i++) {
    const [u0, v0] = R[i], [u1, v1] = R[(i + 1) % n];
    P.quad([s - t, v0, zc - r + u0], [s + t, v0, zc - r + u0], [s + t, v1, zc - r + u1], [s - t, v1, zc - r + u1]);
  }
  for (const side of [1, -1] as const) {
    const fr = P.cross(s + side * t, zc - r, 2 * r, side);
    P.surf('metal', '#2e2e30'); g.shape(fr, R, 0);
    g.surf({ mat: 'paint', color: lit.bg, glow: lit.board }); g.shape(fr, ring(r * 0.88), 0.008);
    g.sign(fr, r * 0.3, y - r * 0.35, r * 1.7, y + r * 0.35, 0.02, { text, face: 'bold', fg: lit.fg, glow: lit.glow, cutout: true });
  }
}

/** Short form for blade signs. */
export function shortName(c: SignCopy) {
  const pick = (t: string) => t.replace(/^(the|restaurant|restoran|kedai)\s+/i, '').split(/\s+(?:&|and|at|by|restaurant|cafe|café|bar)\b/i)[0].trim() || t;
  let t = pick(c.main);
  if (hasHan(t)) return [...t].slice(0, 5).join('');
  if (t.length > 14) { const ws = t.split(' '); t = ws[0]; if ((ws[0] + ' ' + (ws[1] ?? '')).length <= 14) t = ws.slice(0, 2).join(' '); }
  return t;
}

/** Upright board fixed flat on a pier or column face. */
export function upright(P: Pen, text: string, cx: number, b: number, w: number, hgt: number, z: number) {
  const L = P.L, lit = flagLight(P), a = cx - w / 2, c = cx + w / 2;
  P.surf('metal', L.scheme === 'heritage' ? '#9a7a44' : '#3a3a3a');
  P.g.box(P.fr, a - 0.04, b - 0.04, z, c + 0.04, b + hgt + 0.04, z + 0.13, P.q ? F_NOBACK & ~F_FRONT : F_FRONT);
  if (P.q) rim(P, P.fr, a - 0.04, b - 0.04, c + 0.04, b + hgt + 0.04, z + 0.1, 0.04, 0.03);
  P.g.surf({ mat: 'paint', color: lit.bg, glow: lit.board }); P.rect(a, b, c, b + hgt, z + 0.1);
  P.g.sign(P.fr, a + 0.04, b + 0.06, c - 0.04, b + hgt - 0.06, z + 0.112, { text, face: L.face === 'serif' ? 'serif' : 'bold', fg: lit.fg, glow: lit.glow, cutout: true, vertical: true });
}

/** Canvas awning fixed at height `top` on plane z: a sloped, domed or flat metal canopy with a frame. */
export function awning(P: Pen, a: number, c: number, top: number, z: number, proj: number, col: Hex) {
  const g = P.g, L = P.L, drop = proj * 0.38, val = 0.26, low = top - drop, z1 = z + proj, W = c - a;
  if (z < 0.6) { P.covered = true; P.under(low - 0.3); }
  const glow = L.spill ? Math.min(0.8, emit(col, 0.09 * L.spill)) : 0;
  const roll = P.r.next(), heart = L.scheme === 'heartland' || L.scheme === 'bazaar';
  const kind = !P.q ? 'slope' : heart && roll < 0.35 ? 'metal' : (L.scheme === 'boutique' || L.scheme === 'nightlife' || L.scheme === 'podium') && roll < 0.4 ? 'dome' : 'slope';
  if (kind === 'metal') {
    // corrugated sheet on a steel frame, with tie rods
    const lo = top - drop * 0.5, n = clamp(Math.round(W / 0.5), 4, P.rich ? 14 : 8), sheet = mixHex(col, '#8a8c8c', 0.35);
    g.surf({ mat: 'metal', color: sheet, glow });
    for (let i = 0; i < n; i++) {
      const u = a + (W * i) / n, v = a + (W * (i + 1)) / n, m = (u + v) / 2;
      P.quad([u, lo, z1], [m, lo + 0.04, z1], [m, top + 0.04, z], [u, top, z], [0.85, 1, 0.9, 0.7]);
      P.quad([m, lo + 0.04, z1], [v, lo, z1], [v, top, z], [m, top + 0.04, z], [1, 0.85, 0.7, 0.9]);
    }
    g.surf({ mat: 'metal', color: shadeHex(sheet, 0.75), ao: 0.7, glow: glow * 1.5 });
    P.quad([a, top - 0.01, z], [c, top - 0.01, z], [c, lo - 0.01, z1], [a, lo - 0.01, z1]);
    P.surf('metal', shadeHex(col, 0.8)); g.box(P.fr, a, lo - 0.14, z1 - 0.05, c, lo + 0.04, z1 + 0.02, F_ALL);
    P.surf('metal', '#4a4c4e');
    const k = clamp(Math.round(W / 2.5), 1, 4);
    for (let i = 0; i <= k; i++) {
      const s = a + 0.1 + ((W - 0.2) * i) / k;
      g.beam(P.at(s, top - 0.05, z), P.at(s, lo - 0.05, z1), 0.025, 3);
      g.beam(P.at(s, lo - 0.6, z), P.at(s, lo - 0.06, z1 - 0.2), 0.02, 3);
    }
    return;
  }
  // profile from the wall out to the lip
  const prof: [number, number][] = kind === 'dome'
    ? [0, 1, 2, 3, 4].map((i) => { const t = (i / 4) * Math.PI / 2; return [top + 0.25 - (drop + 0.25) * (1 - Math.cos(t)), z + proj * Math.sin(t)]; })
    : [[top, z], [top - drop * 0.56, z + proj * 0.5], [low, z1]];
  const striped = P.r.chance(0.35) && P.q > 0 && P.can(kind === 'dome' ? 220 : 120);
  const n = striped ? clamp(Math.round(W / 0.45), 4, kind === 'dome' ? 8 : 12) : 1;
  const segs = striped && kind === 'slope' ? [prof[0], prof[2]] : prof;
  const scallop = P.q > 1 && P.can(80), teeth = scallop ? clamp(Math.round(W / 0.4), 4, 16) : 0;
  for (let i = 0; i < n; i++) {
    const u = a + (W * i) / n, v = a + (W * (i + 1)) / n, tone = striped && i % 2 ? '#cfc8b6' : col;
    g.surf({ mat: 'fabric', color: tone, glow });
    for (let j = 0; j + 1 < segs.length; j++) {
      const [h0, d0] = segs[j], [h1, d1] = segs[j + 1], k0 = 0.78 + (0.22 * j) / (segs.length - 1), k1 = 0.78 + (0.22 * (j + 1)) / (segs.length - 1);
      P.quad([u, h1, d1], [v, h1, d1], [v, h0, d0], [u, h0, d0], [k1, k1, k0, k0]);
    }
    g.rect(P.fr, u, low - val, v, low, z1, undefined, 0.85, 1);
    if (scallop) {
      const m = striped ? 1 : teeth;
      for (let j = 0; j < m; j++) { const p = u + ((v - u) * j) / m, q = u + ((v - u) * (j + 1)) / m; g.face3(P.at(p, low - val, z1), P.at((p + q) / 2, low - val - 0.08, z1), P.at(q, low - val, z1)); }
    }
  }
  const th = 0.03;
  g.surf({ mat: 'fabric', color: shadeHex(col, 0.8), ao: 0.7, glow: glow * 1.5 });
  for (let j = 0; j + 1 < prof.length; j++) { const [h0, d0] = prof[j], [h1, d1] = prof[j + 1]; P.quad([a, h0 - th, d0], [c, h0 - th, d0], [c, h1 - th, d1 - th], [a, h1 - th, d1 - th]); }
  P.quad([c, low - val, z1 - th], [a, low - val, z1 - th], [a, low, z1 - th], [c, low, z1 - th]);
  // hem closes the thickness of the valance
  P.quad([a, low - val, z1 - th], [c, low - val, z1 - th], [c, low - val, z1], [a, low - val, z1]);
  // side cheeks
  const retract = kind === 'slope' && roll > 0.6;
  if (!retract) for (const [s, d] of [[a, -1], [c, 1]]) {
    const o: [number, number, number] = [s, low - val * 0.6, z];
    for (let j = 0; j + 1 < prof.length; j++) {
      const p = P.at(s, prof[j][0], prof[j][1]), q = P.at(s, prof[j + 1][0], prof[j + 1][1]), O = P.at(...o);
      if (d > 0) { g.face3(O, p, q); g.face3(O, q, p); } else { g.face3(O, q, p); g.face3(O, p, q); }
    }
  }
  if (!P.q) return;
  P.surf('metal', '#3a3a3a');
  g.box(P.fr, a - 0.03, prof[0][0] - 0.08, z, c + 0.03, prof[0][0] + 0.06, z + 0.14, UNDER);
  // front bar and folding arms
  g.box(P.fr, a, low - 0.08, z1 - 0.1, c, low - 0.03, z1 - 0.04, F_BACK | F_BOTTOM);
  const k = clamp(Math.round(W / 3), 1, 3);
  for (let i = 0; i <= k; i++) {
    const s = a + 0.12 + ((W - 0.24) * i) / k;
    g.beam(P.at(s, low - 0.25, z), P.at(s, low - 0.06, z1 - 0.08), 0.022, 3);
  }
}

/** Hang the tenant's street-facing sign where passing traffic reads it. `taken` is the depth of a hanging fascia. */
export function flag(P: Pen, taken = 0, awned = false, clear = 0.3) {
  const { f, L } = P, T = L.tenant, H = P.host, R = f.recess, text = T.flagText;
  // near the player most signed shops hang something across the street
  const dens = P.p.x?.signage, added = T.flag === 'none' && P.deep && !!text && !!L.copy && !L.hotel && L.on && (typeof dens !== 'number' || dens >= 0.3) && (T.seed >>> 9) % 3 !== 0;
  if ((T.flag === 'none' && !added) || !P.q || (H && H.shell)) return;
  const arcade = R > 1.2, upper = P.part.y1 - f.floorY - P.head - (P.p.roofH || 0);
  const side = oncoming(P) ? -oncoming(P) : T.side;
  const e = P.part.edges[f.edge], reach = e && e.ctx.roadClass >= 3 ? Math.min(1.4, e.ctx.road + 0.3) : 1.4;
  const han = hasHan(text), n = [...text].length;
  const tallH = clamp(n * (han ? 0.65 : 0.5) + 0.3, 2.0, 3.2), tallW = 0.85;
  const edge = side < 0 ? clamp(P.s0, 0.25, f.width / 2) : clamp(P.s1, f.width / 2, f.width - 0.25);
  let kind: typeof T.flag = added ? ((T.seed >>> 11) % 2 ? 'round' : 'blade') : T.flag;
  if (kind === 'round' && (han || n > 6)) kind = 'blade';

  if (kind === 'upright') {
    const len = Math.min(tallH, 1.9, P.h1 - 1.0);
    if (len > 1.1 && P.w > 3) { upright(P, text, clamp(side < 0 ? P.s0 : P.s1, 0.3, f.width - 0.3), P.h1 - len - 0.1, 0.46, len, 0.1); return; }
    kind = 'blade';
  }
  // Above the ground storey on the outer face.
  const high = (k: typeof kind) => {
    if (upper < 2.6 || reach < 1.1 || H?.canopy || (L.urban && P.p.kit === 'glass')) return false;
    const hh = k === 'tall' ? Math.min(tallH, upper - 0.8) : k === 'round' ? 1.1 : 0.9, y = P.head + 0.3;
    const z = H ? H.mount(edge - 0.15, y, edge + 0.15, y + hh) : R;
    if (z === null) return false;
    if (k === 'round') roundel(P, text, edge, y + 0.55, 0.55, z);
    else if (k === 'tall') blade(P, text, edge, y, hh, tallW, z, true, 0.22);
    else blade(P, text, edge, y, hh, 1.2, z);
    return true;
  };
  // Projecting from a column at the arcade mouth, where the street sees it.
  const mouth = (k: typeof kind) => {
    if (!arcade || awned || reach < 1.2 || H?.canopy) return false;
    const x = side < 0 ? Math.max(0.15, (H?.a ?? 0.3) - 0.2) : Math.min(f.width - 0.15, (H?.c ?? f.width - 0.3) + 0.2);
    const hh = k === 'tall' ? Math.min(tallH, 2.4) : 0.95, y = Math.max(2.6, P.head - 0.6), z = R + 0.05;
    if (upper < hh || H?.blocked(x - 0.15, y, z + 0.25, x + 0.15, y + hh, z + 1.3)) return false;
    if (k === 'round') roundel(P, text, x, y + 0.5, 0.5, z);
    else blade(P, text, x, y, hh, k === 'tall' ? tallW : 1.15, z, k === 'tall', 0.2);
    return true;
  };
  // Across the walkway.
  const under = (k: typeof kind) => {
    if (!arcade) return false;
    const x = side < 0 ? (H?.a ?? 0.3) + 0.3 : (H?.c ?? f.width - 0.3) - 0.3, z0 = 0.3;
    const len = Math.min(1.1, (taken || R - 0.5) - z0 - 0.25), roof = H ? H.soffit(x - 0.1, x + 0.1, z0, z0 + len, false) : P.head;
    const hh = k === 'tall' ? Math.min(1.5, roof - 2.45) : 0.75, y = Math.max(2.35, Math.min(roof - hh - 0.15, P.h1 - 0.2));
    if (len < 0.65 || hh < 0.7 || y + hh > roof || H?.blocked(x - 0.12, y, z0, x + 0.12, y + hh, z0 + len)) return false;
    if (k === 'round') { roundel(P, text, x, y + 0.4, 0.4, 0.1); return true; }
    blade(P, text, x, y, hh, k === 'tall' ? 0.6 : len, z0, k === 'tall', 0);
    P.surf('metal', '#2e2e30');
    const l = k === 'tall' ? 0.6 : len;
    for (const d of [z0 + 0.15, z0 + l - 0.15]) P.g.box(P.fr, x - 0.015, y + hh, d - 0.015, x + 0.015, roof, d + 0.015, SIDES);
    return true;
  };
  // Beside the fascia on an exposed front.
  const low = (k: typeof kind) => {
    if (arcade || awned || reach < 1.1) return false;
    const C = H?.canopy, hh = k === 'tall' ? (C ? 1.4 : 2.0) : 0.9, top = C ? C.lo - 0.1 : Math.max(P.h1 + 0.5, 2.6 + hh), y = Math.max(2.5, top - hh);
    if (y + hh > top + 0.05 && C) return false;
    if (H?.blocked(edge - 0.12, y, 0.3, edge + 0.12, y + hh, 1.3 + clear)) return false;
    // stand clear of the fascia so it hides none of the lettering
    if (k === 'round') roundel(P, text, edge, y + 0.45, added ? 0.4 : 0.48, 0.05, clear);
    else blade(P, text, edge, y, hh, k === 'tall' ? 0.75 : added ? 0.9 : 1.15, 0.05, k === 'tall', clear);
    return true;
  };
  if (kind === 'tall') { if (mouth(kind) || high(kind) || under(kind) || low(kind)) return; }
  else if (mouth(kind) || under(kind) || low(kind) || high(kind)) return;
  if (kind === 'tall') { if (!under('blade')) low('blade'); }
}

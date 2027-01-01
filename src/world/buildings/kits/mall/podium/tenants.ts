// Per-address tenants of a podium: a stable trade, sign and interior for every unit.
import { bevelBox, revealBox, trimBox } from '../../../core/detail';
import { Rng, clamp, mixHex, shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../../core/sink';
import type { FontFace, Frame, PaneOpts } from '../../../core/sink';
import type { Frontage, Hex, Part } from '../../../core/types';
import { TRADES, pickRoom, roomInfo, roomSetOf, tradeOf } from '../../../rooms/catalog';
import type { RoomId } from '../../../rooms/catalog';
import { tenantTrade } from '../../../rooms/kits';
import { fitRoom, roomsLive, standIn } from '../../../rooms/pin';
import { catOf, signCopy, zoneAt } from '../../storefronts/copy';
import type { SignCopy } from '../../storefronts/copy';
import { inventTrade, isFood } from '../../storefronts/names';
import { emit, lum } from '../../storefronts/style';
import { ceiling } from '../util';
import { FACE3, LIP, SHELL5, col, ledge, roomPanes, roomSlot } from './pen';
import type { Pen } from './pen';
import { letters } from './pieces';
import { inset } from './relief';
import type { Ground } from './types';

type Front = 'clear' | 'framed' | 'stall' | 'open' | 'screened';
export interface Tenant {
  trade: string; pin: RoomId; copy: SignCopy | null; food: boolean; lobby: boolean;
  bg: Hex; fg: Hex; face: FontFace; board: boolean; front: Front; frame: Hex; seed: number; awning: boolean; cool: boolean;
}

const BOARDS: [Hex, Hex][] = [['#a82a2c', '#f2eee6'], ['#ecebe6', '#b02a2a'], ['#1f4a7a', '#f0f0ec'], ['#2a2b2d', '#e8dcc0'], ['#d0662a', '#f6f0e6'], ['#23604a', '#f0ece0'], ['#e2b83a', '#2a2622'], ['#ecebe6', '#23406e'], ['#7a2a4a', '#f2e6e0'], ['#5a3c2a', '#f0dcb8'], ['#1e6a78', '#f2f2ee']];
const TRADE_BOARD: Record<string, [Hex, Hex]> = { goldsmith: ['#9a1e1c', '#f0cc70'], jewelry: ['#2c2a2a', '#e6cc90'], pharmacy: ['#e8e8e4', '#1e6a4a'], clinic: ['#e8e8e4', '#1f5a8a'], dentist: ['#e8e8e4', '#1f5a8a'], bank: ['#ecebe8', '#a8262a'], convenience: ['#e8e8e4', '#1e6a3a'], tcm: ['#6a2a20', '#e8c070'] };
const COOL = new Set(['convenience', 'supermarket', 'pharmacy', 'clinic', 'dentist', 'electronics', 'mobile', 'money-changer', 'fitness', 'bank']);
const FRAMES = ['#2c2e30', '#8a8e90', '#6a5440', '#3c4044', '#a08a60'];
const GENERIC = /^(shop|retail|services|yes|commercial|store|)$/;

/** Trade for a recorded tenant, reading the name when the category is vague. */
export function tradeFor(cat: string | null, name: string | null, cuisine?: string): string | undefined {
  const c = catOf(cat), cue = `${cuisine ?? ''} ${name ?? ''}`.toLowerCase();
  const byCue = tradeOf(cue);
  if (c === 'restaurant') return tenantTrade(c, cue, true);
  if (/toast box|ya kun|killiney|kopi/.test(cue)) return 'kopitiam';
  if (GENERIC.test(c)) return byCue;
  return tradeOf(c) ? tenantTrade(c, cue) : byCue;
}

/** Tenants of every unit on a part, in order, so neighbours never share a room, board or front. */
export function tenantsOf(ctx: BuildCtx, part: Part, G: Ground, skip: string[] = []): Map<string, Tenant> {
  const out = new Map<string, Tenant>(), b = ctx.b, taken = new Set<string>();
  const own = new Set([b.src.name, b.src.site, ...skip].filter(Boolean).map((s) => s!.toLowerCase()));
  const lobbyPin = G.lobby ?? pickRoom('lobby', b.id);
  let prev: Tenant | undefined, i = 0;
  for (const f of ctx.frontages) {
    if (f.part !== part.index) continue;
    const r = new Rng(f.seed ^ 0x7e11), seed = f.seed % 997;
    if (f.kind === 'lobby' || f.kind === 'residence' || f.kind === 'service') {
      const pin = f.kind === 'service' ? pickRoom('service', f.id) : lobbyPin;
      out.set(f.id, { trade: 'lobby', pin, copy: null, food: false, lobby: true, bg: '#2a2b2d', fg: '#e6e2d8', face: 'sans', board: false, front: 'clear', frame: '#3a3c3e', seed, awning: false, cool: false });
      prev = undefined; continue;
    }
    const named = !!f.name && !own.has(f.name.toLowerCase());
    let trade: string, copy: SignCopy | null, food: boolean;
    if (named) {
      food = f.kind === 'food' || isFood(catOf(f.category));
      trade = tradeFor(f.category, f.name, f.cuisine) ?? (food ? 'restaurant' : 'retail');
      copy = signCopy(f, zoneAt(b.src.district, f.center[0], f.center[2]), true, r);
    } else {
      const wantFood = f.kind === 'food' || r.chance(G.food ?? 0.5);
      let t = inventTrade(G.mix ?? 'mall', r, wantFood, taken);
      for (let n = 0; n < 6 && (tradeOf(t.cat) === prev?.trade || (!wantFood && isFood(t.cat))); n++) t = inventTrade(G.mix ?? 'mall', r, wantFood, taken);
      taken.add(t.copy.main);
      food = isFood(t.cat); trade = tradeFor(t.cat, t.copy.main) ?? (food ? 'restaurant' : 'retail');
      copy = r.chance(G.signed ?? 0.8) ? t.copy : null;
    }
    let pin = pickRoom(trade, f.id, { fallback: food ? 'restaurant' : 'retail', avoid: prev?.pin });
    if (pin === prev?.pin) { const alt = TRADES[food ? 'restaurant' : 'retail']; pin = alt[(alt.indexOf(pin) + 1 + (seed % 2)) % alt.length]; if (pin === prev.pin) pin = alt[(alt.indexOf(pin) + 1) % alt.length]; }
    let bi = (r.int(0, BOARDS.length - 1) + i * 3) % BOARDS.length;
    let [bg, fg] = TRADE_BOARD[trade] ?? BOARDS[bi];
    while (bg === prev?.bg) [bg, fg] = BOARDS[(bi = (bi + 4) % BOARDS.length)];
    const style = G.sign ?? 'mixed';
    const board = style === 'board' ? true : style === 'letters' ? false : r.chance(0.6);
    const fronts: Front[] = food ? ['open', 'clear', 'framed', 'stall'] : ['clear', 'framed', 'stall', 'screened'];
    let fi = r.int(0, 3); if (fronts[fi] === prev?.front) fi = (fi + 1 + r.int(0, 2)) % 4;
    const face: FontFace = copy?.face ?? r.pick(['bold', 'sans', 'serif', 'condensed'] as const);
    const t: Tenant = { trade, pin, copy, food, lobby: false, bg, fg, face, board, front: fronts[fi], frame: FRAMES[(seed + i) % FRAMES.length], seed, awning: food && r.chance(G.awning ?? 0), cool: COOL.has(trade) };
    out.set(f.id, t); prev = t; i++;
  }
  return out;
}

/** A few modelled pieces standing in front of the pre-rendered room. */
function foreground(k: Pen, f: Frame, T: Tenant, u0: number, u1: number, y: number, top: number, z: number, d: number, i: number) {
  const g = k.g, w = u1 - u0; if (w < 1.6) return;
  const x = u0 + w * (i ? 0.4 : 0.6), kind = (T.seed + i) % 3, o = Math.min(0.45, d - z - 0.08);
  if (T.lobby) {
    // a bench or planter in the vestibule
    const m = (z + d) / 2;
    if (d - z > 1.2) {
      if (i) { g.surf({ mat: 'granite', scan: 'granite-polished', color: '#5a5650' }); g.box(f, x - 0.5, y, m - 0.4, x + 0.5, y + 0.7, m + 0.4, SHELL5 | F_BACK); g.surf('foliage', '#4e6a3a'); const q = at(f, x, y + 1.1, m); g.blob(q[0], q[1], q[2], 0.55, 0.6, 0.5, 6, 0.2, T.seed); }
      else { g.surf({ mat: 'timber', scan: 'timber', color: '#7a5a3c' }); g.box(f, x - 0.9, y + 0.38, m - 0.25, x + 0.9, y + 0.48, m + 0.25, SHELL5 | F_BACK); g.surf('metal', '#333333'); for (const s of [-0.7, 0.7]) g.box(f, x + s - 0.04, y, m - 0.2, x + s + 0.04, y + 0.38, m + 0.2, FACE3); }
    }
    return;
  }
  if (T.food) {
    if (kind === 0) {
      // counter along the window with stools
      g.surf({ mat: 'timber', scan: 'timber', color: '#8a6444' }); g.box(f, u0 + 0.3, y + 0.95, z, u1 - 0.3, y + 1.03, z + o, SHELL5);
      g.surf('metal', '#2e2e2e'); for (let s = u0 + 0.8; s < u1 - 0.6; s += 1.3) g.box(f, s - 0.18, y + 0.68, z + 0.05, s + 0.18, y + 0.74, z + o, F_FRONT | F_TOP);
    } else if (kind === 1) {
      g.surf({ mat: 'paint', color: '#2a2622', glow: 0.1 }); g.box(f, x - 0.35, y, z + 0.1, x + 0.35, y + 1.5, z + 0.25, FACE3 | F_TOP);
      g.surf({ mat: 'paint', color: '#b8a888', glow: 0.4, indoor: true }); for (let h = 0.7; h < 1.4; h += 0.16) g.rect(f, x - 0.24, y + h, x + (h > 1.2 ? 0.1 : 0.24), y + h + 0.06, z + 0.27);
    }
    // pendant lamps
    for (let s = u0 + 0.9; s < u1 - 0.5; s += 1.8) {
      g.surf('metal', '#222222'); g.rect(f, s - 0.015, top - 0.8, s + 0.015, top, z + 0.2);
      const q = at(f, s, top - 1.0, z + 0.22); g.surf({ mat: 'paint', color: '#e8c090', glow: 1.4, indoor: true }); g.cyl(q[0], q[1], q[2], 0.16, 0.2, 6, 0.05, false);
    }
    return;
  }
  if (kind === 2 && w > 2.4) {
    // shelving against the glass
    g.surf({ mat: 'timber', color: '#6e5440' });
    for (let h = 0.5; h < 2.3; h += 0.6) g.box(f, x - 0.8, y + h, z, x + 0.8, y + h + 0.05, z + o, LIP);
    g.surf({ mat: 'paint', color: '#8a7c6c', glow: 0.25, indoor: true });
    for (let h = 0.55, r = 0; h < 2.3; h += 0.6, r++) for (const s of [-0.5, 0.05, 0.5]) { g.color(mixHex(T.bg, ['#6a5e52', '#8c8478', '#5a6066'][(r + Math.round(s * 2 + 1)) % 3], 0.7)); g.box(f, x + s - 0.13, y + h, z + 0.05, x + s + 0.13, y + h + 0.18 + ((r + T.seed) % 3) * 0.07, z + o * 0.7, FACE3 | F_TOP); }
    return;
  }
  // display plinths
  const n = w > 3.4 ? 2 : 1;
  for (let j = 0; j < n; j++) {
    const s = u0 + (w * (j + 0.5)) / n, h = 0.4 + ((T.seed >> j) % 3) * 0.15;
    g.surf({ mat: 'paint', color: kind ? '#6e6a64' : '#34322f', glow: 0.2, indoor: true }); g.box(f, s - 0.35, y, z + 0.04, s + 0.35, y + h, z + o, FACE3 | F_TOP);
    const q = at(f, s, y + h, z + o * 0.55);
    g.surf({ mat: 'paint', color: mixHex(j ? T.fg : T.bg, '#7a7064', 0.65), glow: 0.3, indoor: true }); g.cyl(q[0], q[1], q[2], 0.12, 0.4, 6, 0.07, true);
  }
}

/** One tenant front. `f` is the edge frame at ground level and `d` the glazing line. `deep` sets the doors further back. */
export function tenantFront(k: Pen, f: Frame, q: Frontage, T: Tenant, G: Ground, d: number, sign: { d: number; h0: number; h1: number; on?: Hex; inset?: number } | null, deep = 0) {
  const { g } = k, y = q.floorY - f.y, a = q.s + q.opening.from, c = q.s + q.opening.to, top = y + q.opening.top, w = c - a;
  const slot = roomSlot(k, T.pin, T.cool), door = q.doors[0];
  const da = clamp(q.s + door.along - door.width / 2, a, c), dc = clamp(q.s + door.along + door.width / 2, a, c), dh = Math.min(top, y + door.height);
  const gain = clamp((0.85 + (T.seed % 5) * 0.08) * (G.light ?? 1), 0.5, 1.5);
  const sb = Math.max(deep, G.setback ?? 0.55), z = d - sb, open = T.front === 'open' && deep === 0;
  if (deep > 0) {
    // vestibule lined in polished stone
    g.surf({ mat: 'stone', scan: 'marble', color: mixHex(k.pal.pier, '#8a847c', 0.5) }); revealBox(g, f, { s0: a, h0: y, s1: c, h1: top }, sb, { d, sill: false, ao: 0.5 });
    g.surf({ mat: 'granite', scan: 'granite-polished', color: '#6e6a64' }); inset(k, f, a, c, z, d, y + 0.04);
    g.surf({ mat: 'metal', scan: 'bronze', color: '#8a6c48' });
    for (let o = z + 0.8; o < d - 0.3; o += 1) { trimBox(g, f, a, y, o, a + 0.12, top, o + 0.15, F_FRONT | F_RIGHT); trimBox(g, f, c - 0.12, y, o, c, top, o + 0.15, F_FRONT | F_LEFT); g.box(f, a, top - 0.2, o, c, top, o + 0.15, F_FRONT | F_BOTTOM); }
    g.light('#ffe2b8', 1.2, true); ceiling(g, f, a + 0.5, z + sb * 0.5, c - 0.5, z + sb * 0.5 + 0.15, top - 0.22);
    ledge(k);
    g.box(f, a - 0.4, y - 1, d, a, top, d + 0.6, SHELL5, 0.6); g.box(f, c, y - 1, d, c + 0.4, top, d + 0.6, SHELL5, 0.6);
    g.box(f, a - 0.6, top, d, c + 0.6, top + 0.5, d + 1.2, SHELL5, 0.6);
  } else {
    g.surf(T.food ? 'timber' : 'metal', T.food ? '#5e4632' : T.frame); revealBox(g, f, { s0: a, h0: y, s1: c, h1: top }, sb, { d, sill: false, ao: 0.5 });
    g.surf('granite', '#5c5a58'); inset(k, f, a, c, z, d, y + 0.03);
  }
  const live = roomsLive(), o: PaneOpts = live ? { gain, open, room: fitRoom(T.pin, a, y, c, top), flip: (T.seed & 8) !== 0 } : { gain, open };
  // keep the door separable so the unit can still be opened
  g.beginInfill(q.id, 'glass');
  roomPanes(k, f, slot, T.pin, a, y, da, top, z, T.seed, o);
  roomPanes(k, f, slot, T.pin, dc, y, c, top, z, live ? T.seed : T.seed + 11, o);
  const transom: PaneOpts = { room: [da - 1, y, dc + 1, top], ...o, pin: T.pin, seed: T.seed % 256 };
  if (top - dh > 0.05) g.pane(f, slot, da, dh, dc, top, z, transom);
  if (k.bud.can(120, 1200)) {
    const dress = () => { foreground(k, f, T, a, da, y, top, z, d, 0); foreground(k, f, T, dc, c, y, top, z, d, 1); };
    // benches in a lobby vestibule stay; pieces leaning on the glazing give way to a modelled bay
    if (T.lobby) dress(); else standIn(g, q.id, dress);
  }
  g.surf({ mat: 'metal', color: T.frame, rough: -0.2 });
  const bar = (x: number, bw = 0.07) => trimBox(g, f, x - bw, y, z, x + bw, top, z + 0.16, FACE3);
  bar(da, 0.09); bar(dc, 0.09);
  trimBox(g, f, a, top - 0.14, z, c, top, z + 0.16, F_FRONT | F_BOTTOM);
  trimBox(g, f, a, y, z, a + 0.12, top, z + 0.16, F_FRONT | F_RIGHT); trimBox(g, f, c - 0.12, y, z, c, top, z + 0.16, F_FRONT | F_LEFT);
  const step = T.front === 'framed' ? 1.4 : T.lobby ? 2.2 : 2.4;
  for (const [u0, u1] of [[a, da], [dc, c]]) {
    const n = Math.round((u1 - u0) / step);
    if (!open) for (let i = 1; i < n; i++) bar(u0 + ((u1 - u0) * i) / n);
  }
  if (top - dh > 0.3 && !open) trimBox(g, f, a, dh - 0.08, z, c, dh + 0.08, z + 0.2, LIP);
  if (T.front === 'stall') {
    g.surf(T.food ? 'timber' : 'paint', T.food ? '#6a4a32' : shadeHex(T.bg, 0.8));
    g.box(f, a, y, z, da, y + 0.7, z + 0.25, F_FRONT | F_TOP); g.box(f, dc, y, z, c, y + 0.7, z + 0.25, F_FRONT | F_TOP);
  } else if (T.front === 'screened' && da - a > 1.6) {
    // a lit display poster in one light
    const px = Math.min(da - 0.3, a + 1.5);
    g.surf('metal', '#2a2a2a'); g.box(f, a + 0.3, y + 1.1, z + 0.1, px, y + 2.7, z + 0.28, SHELL5);
    g.surf({ mat: 'paint', color: mixHex(T.bg, '#8a8078', 0.5), glow: 0.5 }); g.rect(f, a + 0.38, y + 1.18, px - 0.08, y + 2.62, z + 0.3);
    g.surf({ mat: 'paint', color: mixHex(T.fg, '#8a8078', 0.4), glow: 0.5 }); g.rect(f, a + 0.5, y + 2.2, px - 0.2, y + 2.4, z + 0.32); g.rect(f, a + 0.5, y + 1.35, px - 0.4, y + 1.45, z + 0.32);
  } else if (open) {
    g.surf('metal', '#55585a'); g.box(f, a, top - 0.4, z, c, top, d, F_FRONT | F_BOTTOM);
    if (da - a > 2 && k.bud.can(40, 400)) {
      g.surf('timber', '#7a5a3c');
      for (const x of [a + 0.9, c - 0.9]) { g.box(f, x - 0.4, y + 0.72, d, x + 0.4, y + 0.78, d + 0.7, F_FRONT | F_TOP | F_LEFT | F_RIGHT); g.box(f, x - 0.04, y, d + 0.3, x + 0.04, y + 0.72, d + 0.38, FACE3); }
    }
  }
  g.endInfill();
  g.beginInfill(q.id, 'door');
  roomPanes(k, f, slot, T.pin, da, y, dc, dh, z, live ? T.seed : T.seed + 5, o);
  if (!open) {
    g.surf('metal', T.frame); const m = (da + dc) / 2;
    trimBox(g, f, m - 0.05, y, z, m + 0.05, dh, z + 0.08, FACE3); trimBox(g, f, da, y, z, dc, y + 0.18, z + 0.08, F_FRONT | F_TOP);
    g.surf('metal', '#b4b6b6'); trimBox(g, f, m - 0.2, y + 0.9, z, m - 0.15, y + 1.6, z + 0.14, FACE3); trimBox(g, f, m + 0.15, y + 0.9, z, m + 0.2, y + 1.6, z + 0.14, FACE3);
  }
  g.endInfill();

  if (T.awning && q.recess < 1.5) {
    const ac = lum(T.bg) > 0.6 ? T.fg : T.bg, pr = 1.3;
    g.surf('fabric', ac);
    g.quad(at(f, a, top - 0.45, d + pr), at(f, c, top - 0.45, d + pr), at(f, c, top, d), at(f, a, top, d));
    g.quad(at(f, a, top, d), at(f, c, top, d), at(f, c, top - 0.45, d + pr), at(f, a, top - 0.45, d + pr), [0.5, 0.5, 0.7, 0.7]);
    g.rect(f, a, top - 0.7, c, top - 0.45, d + pr);
  }
  if (sign && T.copy && k.texts > 0 && sign.h1 - sign.h0 > 0.3) {
    const cx = (a + c) / 2, cy = (sign.h0 + sign.h1) / 2, sh = sign.h1 - sign.h0, sub = sh > 0.9 ? T.copy.sub : undefined;
    if (T.board) {
      const b0 = a + (sign.inset ?? 0), b1 = c - (sign.inset ?? 0);
      g.surf('metal', '#2c2c2e'); g.box(f, b0 - 0.08, sign.h0 - 0.08, sign.d, b1 + 0.08, sign.h1 + 0.08, sign.d + 0.22, SHELL5, 0.6);
      g.surf({ mat: 'paint', color: T.bg, glow: emit(T.bg, 0.3) }); bevelBox(g, f, b0, sign.h0, sign.d + 0.22, b1, sign.h1, sign.d + 0.32, 0.04);
      letters(k, f, cx, cy, w - 0.6 - 2 * (sign.inset ?? 0), sh * 0.78, sign.d + 0.34, T.copy.main, T.fg, { face: T.face, sub, glow: 1.8 });
    } else {
      const on = lum(sign.on ?? col(k, G.head, 'dark'));
      const ink = on > 0.5 ? (lum(T.bg) < 0.4 ? T.bg : '#34363a') : (T.seed % 3 ? '#ece8de' : '#e8c890');
      letters(k, f, cx, cy, w * 0.7, Math.min(sh * 0.65, 0.6), sign.d + 0.04, T.copy.main, ink, { face: T.face, glow: 2 });
    }
  }
  if (T.lobby || q.index % 2 === 0 || w > 9) {
    const set = roomSetOf(T.pin), warm = roomInfo(T.pin).warm;
    g.spill.push({ pos: at(f, (a + c) / 2, y + 2.4, d + clamp(q.recess * 0.9, 1.8, 5)), dir: [f.nx * 0.45, -1, f.nz * 0.45], color: T.cool ? '#e6ecff' : mixHex('#ffe0bc', '#ffc080', warm), intensity: (set === 'lobby' ? 24 : 16) * (G.light ?? 1), range: T.lobby ? 15 : 13 });
  }
}

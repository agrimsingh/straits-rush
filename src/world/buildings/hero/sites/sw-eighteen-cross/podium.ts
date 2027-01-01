// Assembly of the four-storey podium.
import { inset, orient } from '../../../core/geom';
import type { HeroFrame, HeroSurface } from '../../api';
import { PIER, bay, cheek, cladding, coping, pier, soffitOf } from './clad';
import type { Bay, Skin } from './clad';
import { cornerEast, cornerWest, crownRun, entrancePier, mark } from './feature';
import { GATE_BACK, GATE_SOF, gate } from './gate';
import { column, drive, gallery, inner, lobby, rings, shop, showroom, walk } from './ground';
import type { Shop } from './ground';
import type { Hole, Kit } from './kit';
import { LAY } from './layout';
import * as L from './look';
import { front as unit } from './rooms';
import { photoRoom, room } from './skin';
import { TUNE } from './tune';
import { BACK, BAY, DECK, E0, E1, EAST, FRONT, GATE, HI, LO, OUTLINE, REAR, SOF, SOF_HI, TOP, W0, W1, WEST, boxR, face, gx, ring } from './plan';

const food = (name?: string, look?: string): Shop => ({ name, room: 'restaurant', look });
const cafe = (name?: string, look?: string): Shop => ({ name, room: 'cafe', look, kelvin: 3200 });

function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, t: string) {
  if (k.far) return;
  k.use(L.paint(t === 'groupm' ? '#c8c8c4' : '#26282c')).box(f, s0, h0, 0, s1, h1, 0.2, 60);
  k.use(L.tile(t, { glow: 0.3, glowColor: '#ffffff' })).rect(f, s0, h0, s1, h1, 0.2);
}

function front(k: Kit) {
  const f = FRONT, back = LAY.BAYS.two.back;
  // west wing
  const ww = (GATE[0] - W1) / 5;
  const west: Shop[] = [food('Jyu Sushi', 'sushi'), food('YUAN', 'jade'), { room: 'lobby', look: 'hall' }, cafe('CHAGEE', 'boba'), cafe('Kyo Teahouse', 'tea3')];
  walk(k, f, W1, GATE[0], -back);
  for (let i = 0; i < 5; i++) {
    const s = W1 + i * ww;
    bay(k, f, s, { kind: 'two', w: ww, back, panes: 5, lite: i < 2, skin: i < 2 ? undefined : (['two', 'two2', 'two3'] as Skin[])[i % 3] }, { seed: 10 + i, lit: [i === 3 ? 1 : 0, i === 1 ? 0.9 : 0] });
    pier(k, f, s, SOF, back, i ? {} : { side: 1 });
    unit(k, f, s, s + ww, SOF, -back + TUNE.fwd, west[i], 20 + i);
  }
  // entrance under the tower
  const gw = GATE[1] - GATE[0], gb = GATE_BACK, gs = GATE_SOF;
  gate(k, f, GATE[0], gw);
  pier(k, f, GATE[0], gs, gb, { flare: [3.6, 7.4] }); pier(k, f, GATE[1], gs, gb, { flare: [3.6, 7.4] });
  if (!k.far) {
    // drop-off lane in front of the lobby
    k.use(L.ASPHALT).flat(f, GATE[0] - 0.8, GATE[1] + 0.8, -5.5, 0.3, 0.1);
    k.use(L.PAVE).box(f, GATE[0], 0, -gb, GATE[1], 0.2, -5.5, 29);
    k.use(L.CEIL).flat(f, GATE[0] - 0.8, GATE[1] + 0.8, -gb, -back, SOF + 0.02, true);
    k.flat(f, GATE[0] - 0.8, GATE[0] + PIER, -back, -1.5, SOF + 0.02, true); k.flat(f, GATE[1] - PIER, GATE[1] + 0.8, -back, -1.5, SOF + 0.02, true);
    k.use(L.GREEN_IN);
    for (const [x, dir] of [[GATE[0] + PIER, 1], [GATE[1] - PIER, -1]] as const) k.jamb(f, x, gs, gs + 3.2, -gb, -0.2, dir);
    // stone returns either side of the drop-off
    k.use(L.STONE_IN).rect(f, GATE[0] - 0.6, 0, GATE[0], SOF + 0.1, -back + 0.05); k.rect(f, GATE[1], 0, GATE[1] + 0.6, SOF + 0.1, -back + 0.05);
    if (!k.near) { k.jamb(f, GATE[0], 0, SOF + 0.1, -gb, -back + 0.05, 1); k.jamb(f, GATE[1], 0, SOF + 0.1, -gb, -back + 0.05, -1); }
    else {
      // the return that faces arriving traffic carries the cafe's glazed side
      const g = k.side(f, GATE[0], -gb, -back, 1), o: Hole = [0.3, 0.2, g.len - 0.3, 3.6];
      k.use(L.STONE_IN).jamb(f, GATE[1], 0, SOF + 0.1, -gb, -back + 0.05, -1);
      k.use(L.STONE_IN).wall(g, 0, 0, g.len, SOF + 0.1, 0, [o]);
      photoRoom(k, g, o, 0, 0.15, room('cafe', 1.0));
      k.use(L.CLEAR).rect(g, ...o, 0.03);
      k.use(L.FRAME);
      for (let i = 0; i <= 3; i++) { const x = o[0] + ((o[2] - o[0]) * i) / 3; k.box(g, x - 0.03, 0.2, 0, x + 0.03, 3.6, 0.1, 13); }
      // light washing up under the petals
      for (const x of [0.2, 0.5, 0.8]) k.light(k.p(f, GATE[0] + gw * x, 2.6, -5.5), '#ffd0a0', 0.6, 7);
      k.use(L.paint('#c9a43a'));
      k.flat(f, GATE[0] + 2, GATE[1] - 2, -1.6, -1.48, 0.115);
      for (const x of [GATE[0] + 2, GATE[0] + gw / 2, GATE[1] - 2.12]) k.flat(f, x, x + 0.12, -5.2, -1.6, 0.115);
    }
  }
  lobby(k, f, GATE[0], GATE[1], gs, -gb);

  // bays around the entrance pier
  const kinds: (Bay['kind'] | null)[] = ['one', 'two', null, 'two', 'two', 'high'];
  const skins: Skin[] = ['one', 'two3', 'two', 'two', 'two2', 'high'];
  const shops: Shop[] = [food('The Test Kitchen', 'kitchen'), { room: 'lobby', look: 'lobby3' }, food(), { room: 'restaurant', look: 'jade' }, { room: 'lobby', look: 'hall' }, { room: 'lobby', look: 'lobby2', deep: 2.4 }];
  // about one pane in eight is lit, the median of the night photos
  const lits = [[0], [0, 1], [], [1, 0], [0, 0], [0]];
  kinds.forEach((kind, i) => {
    const s = gx(i);
    if (!kind) { entrancePier(k, f, s, s + BAY); return; }
    const high = kind === 'high', b = high ? 7 : back, sof = soffitOf(kind);
    bay(k, f, s, { kind, w: BAY, back: b, panes: 5, skin: skins[i] }, { seed: 40 + i, lit: lits[i] });
    walk(k, f, s, s + BAY, -b);
    if (i !== 0 && i !== 3) pier(k, f, s, sof, b, high ? { flare: [3.4, 7.8], foot: 0.55 } : {});
    if (high) {
      gallery(k, f, s, s + BAY, 4.6, sof, -b, 1);
      unit(k, f, s, s + BAY, 4.6, -b, shops[i], 50 + i);
      column(k, f, s + BAY - 0.6, -5.4, sof, 0.65);
      cheek(k, f, s + PIER, SOF, sof, b, 'izakaya');
    } else {
      unit(k, f, s, s + BAY, sof, -b + TUNE.fwd, shops[i], 50 + i);
      if (!k.far && kinds[i + 1] === 'high') k.use(L.STONE_IN).rect(f, s + BAY, 0, s + BAY + PIER, sof, -b);
    }
  });
  // half bay with one narrow light before the chamfer
  const h0 = gx(6);
  bay(k, f, h0, { kind: 'high', w: E0 - h0 + PIER - 0.2, back: 7, slot: true, skin: 'high' }, { seed: 48, lit: [0] });
  pier(k, f, h0, SOF_HI, 7, { flare: [3.4, 7.8], foot: 0.55 });
  k.use(k.far ? L.GREEN_FAR : L.GREEN).box(f, E0 - 0.25, SOF_HI + 1.5, -0.3, E0, TOP, k.far ? 0.01 : 0.12, 5);
  walk(k, f, h0, E0, -7);
  gallery(k, f, h0, E0, 4.6, SOF_HI, -7, 2);
  unit(k, f, h0, E0, 4.6, -7, { room: 'cafe', look: 'izakaya', deep: 2.4 }, 49);
  if (!k.far) {
    const [a, c] = inner(gx(1), BAY);
    k.sign(f, a + 0.3, 13.4, c - 2.6, 14.4, 0.2, 'Munich RE', '#e8e8e6', 0.7);
    k.use({ mat: 'paint', tint: '#f2f2f0', rough: 0.4, glow: 0.65, glowColor: '#ffffff', bounce: 0.4 });
    for (let i = 0; i < 7; i++) { const y = 13.3 + i * 0.19, x = c - 2.3 + (i % 2) * 0.12; k.box(f, x, y, 0.1, x + 1.3 - (i % 3) * 0.12, y + 0.1, 0.2, 61); }
    board(k, f, gx(3) + 1.5, LO[1] + 0.5, gx(3) + 6.3, LO[1] + 1.7, 'groupm');
    board(k, f, gx(4) + 1.7, LO[1] + 0.4, gx(4) + 3.4, LO[1] + 2.1, 'justco');
  }
  coping(k, f, W1, E0);
}

function east(k: Kit) {
  const f = EAST, ret = 3.2, w = (f.len - ret) / 4, b = 7;
  // short blank return after the chamfer
  if (k.far) k.use(L.GREEN_FAR).rect(f, 0, SOF_HI, ret, TOP);
  else cladding(k, f, 0, ret, SOF_HI, 1.4, b, [13.0, 15.4], [], TUNE.clad * 0.7);
  walk(k, f, 0, f.len, -b);
  gallery(k, f, 0, ret, 4.6, SOF_HI, -b, 0); unit(k, f, 0, ret, 4.6, -b, { room: 'lobby', look: 'lobby2' }, 60);
  for (let i = 0; i < 4; i++) {
    const s = ret + i * w;
    bay(k, f, s, { kind: 'high', w, back: b, panes: 5, lite: i > 0, skin: i > 0 ? undefined : 'high' }, { seed: 60 + i, lit: [i === 1 ? 1 : 0] });
    pier(k, f, s, SOF_HI, b, { rake: 1.6, flare: [3, 7.5], foot: 0.45 });
    gallery(k, f, s, s + w, 4.6, SOF_HI, -b, i);
    if (i === 2) drive(k, f, s + 0.5, s + w - 0.5, 4.6, -b);
    else unit(k, f, s, s + w, 4.6, -b, { room: 'cafe', look: ['cafe', 'hall', '', 'sushi'][i] }, 70 + i);
  }
  pier(k, f, f.len, SOF_HI, b, { side: -1, rake: 1.6, flare: [3, 7.5] });
  coping(k, f, 0, f.len);
  // floor and ceiling closing the chamfer
  if (!k.far) {
    const c = ring([[E0, 0.3], [E1 + 0.3, -6.4], [E1 - b, -6.4], [E1 - b, -b], [E0, -b]]);
    k.use(L.PAVE).cap(c, 0.19);
    // one ceiling over the whole undercroft closes the gaps behind piers and the chamfer
    k.use(L.CEIL).cap(ring([[gx(5), -1.3], [E0 - 0.5, -1.3], [E1 - 1.3, -6.9], [E1 - 1.3, BACK + 0.5], [E1 - b - 1.5, BACK + 0.5], [E1 - b - 1.5, -b - 1.5], [gx(5), -b - 1.5]]), SOF_HI + 0.12, true);
  }
}

function west(k: Kit) {
  const f = WEST, w = f.len / 4, b = 5, sof = soffitOf('west');
  walk(k, f, 0, f.len, -b);
  for (let i = 0; i < 4; i++) {
    const s = i * w;
    bay(k, f, s, { kind: 'west', w, back: b, panes: 5, lite: true }, { seed: 80 + i, lit: [i === 1 ? 1 : 0, 0] });
    pier(k, f, s, sof, b, i ? { flare: [3.4, 6.8], hw: 1.0, foot: 0.62 } : { side: 1, flare: [3.4, 6.8] });
    if (i === 0) drive(k, f, s + 0.8, s + w - 0.8, sof, -b);
    else if (i === 2) drive(k, f, s + 0.8, s + w - 0.8, sof, -b, 8);
    else showroom(k, f, s + 0.8, s + w - 0.8, sof, -b, 90 + i);
    column(k, f, s + (i ? 0 : 0.8), -b - 0.6, sof, 0.8);
  }
  pier(k, f, f.len, sof, b, { side: -1, flare: [3.4, 6.8] });
  rings(k, f, w + 2.8, 5.7, 0.2);
  coping(k, f, 0, f.len);
  if (!k.far) {
    const c = ring([[W0 - 0.3, -4.8], [W1, 0.3], [W1, -b], [W0 + b, -b], [W0 + b, -4.8]]);
    k.use(L.PAVE).cap(c, 0.19); k.use(L.CEIL).cap(ring([[W0 + 1.5, -4.8], [W1, -1.5], [W1 + 1, -1.5], [W1 + 1, -9], [W0 + 1.5, -9]]), 4.9, true);
    const g = face(W0 + 5.5, -6.5, W1 + 1, -1); shop(k, g, 0, g.len, 4.9, -1, { room: 'shop', lit: 0.5, kelvin: 4000 }, 95);
  }
}

/** Rear on the Nankin lane: timber bays with planted ledges and a tall green wall. */
function rear(k: Kit) {
  const f = REAR, n = 15, w = f.len / n;
  const clad: HeroSurface = k.near ? { mat: 'timber', tint: '#a88c6e', bounce: 0.3, joints: [0.55, 0, 0.1, 0.6] } : L.WOOD_FAR;
  const leaf: HeroSurface = k.far ? { mat: 'foliage', tint: '#4c6a36' } : L.tile('leafwall');
  for (let i = 0; i < n; i++) {
    const s = i * w, x = E1 - (s + w / 2); // plan s of this bay
    const gate = x > GATE[0] && x < GATE[1], green = x > 24 && x < 32;
    if (green) { k.use(leaf).rect(f, s, 0, s + w, TOP, 0.05); continue; }
    const holes: [number, number, number, number][] = gate ? [[s + 0.5, 6.5, s + w - 0.5, TOP - 0.5]] : [[s + 0.8, LO[0], s + w - 0.8, LO[1]], [s + 0.8, HI[0], s + w - 0.8, HI[1]]];
    k.use(clad).wall(f, s, 4.2, s + w, TOP, 0, holes);
    holes.forEach((o, j) => {
      if (k.near) k.use(L.WOOD_IN).reveal(f, o[0], o[1], o[2], o[3], -0.3, 0);
      k.pane(f, o[0], o[1], o[2], o[3], k.near ? -0.3 : 0, L.glass(200 + i * 2 + j, (i + j) % 5 === 0 ? 0.3 : 0, { bars: [4, gate ? 4 : 1], frameColor: '#3a3632' }));
      if (!gate && !k.far) k.use(leaf).box(f, o[0], o[3] + 0.6, 0, o[2], o[3] + 1.8, 0.3, 29);
    });
    if (!k.far) k.use(L.WOOD).box(f, s - 0.3, 0, -0.2, s + 0.3, TOP, 0.3, 13);
    if (gate) { k.use(L.WOOD).box(f, s, 4.2, 0, s + w, 5.6, 2.2, 61); if (x > 13) mark(k, f, s + w / 2, 4.6, 5, 2.25); }
    shop(k, f, s, s + w, 4.2, 0, { room: gate ? 'lobby' : i % 3 ? 'cafe' : 'shop', lit: 0.4 }, 300 + i);
  }
  coping(k, f, 0, f.len);
}

/** Dark finned crown set back over the east end. */
function crown(k: Kit) {
  const top = TOP + 4.6, i = 1.4;
  const run = [face(gx(4) + 1, -i, E0 - 0.6, -i), face(E0 - 0.6, -i, E1 - i, -7), face(E1 - i, -7, E1 - i, BACK + i), face(E1 - i, BACK + i, 76, BACK + i)];
  for (const f of run) crownRun(k, f, DECK, top);
  k.use(L.ROOF).cap(ring([[gx(4) + 1, -i - 0.4], [E0 - 0.7, -i - 0.4], [E1 - i - 0.4, -7.1], [E1 - i - 0.4, BACK + i + 0.4], [76, BACK + i + 0.4], [76, -31], [74.5, -31], [74.5, -3.4], [gx(4) + 1, -3.4]]), top - 0.6);
  k.use(L.PLANT).prism(boxR(-40, -36, -8, -10), DECK, DECK + 3.5);
  if (!k.far) for (const s of [-36, -26, -16]) k.use(L.LOUVRE).prism(boxR(s, -30, s + 6, -18), DECK + 3.5, DECK + 5.5);
}

export function podium(k: Kit) {
  front(k); east(k); west(k); rear(k); cornerEast(k); cornerWest(k); crown(k);
  k.use(L.ROOF).cap(k.far ? OUTLINE : inset(orient(OUTLINE), 0.4), k.far ? TOP : DECK);
  // backing that keeps the coarse stand-in closed
  if (k.far) k.use(L.SHADE).prism(inset(orient(OUTLINE), 1.0), 0, 12, false);
}

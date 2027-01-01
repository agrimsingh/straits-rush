// Base of 71 Robinson Road: an open colonnade under a finned glass skirt, crowned by three deep louvre bands.
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';
import { lamp, M, rnd, WARM } from './look';
import { BASE, DEP, F, GLASS_IN, LEN, LOBBY_IN, MCC, outline, P, RAD, ROB, run, seg, SKIRT, SKIRT_IN, SOFFIT } from './plan';
import { ledge, sweep } from './tower';

const FL = 0.15, HALL = 0.6, BACK = 13, UP = 7.2, ESC0 = 14, ESC1 = 24;

function column(k: Kit, u: number, v: number, top: number) {
  const [x, z] = P(u, v);
  k.use({ ...M.col, wash: [k.g + SOFFIT, 6] }); k.cyl(x, z, 0.75, 0, top, k.near ? 20 : 8, 0.75, false);
}

/** Downlight in the soffit. */
function down(k: Kit, f: HeroFrame, s: number, d: number, h: number, r = 0.16) {
  k.use(lamp(WARM, 1.6)); k.floor(f, s - r, d - r, s + r, d + r, h - 0.03, true);
}

function ground(k: Kit) {
  const arc = k.near ? 8 : 3;
  k.use(M.pave); k.prism(outline(0.2, arc), -0.5, FL);
  k.use(M.soffit); k.cap(outline(SKIRT_IN - 0.3, arc), SOFFIT, true);
  const top = SOFFIT;
  column(k, 3.2, 3.2, top);
  for (let u = 12; u < LEN - 2; u += 9) column(k, u, 1.9, top);
  for (let v = 12; v < DEP - 2; v += 9) column(k, 1.9, v, top);
  // Close the far ends of the colonnade.
  k.use(M.stone);
  k.rect(F(LEN, SKIRT_IN, LEN, DEP), 0, 0, DEP - SKIRT_IN, BASE);
  k.rect(F(LEN, DEP, SKIRT_IN, DEP), 0, 0, LEN - SKIRT_IN, BASE);
  k.box(ROB, LEN - 1.2, 0, -LOBBY_IN, LEN, SOFFIT, -SKIRT_IN, 5);
  k.box(MCC, 0, 0, -LOBBY_IN, 1.2, SOFFIT, -SKIRT_IN, 9);
}

/** Lobby and cafe behind the colonnade on Robinson Road. */
function lobby(k: Kit) {
  const f = ROB, d = -LOBBY_IN, b = -BACK;
  const G = F(LOBBY_IN, DEP, LOBBY_IN, LOBBY_IN); // McCallum side, s = DEP - v
  if (!k.near) {
    k.pane(f, LOBBY_IN, FL, LEN, SOFFIT, d, { room: 'lobby', tint: '#8a8070', lit: 1, kelvin: 3200, cell: [8, SOFFIT - FL], litShare: 1 });
    k.pane(G, 0, FL, G.len, SOFFIT, 0, { room: 'cafe', tint: '#8a8070', lit: 0.9, kelvin: 3200, cell: [8, SOFFIT - FL], litShare: 0.7 });
    return;
  }
  // McCallum side: solid stone toward the rear, then the cafe glazing.
  const cut = DEP - 20;
  k.use(M.stone); k.rect(G, 0, FL, cut, SOFFIT);
  for (let i = 0; i < 3; i++) {
    const w = (G.len - cut) / 3, s = cut + i * w;
    k.pane(G, s, FL, s + w, SOFFIT - 0.3, 0, { room: i === 0 ? 'lobby' : 'cafe', tint: '#6a645a', lit: 0.9, kelvin: 3200, depth: 6, seed: 40 + i, reflect: 0.4 });
  }
  k.use(M.dark); k.box(G, cut, SOFFIT - 0.35, -0.1, G.len, SOFFIT, 0.08, 33);
  for (let s = cut; s < G.len; s += 2.4) k.box(G, s - 0.05, FL, 0, s + 0.05, SOFFIT, 0.1, 13);
  k.pane(f, LOBBY_IN, FL, ESC0, SOFFIT, d, { room: 'lobby', tint: '#6a645a', lit: 0.8, kelvin: 3200, depth: 6, seed: 44, reflect: 0.4 });

  // Escalator rising from the walkway to the mezzanine.
  k.use(M.hall); k.rect(f, ESC0, FL, ESC1, SOFFIT, b + 2);
  k.use(M.stair);
  k.slab(f, [[ESC0 + 0.5, FL], [ESC1, FL], [ESC1, UP], [ESC0 + 0.5, FL + 0.6]], d - 3.4, d - 1.2);
  k.use(M.rail); k.bar(f, ESC0 + 0.5, FL + 1.1, ESC1, UP + 0.5, 1, d - 1.25, d - 1.25);
  k.use(M.dark); k.bar(f, ESC0 + 0.5, FL + 1.6, ESC1, UP + 1, 0.1, d - 1.3, d - 1.2);
  k.use(lamp(WARM, 1.0)); k.bar(f, ESC0 + 1, FL + 0.7, ESC1, UP - 0.1, 0.08, d - 1.18, d - 1.18);

  // Modelled lobby.
  const e = LEN - 1.2;
  k.use(M.hallFloor); k.box(f, ESC1, FL, b, e, HALL, d + 0.4, 17);
  k.use(M.stair); for (let i = 0; i < 2; i++) k.box(f, ESC1 + 4, FL, d + 0.4, ESC1 + 14, HALL - 0.15 * (i + 1), d + 0.8 + 0.4 * i, 29);
  k.use(M.hall); k.rect(f, ESC1, HALL, e, SOFFIT, b);
  k.side(f, ESC1, b, d, HALL, SOFFIT, 1); k.side(f, e, b, d, HALL, SOFFIT, -1);
  k.use(M.timberCeil); k.floor(f, ESC1, b, e, d, SOFFIT - 0.05, true);
  k.use(M.door); for (let u = ESC1 + 16; u < e - 3; u += 7) k.rect(f, u, HALL, u + 2.2, HALL + 3, b + 0.03);
  k.use(M.desk); k.box(f, ESC1 + 18, HALL, b + 1.5, ESC1 + 23, HALL + 1.1, b + 2.4);
  k.use(lamp(WARM, 1.4));
  for (let u = ESC1 + 5; u < e - 3; u += 10) { const [x, z] = P(u, LOBBY_IN + 3.5); k.cyl(x, z, 1.5, SOFFIT - 0.5, SOFFIT - 0.4, 16); k.cap(Array.from({ length: 16 }, (_, i) => [x + 1.5 * Math.cos(i * Math.PI / 8), z + 1.5 * Math.sin(i * Math.PI / 8)]), SOFFIT - 0.5, true); }
  k.sign(f, ESC1 + 5, 2.4, ESC1 + 13, 3.1, b + 0.05, '71 ROBINSON', '#fff0d8', 0.8);
  // Glazing and entrance portal.
  k.use(M.clear); k.rect(f, ESC1, HALL, e, SOFFIT, d);
  k.use(M.dark);
  for (let u = ESC1; u <= e; u += 3) k.box(f, u - 0.05, HALL, d, u + 0.05, SOFFIT, d + 0.1, 13);
  k.box(f, ESC1 + 5, 3.6, d, ESC1 + 13, 3.85, d + 1.6, 61);
  for (const u of [ESC1 + 5, ESC1 + 12.8]) k.box(f, u, HALL, d + 1.4, u + 0.2, 3.6, d + 1.6);
  for (const [a, c] of [[ESC1 + 0.5, ESC1 + 3.8], [ESC1 + 14.5, ESC1 + 26], [ESC1 + 30, e - 1]]) {
    k.use(M.planter); k.box(f, a, FL, d + 0.5, c, 0.95, d + 1.2);
    k.use(M.leaf); for (let u = a + 0.6; u < c - 0.3; u += 1.3) k.blob(k.p(f, u, 1.2, d + 0.85), 0.55, 0.4, 0.4, 6, 0.3);
  }
  // Downlights and spill under the colonnade.
  for (let u = 6; u < LEN - 2; u += 3) for (const v of [2.6, 4.4]) down(k, f, u, -v, SOFFIT);
  for (let v = 8; v < DEP - 2; v += 3) for (const u of [2.6, 4.4]) down(k, f, u, -v, SOFFIT);
  for (let u = 10; u < LEN; u += 9) k.light(k.p(f, u, SOFFIT - 0.6, -3.2), WARM, 0.6, 9);
  for (let v = 12; v < DEP; v += 9) k.light(k.p(f, 3.2, SOFFIT - 0.6, -v), WARM, 0.6, 9);
  k.light(k.p(f, 5, 3.6, -3), WARM, 0.9, 16, undefined, undefined, true);
  k.light(k.p(f, 20, 3.6, -2.5), WARM, 0.9, 16, undefined, undefined, true);
  k.light(k.p(f, 34, 3.6, -2.5), WARM, 0.9, 16, undefined, undefined, true);
}

/** The "71" mark on the corner glazing. */
function mark(k: Kit) {
  const c = RAD - (RAD - SKIRT_IN + 0.6) * Math.SQRT1_2, f = F(c - 1, c + 1, c + 1, c - 1), h = SOFFIT + 0.5;
  k.use(M.logo); k.box(f, -0.3, h, -0.1, 2.3, h + 2.4, 0, 61);
  k.use(M.logoInk);
  for (let i = 0; i < 3; i++) {
    const o = i * 0.28;
    k.bar(f, -0.1, h + 2.15 - o, 1.15 - o, h + 2.15 - o, 0.12, 0, 0.02);
    k.bar(f, 1.15 - o, h + 2.15 - o, 0.75 - o, h + 0.25, 0.12, 0, 0.02);
    k.bar(f, 1.95 - o * 0.9, h + 0.25, 1.95 - o * 0.9, h + 2.2 - o, 0.12, 0, 0.02);
  }
}

function skirt(k: Kit) {
  const arc = k.near ? 8 : 3, path = run(SKIRT_IN, arc);
  if (!k.near) {
    for (let i = 0; i + 1 < path.length; i++) { const f = seg(path[i], path[i + 1]); k.pane(f, 0, SOFFIT, f.len, SKIRT, 0, { room: 'lobby', tint: '#6a7470', lit: 0.8, litShare: 0.8, kelvin: 3400, cell: [6, SKIRT - SOFFIT], bars: [4, 2] }); }
    return;
  }
  const bays = run(SKIRT_IN, 6, DEP, LEN, 1.5);
  for (let i = 0; i + 1 < bays.length; i++) {
    const f = seg(bays[i], bays[i + 1]), g = Math.floor(i / 4), dim = g % 5 === 3;
    const w = { tint: '#4e6260' as const, kelvin: 3200, depth: 8, seed: 60 + g, reflect: 0.5 };
    k.pane(f, 0, SOFFIT, f.len, UP, 0, { ...w, room: 'lobby', lit: dim ? 0.3 : 0.55 });
    k.pane(f, 0, UP + 0.4, f.len, SKIRT, 0, { ...w, room: 'office-open', lit: dim ? 0.2 : 0.45, kelvin: 3600 });
    k.use(M.fin); k.box(f, -0.08, SOFFIT + 0.05, 0.02, 0.08, SKIRT - 0.1, 0.32, 45);
  }
  sweep(k, path, [[0.03, UP], [0.03, UP + 0.4]], () => M.mull, false);
  sweep(k, path, [[0, SOFFIT - 0.15], [0.4, SOFFIT - 0.15], [0.4, SOFFIT + 0.05], [0, SOFFIT + 0.05]], () => M.fin);
  mark(k);
}

function crown(k: Kit) {
  const arc = k.near ? 10 : 3, path = run(GLASS_IN, arc);
  sweep(k, path, [[0, SKIRT], [0, BASE]], () => M.dark, false);
  if (k.far) { sweep(k, path, [[0.9, SKIRT], [0.9, BASE]], () => M.band, false); return; }
  const hs = [SKIRT, SKIRT + 1.3, SKIRT + 2.6];
  hs.forEach((h, i) => {
    if (k.near) ledge(k, path, h, h + 0.5, 1.1 - i * 0.15);
    else sweep(k, path, [[0, h], [1.1, h], [1.1, h + 0.6], [0, h + 0.6]], () => M.lip, false);
  });
  if (!k.near) return;
  k.use(M.mull);
  const posts = run(GLASS_IN, 6, DEP, LEN, 1.5);
  for (let i = 0; i + 1 < posts.length; i++) if (i % 2 === 0) for (const h of hs) k.box(seg(posts[i], posts[i + 1]), -0.05, h + 0.55, 0.02, 0.05, h + 1.25, 0.35, 13);
  // Planting on the top ledge.
  k.use(M.leaf);
  const bed = run(GLASS_IN, 6, DEP, LEN, 1.6);
  for (const q of bed) { const [x, z] = P(q.u + q.nu * 0.6, q.v + q.nv * 0.6); k.blob([x, k.g + hs[2] + 0.8, z], 0.9, rnd(0.3, 0.5), 0.9, 6, 0.35); }
}

export function podium(k: Kit) {
  ground(k); lobby(k); skirt(k); crown(k);
}

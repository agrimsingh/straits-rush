// Ground floor: a covered walkway, steps up past a marble water basin, and the lobby behind clear glass.
import type { Kit } from './kit';
import { LEN, M, WARM, inner, lamp, paint } from './kit';
import { HEAD, WALK } from './podium';

const L0 = 1.0, L1 = LEN - 1.0;
const STEP = -4.2, LAND = 0.82, FRONT = -7.6, REAR = -13.5, CEIL = HEAD + 0.3;

function steps(k: Kit, a: number, b: number) {
  for (let i = 0; i < 4; i++) {
    const d = STEP - i * 0.4, h = WALK + (i + 1) * 0.15;
    k.use(M.riser); k.rect(a, h - 0.15, b, h, d);
    k.use(M.tread); k.floor(a, d - 0.4, b, d, h);
  }
}

/** Marble basin or low wall. */
function basin(k: Kit, a: number, b: number, pool: boolean) {
  const d0 = STEP - 1.7, d1 = STEP + 0.3, top = LAND + (pool ? 0.35 : 0.75);
  k.use(M.stone); k.box(a, WALK, d0, b, top, d1, 15);
  k.use(M.tread); k.floor(a, d0, b, d1, top);
  if (pool) { k.use(M.water); k.floor(a + 0.25, d0 + 0.25, b - 0.25, d1 - 0.25, top + 0.01); }
}

export function ground(k: Kit) {
  k.use(M.pave); k.floor(0, STEP, LEN, 0.6, WALK);
  k.use(M.soffit); k.floor(0, FRONT, LEN, -1.3, HEAD, true);
  k.use(k.near ? M.wall : M.stone); k.side(L0, FRONT, -1.3, -0.3, CEIL, 1); k.side(L1, FRONT, -1.3, -0.3, CEIL, -1);

  if (!k.near) {
    k.use(M.riser); k.rect(L0, WALK, L1, LAND, STEP);
    k.use(M.tread); k.floor(L0, FRONT, L1, STEP, LAND);
    k.pane(L0, LAND, L1, HEAD, FRONT, { room: 'lobby', tint: '#5a5048', lit: 0.7, kelvin: 3800, depth: 8, seed: 7, reflect: 0.3 });
    return;
  }
  k.use(M.warmLed); k.rect(L0, WALK + 0.01, L1, WALK + 0.06, STEP + 0.01); for (const [a, b] of [[6.2, 17.5], [20.5, L1]]) k.rect(a, WALK + 0.01, b, WALK + 0.06, STEP + 0.31);
  k.use(M.tread); k.floor(L0, FRONT, L1, STEP - 1.6, LAND);

  // Layout from the south end: entry steps, basin, low wall, second flight, low wall.
  steps(k, L0, 6.2); basin(k, 6.2, 12.5, true); basin(k, 12.5, 17.5, false); steps(k, 17.5, 20.5); basin(k, 20.5, L1, false);

  // Fluted wall carrying the inner name.
  k.use(M.flute); k.rect(2.2, LAND, 7.2, HEAD, FRONT + 0.4);
  k.use(M.wall); k.rect(L0, LAND, 2.2, HEAD, FRONT); k.side(7.2, FRONT, FRONT + 0.4, LAND, HEAD, 1); k.side(2.2, FRONT, FRONT + 0.4, LAND, HEAD, -1);
  k.use(M.warmLed); k.box(2.2, HEAD - 0.08, FRONT + 0.4, 7.2, HEAD, FRONT + 0.5, 33);

  // Lobby.
  const G0 = 7.2, G1 = 22.5;
  k.use(M.glass); k.rect(G0, LAND, G1, HEAD, FRONT);
  k.use(M.mull); k.back(G0, HEAD, G1, CEIL, FRONT);
  for (let s = G0; s <= G1 + 0.01; s += (G1 - G0) / 8) k.box(s - 0.025, LAND, FRONT - 0.03, s + 0.025, HEAD, FRONT + 0.03, 13);
  k.use(inner('limestone', '#cfc4b2', 0.25)); k.floor(G0, REAR, G1, FRONT, LAND);
  k.use(inner('plaster', '#d8d0c4', 0.25)); k.floor(G0, REAR, G1, FRONT, CEIL, true);
  k.side(G0, REAR, FRONT, LAND, CEIL, 1); k.side(G1, REAR, FRONT, LAND, CEIL, -1);
  k.use(inner('timber', '#5a4636', 0.15)); k.rect(G0, LAND, G1, CEIL, REAR);
  k.use(M.moss); k.rect(10, LAND, 15.5, CEIL - 0.6, REAR + 0.05);
  k.use(inner('plaster', '#d8ccb8', 0.25)); k.rect(G0, CEIL - 0.6, G1, CEIL, REAR + 0.1);
  // Stepped ceiling coves.
  for (let i = 0; i < 4; i++) {
    const d = FRONT - 1.2 - i * 1.3;
    k.use({ ...lamp(WARM, 1.2), indoor: 0.5 }); k.floor(G0 + 0.5, d - 0.12, G1 - 0.5, d, CEIL - 0.02, true);
  }
  // Reception counter.
  k.use(inner('timber', '#2e2622', 0.08)); k.box(11, LAND, REAR + 1.2, 14.5, LAND + 1.0, REAR + 1.9, 13);
  k.use(inner('marble', '#dcd8d2', 0.15)); k.box(10.9, LAND + 1.0, REAR + 1.1, 14.6, LAND + 1.1, REAR + 2.0, 29);
  // Stone columns inside.
  k.use(inner('limestone', '#d6ccbc', 0.3));
  for (const s of [9, 18]) k.box(s - 0.4, LAND, -11, s + 0.4, CEIL, -10.2, 13);
  for (const s of [10, 15, 20]) k.light(s, CEIL - 0.6, -10.5, WARM, 1.4, 10);

  // Shop unit at the north end.
  k.use(M.wall); k.rect(G1, LAND, G1 + 0.6, HEAD, FRONT);
  k.pane(G1 + 0.6, LAND, L1, HEAD, FRONT, { room: 'cafe', tint: '#4a4440', lit: 0.75, kelvin: 3600, depth: 7, seed: 12, reflect: 0.4 });
  k.use(paint('#5a2a2c')); k.rect(G1 + 0.6, HEAD - 0.6, L1, HEAD, FRONT + 0.05);

  // Downlights and fill under the soffit.
  k.use(lamp(WARM, 1.8));
  for (let s = 2.5; s < L1; s += 2.4) for (const d of [-2.6, -5.6]) k.floor(s - 0.09, d - 0.09, s + 0.09, d + 0.09, HEAD - 0.02, true);
  for (const s of [4.5, 11, 19, 25]) k.light(s, HEAD - 0.6, -6, WARM, 1.0, 8);
}

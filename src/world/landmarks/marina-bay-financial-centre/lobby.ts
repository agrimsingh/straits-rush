// Ground floors: clear glazing in front of modelled lobbies, with hung glass canopies outside.
import { rng, type MeshBuilder } from '../_kit/kit';
import { M } from './facade';
import { along, bar, cheek, deck, pane, rail, slab, type Side } from './shape';

export const LOBBY = 9;
const FLOOR = 0.14, SET = -0.5;

/** Cantilevered glass canopy hung from tie rods. */
export function glassCanopy(b: MeshBuilder, d: Side, u0: number, u1: number, y: number, reach: number) {
  const A = along(d), n = Math.max(1, Math.round((u1 - u0) / 3)), w = (u1 - u0) / n;
  for (let i = 0; i <= n; i++) {
    const u = u0 + i * w;
    b.beam(M.steel, A.at(u, y - 0.1, SET), A.at(u, y - 0.1, reach), 0.07, 0.14, true);
    if (i % 2 === 0 || i === n) b.strut(M.steel, A.at(u, y, reach - 0.6), A.at(u, y + 2.4, 0.05), 0.025, 4);
  }
  rail(b, M.steel, d, u0, u1, y - 0.2, 0.16, reach - 0.08, reach);
  for (let i = 0; i < n; i++) {
    const a = u0 + i * w + 0.03, c = a + w - 0.06;
    b.quad(M.canopyGlass, A.at(a, y, reach), A.at(c, y, reach), A.at(c, y, SET), A.at(a, y, SET));
  }
}

/** Pair of glazed doors set back in a framed portal, with pull handles. */
function doors(b: MeshBuilder, d: Side, u: number, pairs: number) {
  const w = pairs * 2.4, u0 = u - w / 2, o = SET - 0.35;
  rail(b, M.portal, d, u0 - 0.08, u0 + w + 0.08, 2.9, 0.14, o - 0.08, SET + 0.06, true);
  for (const e of [u0 - 0.04, u0 + w + 0.04]) bar(b, M.portal, d, e, 0, 2.9, 0.08, o - 0.08, SET + 0.06, true);
  for (let i = 1; i < pairs; i++) bar(b, M.mullion, d, u0 + i * 2.4, 0, 2.9, 0.08, o - 0.08, o + 0.08, true);
  for (let i = 0; i < pairs * 2; i++) {
    const a = u0 + i * 1.2, m = a + (i % 2 ? 0.18 : 1.02);
    rail(b, M.portal, d, a + 0.08, a + 1.12, FLOOR, 0.15, o - 0.04, o + 0.06, true);
    bar(b, M.portal, d, m, 0.8, 1.9, 0.04, o + 0.06, o + 0.12, true);
    if (i % 2 === 0) bar(b, M.mullion, d, a + 1.2, 0, 2.9, 0.04, o - 0.03, o + 0.04, true);
  }
  b.shade({ glow: 0.9, phase: LOBBY }, () => deck(b, M.inDark, d, u0, u0 + w, FLOOR + 0.01, SET - 2.4, SET - 0.2));
}

function room(b: MeshBuilder, d: Side, u0: number, u1: number, D: number, R5: number, entry: number, seed: number) {
  const R = rng(seed), back = SET - D, top = LOBBY - 0.3, A = along(d);
  const lit = (k: number, fn: () => void) => b.shade({ glow: k, phase: LOBBY }, fn);
  // Daylight falls off quickly with depth and dims toward the side walls.
  const fall = (x: number, _y: number, z: number) => {
    const dx = x - d.a[0], dz = z - d.a[1], t = Math.min(1, Math.max(0, (SET - (dx * d.n[0] + dz * d.n[1])) / D));
    const u = (dx * (d.b[0] - d.a[0]) + dz * (d.b[1] - d.a[1])) / d.len;
    return (1.3 - 0.85 * Math.sqrt(t)) * (0.7 + 0.3 * Math.min(1, Math.max(0, Math.min(u - u0, u1 - u)) / 2.5));
  };
  b.shade({ glow: fall, phase: LOBBY }, () => {
    const e = Math.min(2.5, (u1 - u0) / 3), cuts = [u0, u0 + e, u1 - e, u1], rows = [SET, SET - D * 0.2, SET - D * 0.5, back];
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        deck(b, M.inFloor, d, cuts[i], cuts[i + 1], FLOOR, rows[j + 1], rows[j]);
        deck(b, M.inCeil, d, cuts[i], cuts[i + 1], top, rows[j + 1], rows[j], true);
      }
      cheek(b, M.inWall, d, u0, FLOOR, top, rows[j + 1], rows[j], 1);
      cheek(b, M.inWall, d, u1, FLOOR, top, rows[j + 1], rows[j], -1);
    }
  });
  lit(0.6, () => {
    // Back wall in bays: stone, a timber lift lobby behind the entrance.
    const n = Math.max(1, Math.round((u1 - u0) / 9)), w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) {
      const a = u0 + i * w, c = a + w, mid = a + w / 2;
      // ceiling beam over each bay line
      if (i > 0) lit(0.6, () => slab(b, M.inDark, d, a - 0.2, a + 0.2, top - 0.4, top, back, SET - 0.3, { top: false, bottom: true }));
      if (Math.abs(mid - entry) < w / 2 + 0.01 && w > 5 && R5 > 2.5) {
        pane(b, M.inWall, d, a, mid - 2.2, FLOOR, top, back); pane(b, M.inWall, d, mid + 2.2, c, FLOOR, top, back);
        pane(b, M.inWall, d, mid - 2.2, mid + 2.2, 4.6, top, back);
        // stone surround standing proud of the opening
        lit(0.75, () => {
          for (const e of [-2.5, 2.5]) slab(b, M.inWall, d, mid + e - 0.3, mid + e + 0.3, FLOOR, 4.6, back, back + 0.4, { top: false });
          slab(b, M.inWall, d, mid - 2.8, mid + 2.8, 4.6, 5.2, back, back + 0.4, { top: false, bottom: true });
        });
        lit(0.7, () => {
          pane(b, M.inWood, d, mid - 2.2, mid + 2.2, FLOOR, 4.6, back - R5);
          cheek(b, M.inWood, d, mid - 2.2, FLOOR, 4.6, back - R5, back, 1); cheek(b, M.inWood, d, mid + 2.2, FLOOR, 4.6, back - R5, back, -1);
          deck(b, M.inCeil, d, mid - 2.2, mid + 2.2, 4.6, back - R5, back, true); deck(b, M.inFloor, d, mid - 2.2, mid + 2.2, FLOOR, back - R5, back);
          for (const o of R5 > 4.5 ? [-1.8, -3.8] : [-1.5]) { cheek(b, M.inMetal, d, mid - 2.17, FLOOR, 2.6, back + o - 0.6, back + o + 0.6, 1); cheek(b, M.inMetal, d, mid + 2.17, FLOOR, 2.6, back + o - 0.6, back + o + 0.6, -1); }
        });
        // security gates
        lit(0.8, () => { for (let g = -3; g <= 3; g++) slab(b, M.inMetal, d, mid + g * 1.1 - 0.1, mid + g * 1.1 + 0.1, FLOOR, 1.1, back + 2.2, back + 3.6); });
      } else {
        const wood = R() < 0.3, k = 0.5 + 0.4 * R();
        // Alternate bays bring a stone core forward, leaving deeper pockets between.
        const fwd = !wood && i % 2 === 0 && w > 5 ? D * 0.45 : 0;
        if (fwd) {
          lit(k + 0.35, () => slab(b, M.inWall, d, a + 0.6, c - 0.6, FLOOR, top, back, back + fwd, { top: false }));
          lit(0.7, () => slab(b, M.inDark, d, a + 0.6, c - 0.6, FLOOR, 0.4, back + fwd, back + fwd + 0.08));
          lit(0.35, () => pane(b, M.inWall, d, a, c, FLOOR, top, back));
        } else lit(k, () => pane(b, wood ? M.inWood : M.inWall, d, a, c, FLOOR, top, back));
        if (w > 5 && !fwd) {
          // pilaster on the bay line and a plinth along the foot of the wall
          if (i > 0) lit(0.8, () => slab(b, M.inWall, d, a - 0.45, a + 0.45, FLOOR, top, back, back + 0.7, { top: false }));
          lit(0.7, () => slab(b, M.inDark, d, a, c, FLOOR, 0.45, back, back + 0.12));
        }
        if (i % 2 === 1 && w > 5) lit(1.0, () => slab(b, M.inWall, d, a - 0.5, a + 0.5, FLOOR, top, SET - D * 0.55 - 0.5, SET - D * 0.55 + 0.5, { top: false }));
        const kind = R();
        if (!fwd) lit(0.85, () => {
          if (kind < 0.4 && w > 5) {
            // lounge seating
            slab(b, M.inSeat, d, mid - 1.3, mid + 1.3, FLOOR, 0.55, back + 2, back + 2.9);
            slab(b, M.inSeat, d, mid - 1.3, mid + 1.3, 0.55, 0.95, back + 2, back + 2.25);
            slab(b, M.inDark, d, mid - 0.7, mid + 0.7, FLOOR, 0.5, back + 3.5, back + 4.2);
            slab(b, M.inSeat, d, mid - 2.4, mid - 1.6, FLOOR, 0.55, back + 3.3, back + 4.1);
            slab(b, M.inSeat, d, mid - 2.4, mid - 2.2, 0.55, 0.95, back + 3.3, back + 4.1);
          } else if (kind < 0.7 && w > 5) {
            slab(b, M.inDesk, d, mid - 2.2, mid + 2.2, FLOOR, 1.15, back + 2.6, back + 3.4);
            slab(b, M.inDark, d, mid - 2.1, mid + 2.1, 1.15, 1.2, back + 2.55, back + 3.45);
          }
        });
      }
      // pendant lamps
      for (const s of [-0.25, 0.25]) {
        const p = A.at(mid + s * w, 0, SET - 2.5), y = 5.6 + R() * 0.8;
        lit(0.8, () => b.cylinder(M.inLamp, p[0], y, p[2], 0.16, 0.7, 8, { bottom: true }));
        b.strut(M.inDark, [p[0], y + 0.7, p[2]], [p[0], top, p[2]], 0.015, 3);
      }
    }
  });
}

/** One exposed stretch of lobby. `reach` limits the canopy outside. */
export function lobbyRun(b: MeshBuilder, d: Side, u0: number, u1: number, o: { depth: number; recess: number; reach: number; seed: number; entry?: number }) {
  const L = u1 - u0, n = Math.max(1, Math.round(L / 1.5)), w = L / n;
  const entry = o.entry ?? u0 + L / 2, pairs = L > 24 ? 2 : 1;
  const hasDoor = L > 10;
  for (let i = 0; i <= n; i++) {
    const u = u0 + i * w, inDoor = hasDoor && Math.abs(u - entry) < pairs * 1.2 + 0.1;
    // Full-height panes between slim joints.
    bar(b, M.mullion, d, u, inDoor ? 3.1 : 0, LOBBY, 0.04, SET - 0.06, SET + 0.03, true);
  }
  rail(b, M.mullion, d, u0, u1, 0, 0.2, SET - 0.06, SET + 0.05);
  rail(b, M.mullion, d, u0, u1, LOBBY - 0.25, 0.25, SET - 0.08, SET + 0.08);
  pane(b, M.clear, d, u0, u1, 0, LOBBY, SET);
  // returns to the facade line
  cheek(b, M.lobbyCol, d, u0, 0, LOBBY, SET, 0, 1); cheek(b, M.lobbyCol, d, u1, 0, LOBBY, SET, 0, -1);
  deck(b, M.soffit, d, u0, u1, LOBBY, SET, 0, true);
  if (hasDoor) doors(b, d, entry, pairs);
  room(b, d, u0, u1, o.depth, o.recess, hasDoor ? entry : -100, o.seed);
  if (o.reach > 1.5 && L > 8) glassCanopy(b, d, u0 + 0.5, u1 - 0.5, 5.4, o.reach);

  b.detail('high', (h) => {
    // glass fins behind the mullions and more furniture
    for (let i = 2; i < n; i += 2) bar(h, M.mullion, d, u0 + i * w, 0.3, LOBBY - 0.4, 0.02, SET - 0.3, SET - 0.2, true);
    h.shade({ glow: 0.9, phase: LOBBY }, () => {
      for (let u = u0 + 3; u < u1 - 3; u += 6) {
        if (Math.abs(u - entry) < 4) continue;
        const p = along(d).at(u, 0, SET - 1.6);
        h.cylinder(M.inDark, p[0], FLOOR, p[2], 0.4, 0.8, 10, { rTop: 0.5 });
        slab(h, M.inMetal, d, u + 1, u + 1.5, FLOOR, 1.3, SET - 1.4, SET - 1.1);
      }
    });
  });
}

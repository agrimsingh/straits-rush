import type { MeshBuilder, Vec2 } from '../_kit/kit';
import { along, bx, cbx, face, front, pierced, recess, run, type Hole } from './geom';
import { COWS_AT, GATE_AT, NORTH, RETURN, SOUTH, WALL_H } from './layout';
import { M } from './materials';

const T = 0.6, H = WALL_H;

/** Moulded red coping with a raised crest. */
function coping(b: MeshBuilder, x0: number, x1: number) {
  if (b.lod === 2) { run(b, M.red, x0, x1, [[0.15, H], [0.15, H + 0.3], [-0.3, H + 0.7], [-0.75, H + 0.3], [-0.75, H]], false); return; }
  const prof: Vec2[] = b.near
    ? [[0, H - 0.1], [0.05, H - 0.06], [0.05, H + 0.02], [0.1, H + 0.06], [0.1, H + 0.14], [0.16, H + 0.2], [0.16, H + 0.3], [-0.15, H + 0.66], [-0.45, H + 0.66], [-0.76, H + 0.3], [-0.76, H + 0.2], [-0.6, H + 0.05], [-0.6, H - 0.1]]
    : [[0, H - 0.1], [0.2, H + 0.25], [0.2, H + 0.36], [-0.12, H + 0.62], [-0.48, H + 0.62], [-0.8, H + 0.36], [-0.6, H - 0.1]];
  run(b, M.red, x0, x1, prof);
  bx(b, M.red, x0, H + 0.64, -0.42, x1, H + 0.7, -0.18);
}

function body(b: MeshBuilder, len: number, holes: Hole[]) {
  if (b.lod === 2) front(b, M.wall, 0, -0.5, len, H);
  else pierced(b, M.wall, 0, -1, len, H, holes);
  face(b, M.wallTall, [[0, -1, -T], [len, -1, -T], [len, H, -T], [0, H, -T]], [0, 0, -1]);
  coping(b, -0.1, len + 0.1);
}

/** Tall red niche let into the wall, framed by a projecting surround. */
function niche(b: MeshBuilder, [x0, y0, x1, y1]: Hole) {
  recess(b, M.niche, M.niche, x0, y0, x1, y1, 0.1);
  if (!b.near) return;
  const f = 0.07;
  cbx(b, M.redFine, x0 - f, y0 - f, -0.02, x0, y1 + f, 0.08, 0.015);
  cbx(b, M.redFine, x1, y0 - f, -0.02, x1 + f, y1 + f, 0.08, 0.015);
  cbx(b, M.redFine, x0 - 0.01, y1, -0.02, x1 + 0.01, y1 + f - 0.005, 0.075, 0.015, true);
  cbx(b, M.redFine, x0 - 0.01, y0 - f, -0.02, x1 + 0.01, y0, 0.1, 0.015, true);
  bx(b, M.redFine, x0 + 0.08, y0 + 0.12, -0.1, x1 - 0.08, y1 - 0.12, -0.07);
}

function serviceGate(b: MeshBuilder, x: number) {
  const w = 1.6;
  recess(b, M.trim, M.dark, x - w, 0, x + w, 2.3, 0.5);
  for (const s of [-1, 1]) cbx(b, M.trim, x + s * w, 0, -T, x + s * (w + 0.4), 3.2, 0.15);
  run(b, M.red, x - w - 0.6, x + w + 0.6, [[0.4, 3.2], [0.4, 3.35], [-0.2, 3.8], [-0.8, 3.35], [-0.8, 3.2]]);
  bx(b, M.red, x - w, 2.3, -T, x + w, 3.2, 0.1, true);
  if (b.near) {
    for (let i = x - w + 0.1; i < x + w; i += 0.16) bx(b, M.iron, i, 0.05, -0.25, i + 0.03, 2.25, -0.22);
    for (const y of [0.2, 1.1, 2.15]) bx(b, M.iron, x - w, y, -0.26, x + w, y + 0.06, -0.21);
  }
}

export function boundary(b: MeshBuilder) {
  along(b, NORTH[1], NORTH[0], (len) => {
    const holes: Hole[] = [];
    for (let x = 4.5; x < len - 2; x += 3.4) if (Math.abs(x - GATE_AT) > 3) { const j = Math.sin(x * 12.9) * 0.04, w = 0.17 + Math.sin(x * 3.1) * 0.015; holes.push([x + j - w, 0.3, x + j + w, 1.5 + j * 0.5]); }
    const all: Hole[] = b.lod === 2 ? [] : [...holes, [GATE_AT - 1.6, 0, GATE_AT + 1.6, 2.3]];
    body(b, len, all);
    if (b.lod < 2) { holes.forEach((h) => niche(b, h)); serviceGate(b, GATE_AT); }
    if (b.near) {
      bx(b, M.plaque, 1.2, 0.9, 0, 1.7, 1.8, 0.03);
      bx(b, M.board, 2.0, 1.85, 0, 3.0, 2.05, 0.03);
      for (const d of [...COWS_AT, 24]) cbx(b, M.trimFine, d - 0.8, H + 0.6, -0.6, d + 0.8, H + 0.76, 0);
    }
  });
  along(b, NORTH[2], NORTH[1], (len) => {
    body(b, len, []);
    face(b, M.wall, [[len, -1, 0], [len, -1, -T], [len, H, -T], [len, H, 0]], [1, 0, 0]);
  });
  along(b, RETURN[0], RETURN[1], (len) => body(b, len, []));
  along(b, SOUTH[1], SOUTH[0], (len) => body(b, len, []));
}

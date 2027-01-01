// Small everyday fittings around the frontage.
import type { MeshBuilder, Vec3 } from '../_kit/kit';
import { along, bx, cbx } from './geom';
import { GATE_AT, GF, GH, GW, NORTH, WALL_H, wing } from './layout';
import { M } from './materials';

export function bin(b: MeshBuilder, x: number, z: number) {
  b.lathe(M.bin, [[0.26, 0], [0.28, 0.05], [0.28, 0.85], [0.3, 0.88], [0.26, 0.98], [0.1, 1.03], [0, 1.03]], x, 0, z, 12);
  b.cylinder(M.rubber, x, 0.68, z, 0.285, 0.1, 12, { top: false });
}

/** Wall lamp in facade space. */
function wallLamp(b: MeshBuilder, x: number, y: number) {
  bx(b, M.iron, x - 0.06, y - 0.08, 0, x + 0.06, y + 0.08, 0.04);
  b.strut(M.iron, [x, y, 0.04], [x, y + 0.05, 0.3], 0.015);
  cbx(b, M.iron, x - 0.14, y, 0.22, x + 0.14, y + 0.1, 0.42, 0.02, true);
  bx(b, M.lamp, x - 0.1, y - 0.01, 0.25, x + 0.1, y, 0.39, true);
}

function camera(b: MeshBuilder, x: number, y: number, z: number) {
  b.strut(M.pipe, [x, y, z], [x, y, z + 0.15], 0.015);
  b.save().translate(x, y, z + 0.15).rotateX(0.35);
  bx(b, M.pipe, -0.05, -0.04, 0, 0.05, 0.05, 0.22, true);
  bx(b, M.dark, -0.03, -0.025, 0.22, 0.03, 0.03, 0.23);
  b.restore();
}

function downpipe(b: MeshBuilder, x: number, top: number) {
  b.tube(M.pipe, [[x, top, 0.02], [x, top - 0.15, 0.08], [x, 0.15, 0.08], [x, 0.05, 0.16]], 0.05, { radial: 6, caps: false });
  for (let y = 0.6; y < top - 0.3; y += 1) bx(b, M.iron, x - 0.07, y, 0, x + 0.07, y + 0.03, 0.14);
}

function vent(b: MeshBuilder, x: number, y: number) {
  cbx(b, M.trimFine, x - 0.35, y, 0, x + 0.35, y + 0.4, 0.04, 0.015);
  for (let i = 0; i < 5; i++) bx(b, M.iron, x - 0.28, y + 0.06 + i * 0.06, 0.04, x + 0.28, y + 0.09 + i * 0.06, 0.06);
}

function bicycle(b: MeshBuilder, x: number, z: number, yaw: number) {
  b.at(x, 0, z, yaw, () => {
    b.rotateX(-0.12);
    for (const w of [-0.52, 0.52]) b.tube(M.rubber, Array.from({ length: 15 }, (_, i): Vec3 => [w + Math.cos((i / 14) * Math.PI * 2) * 0.32, 0.34 + Math.sin((i / 14) * Math.PI * 2) * 0.32, 0]), 0.02, { radial: 4, caps: false });
    const pts: [Vec3, Vec3][] = [[[-0.52, 0.34, 0], [-0.05, 0.32, 0]], [[-0.05, 0.32, 0], [-0.2, 0.8, 0]], [[-0.52, 0.34, 0], [-0.2, 0.78, 0]], [[-0.2, 0.78, 0], [0.35, 0.8, 0]], [[-0.05, 0.32, 0], [0.37, 0.72, 0]], [[0.52, 0.34, 0], [0.32, 0.98, 0]], [[0.32, 0.98, -0.25], [0.32, 0.98, 0.25]]];
    for (const [p, q] of pts) b.strut(M.iron, p, q, 0.015);
    bx(b, M.rubber, -0.32, 0.84, -0.06, -0.1, 0.89, 0.06, true);
  });
}

export function fixtures(b: MeshBuilder) {
  if (!b.near) return;
  // bins and a bicycle beside the gate
  bin(b, 6.7, 3.2);
  bin(b, -7.2, -0.9);
  bicycle(b, 4.7, 0.75, 0.05);
  // shoes left on the rack
  for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) {
    if (b.rand() < 0.4) continue;
    const x = 4.0 + k * 0.29 + b.rand() * 0.05, s = b.rand() < 0.6 ? M.rubber : M.accent[Math.floor(b.rand() * 4)];
    for (const o of [-0.05, 0.05]) b.block(s, x + o, 0.18 + i * 0.28, 0.3, 0.08, 0.06, 0.24, { rotY: (b.rand() - 0.5) * 0.3 });
  }
  // floodlights and a camera on the gateway
  for (const s of [-1, 1]) {
    b.block(M.iron, s * 1.3, GH, GF + 0.12, 0.25, 0.12, 0.15);
  }
  b.at(GW, 0, -0.2, Math.PI / 2, () => camera(b, 0, 2.6, 0));

  along(b, NORTH[1], NORTH[0], (len) => {
    // loose cables draped over the coping
    for (let k = 0; k < 2; k++) for (let x = 0.5 + k; x < len - 6; ) {
      const span = 4 + b.rand() * 3, sag = 0.1 + b.rand() * 0.18;
      b.tube(M.cable, Array.from({ length: 8 }, (_, i): Vec3 => { const t = i / 7; return [x + t * span, WALL_H + 0.4 - k * 0.04 - Math.sin(t * Math.PI) * sag, 0.19 + k * 0.025]; }), 0.012, { radial: 3, caps: false });
      x += span;
    }
    for (const x of [24, GATE_AT - 2.6]) wallLamp(b, x, 2.05);
    camera(b, 2.6, 2.0, 0);
  });

  along(b, wing(27.9, 0.3), wing(0, 0.3), (len) => {
    for (const x of [0.6, 9.4, 24.5]) downpipe(b, x, 3.0);
    vent(b, 6.8, 2.2);
    wallLamp(b, 22.2, 2.6);
    camera(b, len - 1, 2.7, 0);
    cbx(b, M.board, 22.6, 1.2, 0, 23.6, 1.9, 0.04, 0.01);
    for (let i = 0; i < 4; i++) bx(b, M.iron, 22.7, 1.35 + i * 0.12, 0.04, 23.5 - (i % 2) * 0.2, 1.39 + i * 0.12, 0.045);
    bin(b, 19.2, 0.5);
  });
  // junction boxes and conduit at the Temple Street corner
  along(b, wing(28.3, 65.6), wing(27.9, 0.3), (len) => {
    downpipe(b, len - 2.4, 3.0);
    b.strut(M.pipe, [len - 2.4, 3.6, 0.1], [len - 2.4, 4.0, 0.1], 0.03);
    for (const [x, y, w, h] of [[3.3, 3.9, 0.4, 0.45], [2.85, 3.75, 0.25, 0.3], [2.5, 3.75, 0.25, 0.25], [1.6, 3.85, 0.5, 0.4]]) cbx(b, M.pipe, len - x, y, 0.05, len - x + w, y + h, 0.18, 0.015, true);
    bx(b, M.board, len - 4.7, 3.75, 0.05, len - 3.5, 4.0, 0.07);
  });
}

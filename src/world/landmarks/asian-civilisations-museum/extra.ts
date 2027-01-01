// Richer LOD0 detail for the high and ultra tiers, kept outside the baked mesh.
import { onFace } from './facade';
import { archivolt, bx, cb, front, mould, type G } from './geo';
import { M } from './look';
import { hash, ISLAND, POSTS, SKY, SKYLIGHTS, TOWER_FACES, WING, Y, type Face } from './plan';
import { ELEVS, sillOf, type Elev } from './schedule';
import { BEDS } from './site';
import { BAR, TABLES } from './wings';

const lit = (b: G, f: Face, k: number, fn: () => void) => onFace(b, f, () => b.shade({ glow: k, phase: (x) => x / f.pitch }, fn));

function dentils(b: G, f: Face, y: number) {
  for (let x = 0.1; x < f.L - 0.1; x += 0.24) bx(b, M.bit, x, x + 0.12, y - 0.36, y - 0.22, 0, 0.1, 'flrb');
}

/** Second order of mouldings, consoles and keystones. */
function trim(b: G, e: Elev) {
  const { f } = e;
  lit(b, f, e.light, () => {
    // the entrance front keeps a clear frieze for its lettering
    if (!e.sign) dentils(b, f, Y.soffit);
    if (!e.sign) mould(b, M.bit, 0, f.L, [[0, Y.cap + 0.2], [0.05, Y.cap + 0.22], [0.05, Y.cap + 0.3], [0, Y.cap + 0.32]], f.out0 ? 1 : -1, f.out1 ? 1 : -1);
    for (const q of e.bays) {
      const x0 = q.c - q.w / 2, x1 = q.c + q.w / 2;
      if (f.pitch >= 2.6) {
        for (const x of [x0 - 0.12, x1 + 0.12]) {
          bx(b, M.bit, x - 0.07, x + 0.07, Y.win1 + 0.1, Y.win1 + 0.42, 0.08, 0.2, 'flrb');
          bx(b, M.bit, x - 0.05, x + 0.05, Y.win1 - 0.2, Y.win1 + 0.1, 0.06, 0.14, 'flrb');
          bx(b, M.bit, x - 0.06, x + 0.06, Y.top0 - 0.4, Y.top0 - 0.16, 0, 0.1, 'flrb');
        }
        for (const [y, y1, i] of [[Y.win0, Y.win1, 0], [Y.top0, Y.top1, (q.w - q.tw) / 2]]) {
          bx(b, M.bit, x0 + i - 0.07, x0 + i, y, y1, 0.06, 0.1, 'flr'); bx(b, M.bit, x1 - i, x1 - i + 0.07, y, y1, 0.06, 0.1, 'flr');
        }
        mould(b, M.bit, q.c - q.tw / 2 - 0.25, q.c + q.tw / 2 + 0.25, [[0, Y.top1 + 0.2], [0.12, Y.top1 + 0.22], [0.2, Y.top1 + 0.3], [0.2, Y.top1 + 0.36], [0, Y.top1 + 0.4]], 0, 0, true);
        // eared architraves and a dentilled hood
        for (const [a, c] of [[x0 - 0.3, x0 - 0.2], [x1 + 0.2, x1 + 0.3]]) bx(b, M.bit, a, c, Y.win1 - 0.45, Y.win1 + 0.4, 0, 0.06, 'flrb');
        for (let x = x0 - 0.15; x < x1 + 0.15; x += 0.16) bx(b, M.bit, x, x + 0.08, Y.win1 + 0.32, Y.win1 + 0.42, 0.08, 0.15, 'flrb');
        // inner sash stiles
        const leaves = q.wide ? 4 : 2;
        for (let i = 0; i < leaves; i++) {
          const a = x0 + (q.w * i) / leaves + 0.08, c = x0 + (q.w * (i + 1)) / leaves - 0.08, g = Y.win0 + 1.21;
          bx(b, M.frame, a, a + 0.05, g, Y.win1 - 0.08, -0.26, -0.22, 'fr'); bx(b, M.frame, c - 0.05, c, g, Y.win1 - 0.08, -0.26, -0.22, 'fl');
        }
      }
      if (q.ground === 'arch' || q.ground === 'door' || q.ground === 'loggia') {
        archivolt(b, M.baseTrim, q.c, q.spring, q.rx + 0.18, q.ry + 0.18, 0.1, 0.07, 0.04, 14);
        archivolt(b, M.baseTrim, q.c, q.spring, q.rx, q.ry, 0.06, 0.07, 0.03, 14);
        bx(b, M.baseTrim, q.c - 0.13, q.c + 0.13, q.spring + q.ry - 0.04, q.spring + q.ry + 0.36, 0, 0.16, 'flrtb');
        bx(b, M.baseTrim, q.c - 0.17, q.c + 0.17, q.spring + q.ry + 0.3, q.spring + q.ry + 0.4, 0, 0.2, 'flrtb');
        if (q.ground !== 'loggia') for (const s of [-1, 1]) {
          // jambs and imposts
          const x = q.c + s * q.rx, lo = sillOf(q);
          const [a, c] = s < 0 ? [x - 0.22, x] : [x, x + 0.22];
          bx(b, M.baseTrim, a, c, lo, q.spring - 0.2, 0, 0.05, 'flr');
          bx(b, M.baseTrim, a - 0.05, c + 0.05, q.spring - 0.2, q.spring, 0, 0.13, 'flrtb');
        }
      }
    }
    // framed panels on the pilaster pedestals and a necking band
    for (let k = 1; k < f.bays; k++) {
      const x = k * f.pitch, y = Y.ledge + 0.5;
      bx(b, M.bit, x - 0.3, x + 0.3, y, y + 0.06, 0.26, 0.29, 'ftb'); bx(b, M.bit, x - 0.3, x + 0.3, y + 0.6, y + 0.66, 0.26, 0.29, 'ftb');
      for (const s of [-0.3, 0.24]) bx(b, M.bit, x + s, x + s + 0.06, y + 0.06, y + 0.6, 0.26, 0.29, 'flr');
      bx(b, M.bit, x - 0.42, x + 0.42, Y.cap - 0.7, Y.cap - 0.64, 0, 0.18, 'flrtb');
      // panelled shaft and a stepped capital
      for (const s of [-0.28, 0.22]) bx(b, M.bit, x + s, x + s + 0.06, Y.ledge + 1.9, Y.cap - 0.95, 0.16, 0.19, 'flrtb');
      for (const y of [Y.ledge + 1.9, Y.cap - 1.01]) bx(b, M.bit, x - 0.22, x + 0.22, y, y + 0.06, 0.16, 0.19, 'ftb');
      bx(b, M.bit, x - 0.46, x + 0.46, Y.cap - 0.36, Y.cap - 0.3, 0, 0.24, 'flrb');
      bx(b, M.bit, x - 0.54, x + 0.54, Y.cap - 0.16, Y.cap - 0.1, 0, 0.31, 'flrb');
    }
  });
}

/** Modelled louvre blades, fanlight rings and furnished rooms. */
function fine(b: G, e: Elev) {
  const { f } = e;
  lit(b, f, e.light, () => {
    for (const q of e.bays) {
      if (q.ground !== 'arch' && q.ground !== 'door') continue;
      const y0 = sillOf(q), louv = q.ground === 'door' ? 0.5 : 0.9;
      for (let y = y0 + 0.1; y < y0 + louv - 0.1; y += 0.065) b.quad(M.frame, [q.c - q.rx + 0.08, y, -0.27], [q.c + q.rx - 0.08, y, -0.27], [q.c + q.rx - 0.08, y + 0.04, -0.298], [q.c - q.rx + 0.08, y + 0.04, -0.298]);
      archivolt(b, M.frame, q.c, q.spring, q.rx * 0.4, q.ry * 0.4, 0.04, -0.32, 0.04, 8);
      archivolt(b, M.frame, q.c, q.spring, q.rx - 0.07, q.ry - 0.07, 0.07, -0.32, 0.06, 12);
      if (f.pitch >= 2.6) for (let y = Y.win0 + 0.1; y < Y.win0 + 1.05; y += 0.065) b.quad(M.frame, [q.c - q.w / 2 + 0.08, y, -0.21], [q.c + q.w / 2 - 0.08, y, -0.21], [q.c + q.w / 2 - 0.08, y + 0.04, -0.238], [q.c - q.w / 2 + 0.08, y + 0.04, -0.238]);
      if (!q.room) continue;
      const fl = Math.max(0.15, y0 - 0.6), z = -0.32;
      b.shade({ ao: 0.7, glow: q.litG > 0.1 ? q.litG : 0.06, phase: 0.5 }, () => {
        for (let i = 0; i < 4; i++) b.lathe(i % 2 ? M.inCase : M.inJade, [[0.06, 0], [0.1, 0.12], [0.05, 0.24], [0.06, 0.28]], q.c + 0.55 + i * 0.23, fl + 0.85, z - 3, 8);
        cb(b, M.inWood, q.c + 0.9, fl + 1.3, z - 3.2, 1.1, 0.05, 0.3, 'ftb');
        cb(b, M.inDark, q.c, 5.2, z - 1.6, 2.4, 0.06, 0.06, 'fb');
        for (const s of [-0.8, 0, 0.8]) b.cylinder(M.down, q.c + s, 5.05, z - 1.6, 0.05, 0.15, 6, { bottom: true, top: false });
        cb(b, M.inDark, q.c - 0.5, fl, z - 1.8, 0.74, 0.08, 0.74, 'flrk');
      });
    }
  });
}

const F = Y.terrace, C = Y.canopy;

function high(b: G) {
  for (const e of ELEVS) if (e.f.rank === 2) trim(b, e);
  for (const f of TOWER_FACES) if (f.rank === 2) lit(b, f, 0.8, () => dentils(b, f, Y.upSoffit + 0.05));
  b.shade({ ao: 0.8, glow: 0.6, phase: 0.85 }, () => {
    for (const y of [1.66, 2.26, 2.86]) for (let x = BAR.x0 + 0.3; x < BAR.x1 - 0.2; x += 0.28) b.cylinder(hash(x * 7 + y) < 0.5 ? M.inJade : M.inGold, x, F + y, BAR.z - 3, 0.05, 0.22 + 0.12 * hash(x + y), 5);
    for (let x = BAR.x0 + 0.6; x < BAR.x1; x += 2) b.cylinder(M.pendant, x, F + 2.8, BAR.z, 0.15, 0.3, 8, { bottom: true, top: false });
    // shelving along the back wall and a host stand by the door
    for (let x = -13; x < -8; x += 2.6) {
      for (const y of [1.2, 1.8, 2.4, 3.0]) {
        cb(b, M.inWood, x, F + y, WING.notch + 0.35, 2.2, 0.05, 0.4, 'ftb');
        for (let i = 0; i < 6; i++) b.cylinder(i % 3 ? M.inCase : M.inGold, x - 0.9 + i * 0.36, F + y + 0.05, WING.notch + 0.35, 0.1, 0.2 + 0.2 * hash(i + y + x), 6);
      }
    }
    cb(b, M.inWood, -12, F, WING.glass - 1.2, 1.0, 1.1, 0.5);
    // lighting tracks between the skylight rows
    for (const x of [SKY.x - SKY.dx / 2, SKY.x + SKY.dx / 2, SKY.x + SKY.dx * 1.5, SKY.x + SKY.dx * 2.5]) {
      bx(b, M.inDark, x - 0.05, x + 0.05, C - 0.3, C - 0.24, ISLAND.z0 + 1, ISLAND.z1 - 1, 'lrb');
      for (let z = ISLAND.z0 + 2; z < ISLAND.z1 - 1; z += 2) b.cylinder(M.down, x, C - 0.45, z, 0.06, 0.15, 6, { bottom: true, top: false });
    }
    for (const [x, z] of SKYLIGHTS) b.lathe(M.inCase, [[SKY.r + 0.12, 0], [SKY.r + 0.02, -0.05], [SKY.r, -0.03]], x, C - 0.1, z, 16);
  });
  b.shade({ glow: -0.2 }, () => {
    for (const x of POSTS) cb(b, M.post, x, F, WING.front - 0.19, 0.32, 0.1, 0.32);
    bx(b, M.railCap, WING.c0 + 0.25, WING.c1 - 0.25, C + WING.slab, C + WING.slab + 0.12, WING.front - 0.36, WING.front - 0.24, 'ftk');
  });
  b.shade({ glow: -0.04 }, () => {
    for (const [r, h] of BEDS) {
      bx(b, M.kerb, r.x0 - 0.05, r.x1 + 0.05, h - 0.06, h + 0.04, r.z1 - 0.2, r.z1 + 0.05, 'flrkt');
      bx(b, M.kerb, r.x0 - 0.05, r.x1 + 0.05, h - 0.06, h + 0.04, r.z0 - 0.05, r.z0 + 0.2, 'flrkt');
      bx(b, M.kerb, r.x0 - 0.05, r.x0 + 0.2, h - 0.06, h + 0.04, r.z0 + 0.2, r.z1 - 0.2, 'lrt');
      bx(b, M.kerb, r.x1 - 0.2, r.x1 + 0.05, h - 0.06, h + 0.04, r.z0 + 0.2, r.z1 - 0.2, 'lrt');
    }
  });
}

function ultra(b: G) {
  for (const e of ELEVS) {
    if (e.f.rank === 1) trim(b, e);
    if (e.f.rank === 2) fine(b, e);
  }
  // Table settings and half-drawn blinds in the restaurant.
  b.shade({ ao: 0.8, glow: 0.7, phase: 0.8 }, () => {
    const set = (x: number, z: number) => {
      for (const [dx, dz] of [[-0.35, 0], [0.35, 0], [0, -0.35], [0, 0.35]]) {
        b.cylinder(M.inCase, x + dx, F + 0.78, z + dz, 0.13, 0.02, 8);
        b.cylinder(M.inGold, x + dx * 0.6 + 0.1, F + 0.78, z + dz * 0.6 + 0.1, 0.035, 0.14, 5);
      }
      b.cylinder(M.pendant, x, F + 0.78, z, 0.04, 0.1, 6);
    };
    for (const [x, z] of TABLES) set(x, z);
    for (let x = WING.core + 0.1; x < 3; x += 1.6) if (hash(x) < 0.4) front(b, M.inBlind, x, x + 1.5, C - 0.8 - hash(x * 3), C - 0.1, WING.glass - 0.15);
  });
}

export function extraDetail(b: G) {
  b.detail('high', high);
  b.detail('ultra', ultra);
}

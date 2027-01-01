// Richer LOD0 detail for the high and ultra tiers, kept outside the baked mesh.
import { archivolt, bx, cb, front, type G } from './geo';
import { bayX, CLEAR, onElev, roomSeed } from './hotel';
import { M } from './look';
import { ARCADES } from './pier';
import { DECK, ELEVS, H, hash, LINK, LINK_Y, lvl, P, PIER, PZ, RY } from './plan';
import { onFace } from './props';

function high(b: G) {
  for (const a of ARCADES) onFace(b, a, () => b.shade({ glow: a.light, phase: (x) => x / a.pitch }, () => {
    for (let i = 0; i < a.bays; i++) {
      const cx = (i + 0.5) * a.pitch;
      archivolt(b, M.bit, cx, P.spring, a.rx + 0.26, P.rise + 0.26, 0.08, 0, 0.03, 16);
      // modelled flutes on the parapet
      for (let x = i * a.pitch + 0.35; x < (i + 1) * a.pitch - 0.3; x += 0.24) bx(b, M.greyBit, x, x + 0.1, P.wall + 0.24, P.wall + 0.56, P.over, P.over + 0.03, 'flr');
    }
    for (let i = 1; i < a.bays; i++) {
      const x = i * a.pitch;
      bx(b, M.greyBit, x - 0.18, x + 0.18, P.wall - 1.85, P.wall - 1.7, 0, 0.2, 'flrtb');
      for (const s of [-0.4, 0.4]) bx(b, M.bit, x + s - 0.05, x + s + 0.05, DECK + 0.4, P.spring, 0, 0.04, 'flr');
    }
  }));
  for (const e of ELEVS) if (e.lower !== 'core') onElev(b, e, () => {
    for (let l = Math.max(1, e.first); l < H.levels; l++) {
      const y = lvl(l);
      // rail stanchions and a drip edge
      for (let x = e.s0; x <= e.s1; x += e.pitch / 3) cb(b, M.steel, x, y, -0.1, 0.04, 1.08, 0.04, 'flr');
      bx(b, M.frame, e.s0, e.s1, y - H.slab - 0.03, y - H.slab, -0.1, 0, 'fb');
    }
  });
  for (let i = 0; i <= 12; i++) { const z = LINK.z0 + ((LINK.z1 - LINK.z0) * i) / 12; bx(b, M.mullion, LINK.x0 + 3, LINK.x1, LINK_Y, LINK_Y + 0.08, z - 0.05, z + 0.05, 'fkt'); }
}

function ultra(b: G) {
  // cushions and side tables on the balconies
  for (const e of ELEVS) if (e.lower !== 'core') onElev(b, e, () => b.shade({ ao: 0.8, glow: -0.03 }, () => {
    for (let l = 1; l < H.levels; l++) if (l >= e.first) for (let i = 0; i < e.bays; i++) {
      const x = bayX(e, i), y = lvl(l), s = roomSeed(e, i, l);
      if (s < 0.5) cb(b, M.pot, x + e.pitch - 0.8, y, -H.depth + 0.3, 0.35, 0.45, 0.35);
      else cb(b, M.rattan, x + 0.8, y, -0.5, 0.4, 0.4, 0.4);
      bx(b, M.steel, x + 1.3, x + 1.34, y + 0.9, y + 1.3, -H.depth + 0.08, -H.depth + 0.12, 'flr');
    }
  }));
  // table settings in the pier hall and drapes along the glazing
  b.shade({ glow: 1, phase: 0.3 }, () => {
    const pitch = ARCADES[0].pitch;
    for (let i = 4; i < 9; i++) for (const s of [-1, 1]) {
      const x = PIER.x0 + (i + 0.5) * pitch - 1.2, z = PZ + s * 5.5;
      for (const [dx, dz] of [[-0.25, 0], [0.25, 0], [0, -0.25], [0, 0.25]]) b.cylinder(M.inCloth, x + dx, DECK + 0.75, z + dz, 0.12, 0.02, 8);
      b.cylinder(M.pendant, x, DECK + 0.75, z, 0.04, 0.1, 6);
    }
    for (let i = 1; i < 9; i++) for (const s of [-1, 1]) if (hash(i * s) < 0.6) cb(b, M.inDrape, PIER.x0 + i * pitch, DECK, PZ + s * (15 - P.aisle - 0.2), 1.0, P.wall - 0.3, 0.15, 'flrk');
  });
  // rolled towels on the pool loungers
  for (let i = 0; i < 10; i++) if (hash(i * 5) < 0.6) cb(b, M.blind, -5.5 + i * 2.4 + (hash(i) - 0.5) * 0.3, RY + 0.36, 51.8, 0.4, 0.1, 0.25);
  front(b, M.steel, -7, 18, RY + 0.12, RY + 0.16, 49.49);
}

export function extraDetail(b: G) {
  b.detail('high', high);
  b.detail('ultra', ultra);
}

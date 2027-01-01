// Surface classes that pick the close-range detail drawn by the runtime shader.
export const KIND = { plain: 0, glass: 1, dome: 2, leaf: 3, stone: 4, hotel: 5, smooth: 6, metal: 7, show: 8, roof: 9 };

export function kindOf(s, m) {
  const sp = s?.spec;
  if (!sp) return (m?.metalness ?? 0) > 0.5 ? KIND.metal : KIND.plain;
  const p = sp.pattern ?? 'plain';
  if (p === 'foliage') return KIND.leaf;
  if (p === 'curtain' || p === 'trigrid') return KIND.glass;
  if (p === 'windows') return KIND.plain;
  if (p === 'stone' || p === 'concrete' || p === 'tiles' || p === 'panels') return KIND.stone;
  if (p === 'roof') return KIND.roof;
  if (p === 'brushed' || p === 'fins' || p === 'louvres') return KIND.metal;
  if ((sp.metalness ?? 0) >= 0.4 && (sp.roughness ?? 1) < 0.3) return KIND.glass;
  if ((sp.metalness ?? 0) >= 0.5) return KIND.metal;
  if (sp.scan === 'cast-stone' || sp.scan === 'granite' || sp.scan === 'concrete' || sp.scan === 'paving') return KIND.stone;
  return KIND.plain;
}

/** Coarse voxel vote of surface classes. */
export class KindField {
  constructor(G, cell) {
    this.cell = cell; this.map = new Map();
    const S = G.S;
    for (let t = 0; t < G.T.length; t++) {
      const o = t * 9;
      const ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2], vx = S[o + 6] - S[o], vy = S[o + 7] - S[o + 1], vz = S[o + 8] - S[o + 2];
      const a = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      const n = Math.min(8, Math.max(1, Math.ceil(Math.sqrt(a * 2) / cell)));
      for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
        const p = (i + 0.33) / n, q = (j + 0.33) / n;
        const k = this.key(S[o] + ux * p + vx * q, S[o + 1] + uy * p + vy * q, S[o + 2] + uz * p + vz * q);
        let v = this.map.get(k); if (!v) this.map.set(k, (v = new Float32Array(10)));
        v[G.T[t] - 1] += a / (n * n) + 1e-4;
      }
    }
  }
  key(x, y, z) { const c = this.cell; return (Math.floor(x / c) + 4096) * 67108864 + (Math.floor(y / c) + 4096) * 8192 + (Math.floor(z / c) + 4096); }
  at(x, y, z) {
    const v = this.map.get(this.key(x, y, z));
    if (!v) return 0;
    let b = 0; for (let i = 1; i < 10; i++) if (v[i] > v[b]) b = i;
    return b;
  }
}

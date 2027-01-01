// Geometry helpers for the phone landmark baker: extraction, welding, simplification, projection charts.

/**
 * Triangle soup of every visible mesh under `root` in world space.
 * keep(o, mat) returns 0 to skip, a tag, or (surface, info) => tag per triangle.
 */
export function extract(THREE, root, keep, surfaceAt) {
  root.updateWorldMatrix(true, true);
  const chunks = [], tags = []; let total = 0;
  const M = new THREE.Matrix4(), I = new THREE.Matrix4(), v = new THREE.Vector3();
  const walk = (o) => {
    if (!o.visible || o.userData.lmProxy) return;
    if (o.isMesh && o.geometry?.attributes.position) {
      const g = o.geometry, P = g.attributes.position, info = g.attributes.lmInfo;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const idx = g.index;
      const count = idx ? idx.count : P.count;
      const r = o.userData.lmRange;
      let s0 = g.drawRange.start, s1 = Math.min(count, s0 + g.drawRange.count);
      if (r) { if (!r.near) { s0 = s1 = 0; } else { s0 = r.near[0]; s1 = Math.min(count, r.near[0] + r.near[1]); } }
      const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }];
      const n = o.isInstancedMesh ? o.count : 1;
      for (const gr of groups) {
        const mat = mats[gr.materialIndex] ?? mats[0];
        const tag = mat ? keep(o, mat) : 0;
        if (!tag) continue;
        const a = Math.max(s0, gr.start), b = Math.min(s1, gr.start + gr.count);
        const nt = Math.max(0, Math.floor((b - a) / 3));
        if (!nt) continue;
        const out = new Float32Array(nt * 9 * n), tg = new Uint8Array(nt * n);
        let w = 0, q = 0;
        for (let k = 0; k < n; k++) {
          M.copy(o.matrixWorld);
          if (o.isInstancedMesh) { o.getMatrixAt(k, I); M.multiply(I); }
          const flip = (M.determinant() < 0) !== (mat.side === THREE.BackSide);
          for (let t = 0; t < nt; t++) {
            let tt = tag;
            if (typeof tag === 'function') {
              const j = idx ? idx.getX(a + t * 3) : a + t * 3;
              tt = info ? tag(surfaceAt(info.getX(j)), info.getY(j), info.getZ(j)) : tag(null, 0, 0);
              if (!tt) continue;
            }
            tg[q++] = tt === true ? 1 : tt;
            for (let c = 0; c < 3; c++) {
              const cc = flip ? 2 - c : c, j = a + t * 3 + cc;
              v.fromBufferAttribute(P, idx ? idx.getX(j) : j).applyMatrix4(M);
              out[w++] = v.x; out[w++] = v.y; out[w++] = v.z;
            }
          }
        }
        chunks.push(out.subarray(0, w)); tags.push(tg.subarray(0, q)); total += w;
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  const S = new Float32Array(total), T = new Uint8Array(total / 9); let o = 0;
  chunks.forEach((c, i) => { S.set(c, o); T.set(tags[i], o / 9); o += c.length; });
  return { S, T };
}

export function filterSoup(g, keep) {
  const n = g.T.length, m = new Uint8Array(n); let k = 0;
  for (let t = 0; t < n; t++) if (keep(t)) { m[t] = 1; k++; }
  const S = new Float32Array(k * 9), T = new Uint8Array(k); let w = 0;
  for (let t = 0; t < n; t++) if (m[t]) { S.set(g.S.subarray(t * 9, t * 9 + 9), w * 9); T[w++] = g.T[t]; }
  return { S, T };
}

export function bounds(P) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const x = P[i + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
  return { lo, hi };
}

/** Weld a soup on a grid of `q` metres. */
export function weld(S, q = 0.01) {
  const n = S.length / 3, map = new Map(), pos = [], idx = new Uint32Array(n), src = new Uint32Array(n / 3);
  let w = 0;
  const tri = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = S[i * 3], y = S[i * 3 + 1], z = S[i * 3 + 2];
    const key = Math.round(x / q) + ',' + Math.round(y / q) + ',' + Math.round(z / q);
    let id = map.get(key);
    if (id === undefined) { id = pos.length / 3; map.set(key, id); pos.push(x, y, z); }
    tri[i % 3] = id;
    if (i % 3 === 2 && tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2]) { src[w / 3] = (i / 3) | 0; idx[w++] = tri[0]; idx[w++] = tri[1]; idx[w++] = tri[2]; }
  }
  return { pos: Float32Array.from(pos), idx: idx.slice(0, w), src: src.slice(0, w / 3) };
}

export function toSoup(m) {
  const out = new Float32Array(m.idx.length * 3);
  for (let i = 0; i < m.idx.length; i++) { const j = m.idx[i] * 3; out[i * 3] = m.pos[j]; out[i * 3 + 1] = m.pos[j + 1]; out[i * 3 + 2] = m.pos[j + 2]; }
  return out;
}

export function simplify(MS, m, target, o = {}) {
  const have = m.idx.length / 3;
  if (have <= target) return { ...m, err: 0, how: 'none' };
  const want = Math.floor(target) * 3;
  const simp = (i, p, t, e, f) => (i.length <= t ? [i, 0] : MS.simplify(i, p, 3, t, e, f));
  const flags = o.prune === false ? [] : ['Prune'];
  let [idx, err] = simp(m.idx, m.pos, want, o.maxErr ?? 0.05, flags);
  let how = 'qem';
  if (idx.length > want * 1.25) {
    const scale = MS.getScale(m.pos, 3);
    // Merge nearby vertices more coarsely and try again before giving up topology.
    let q = scale / 600;
    let best = { pos: m.pos, idx, err };
    for (let k = 0; k < 4 && best.idx.length > want * 1.25; k++, q *= 1.8) {
      const w = weld(toSoup({ pos: best.pos, idx: best.idx }), q);
      const [i2, e2] = simp(w.idx, w.pos, want, 0.1, ['Prune']);
      best = { pos: w.pos, idx: i2, err: Math.max(e2, q / scale) };
    }
    if (best.idx.length > want * 1.4) {
      const [i3, e3] = MS.simplifySloppy(best.idx, best.pos, 3, null, want, 0.2);
      if (i3.length > 30) best = { pos: best.pos, idx: i3, err: e3 };
    }
    return { ...best, how: 'coarse' };
  }
  return { pos: m.pos, idx, err, how };
}

/** Per-triangle unit normal and area. */
export function faceInfo(S) {
  const n = S.length / 9, N = new Float32Array(n * 3), A = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2];
    const vx = S[o + 6] - S[o], vy = S[o + 7] - S[o + 1], vz = S[o + 8] - S[o + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1e-12;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l; A[t] = l / 2;
  }
  return { N, A };
}

/** Dominant wall orientation in radians, modulo 90 degrees. */
export function dominantAngle(N, A) {
  const B = 90, h = new Float64Array(B);
  for (let t = 0; t < A.length; t++) {
    if (Math.abs(N[t * 3 + 1]) > 0.3) continue;
    let a = Math.atan2(N[t * 3 + 2], N[t * 3]);
    a = ((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    h[Math.floor((a / (Math.PI / 2)) * B) % B] += A[t];
  }
  let best = 0, bv = -1;
  for (let i = 0; i < B; i++) { let s = 0; for (let k = -2; k <= 2; k++) s += h[(i + k + B) % B]; if (s > bv) { bv = s; best = i; } }
  return ((best + 0.5) / B) * (Math.PI / 2);
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Projection frame looking back along `d` (d points from the surface to the camera). */
export function frame(d, bias = 1) {
  d = norm(d);
  const up = Math.abs(d[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0];
  const r = norm(cross(up, d)), u = cross(d, r);
  return { d, r, u, bias };
}

export function directions(angle, nSide = 8, tilt = 0, diag = 0.92) {
  const out = [];
  for (let i = 0; i < nSide; i++) {
    const a = angle + (i / nSide) * Math.PI * 2;
    out.push(frame([Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)], i % 2 ? diag : 1));
  }
  const top = frame([0, 1, 0]);
  // Align the plan views with the walls.
  const r = [Math.cos(angle), 0, Math.sin(angle)];
  top.r = r; top.u = cross(top.d, r);
  const bot = frame([0, -1, 0]); bot.r = r; bot.u = cross(bot.d, r);
  out.push(top, bot);
  return out;
}

/** Skyline bottom-left packer. rects: [{w,h}] gets x,y. Returns height used. */
export function pack(rects, W) {
  const order = rects.map((r, i) => i).sort((a, b) => rects[b].h - rects[a].h || rects[b].w - rects[a].w);
  let sky = [{ x: 0, y: 0, w: W }], H = 0;
  for (const i of order) {
    const R = rects[i];
    let best = -1, by = Infinity, bx = 0;
    for (let s = 0; s < sky.length; s++) {
      const x = sky[s].x;
      if (x + R.w > W) break;
      let y = 0, left = R.w, k = s;
      while (left > 0) { y = Math.max(y, sky[k].y); left -= sky[k].w; k++; }
      if (y < by) { by = y; best = s; bx = x; }
    }
    if (best < 0) throw new Error('rect wider than atlas');
    R.x = bx; R.y = by;
    const top = by + R.h; H = Math.max(H, top);
    const next = [];
    for (const s of sky) {
      const a = s.x, b = s.x + s.w;
      if (b <= bx || a >= bx + R.w) { next.push(s); continue; }
      if (a < bx) next.push({ x: a, y: s.y, w: bx - a });
      if (b > bx + R.w) next.push({ x: bx + R.w, y: s.y, w: b - bx - R.w });
    }
    next.push({ x: bx, y: top, w: R.w });
    next.sort((p, q) => p.x - q.x);
    sky = [];
    for (const s of next) { const l = sky[sky.length - 1]; if (l && l.y === s.y) l.w += s.w; else sky.push({ ...s }); }
  }
  return H;
}

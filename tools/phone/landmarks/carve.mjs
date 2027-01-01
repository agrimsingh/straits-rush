// Keeps landmark geometry out of the driving corridor of one track.

/** Corridor boxes along every path. Each box: origin o, axes f (forward), l (left), half extents. */
export function corridor(track) {
  const boxes = [];
  const add = (a, b, hw, lo, hi, floor) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const fx = dx / len, fz = dz / len;
    const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    const ext = hw + 1;
    boxes.push({ x: a[0], z: a[2], fx, fz, len, slope: (b[1] - a[1]) / len, y: a[1], hw, lo, hi, floor,
      x0: Math.min(a[0], b[0]) - ext, x1: Math.max(a[0], b[0]) + ext, z0: Math.min(a[2], b[2]) - ext, z1: Math.max(a[2], b[2]) + ext, y0: y0 + lo - 1, y1: y1 + hi });
  };
  for (const p of track.paths) {
    const S = p.samples, n = S.length, step = 2;
    const end = p.closed ? n : n - 1;
    for (let i = 0; i < end; i += step) {
      const a = S[i], b = S[p.closed ? (i + step) % n : Math.min(n - 1, i + step)];
      const kind = a[10], hw = Math.max(a[4], b[4]), head = Math.min(5, Math.max(a[7], b[7]));
      if (kind === 'scripted') continue;
      if (p.id === 'skyway') add(a, b, Math.max(3.5, hw + 0.5), kind === 'rail' ? -1 : 0.35, 6, kind !== 'rail');
      else if (kind === 'rail') add(a, b, 1.3, 0.5, 3.5, false);
      else if (kind === 'glide' || kind === 'gap') add(a, b, Math.min(hw, 8), -1.5, 5, false);
      else add(a, b, Math.max(1.5, hw - 0.4), 0.35, head, true);
    }
  }
  for (const t of track.transfers) for (let i = 0; i + 2 < t.pts.length; i += 2) add(t.pts[i], t.pts[i + 2], Math.min(t.hw, 5), -1, 5, false);
  const grid = new Map(), G = 32;
  boxes.forEach((b, i) => {
    for (let x = Math.floor(b.x0 / G); x <= Math.floor(b.x1 / G); x++) for (let z = Math.floor(b.z0 / G); z <= Math.floor(b.z1 / G); z++) {
      const k = x * 10000 + z; let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(i);
    }
  });
  return {
    boxes,
    near(x0, z0, x1, z1) {
      const s = new Set();
      for (let x = Math.floor(x0 / G); x <= Math.floor(x1 / G); x++) for (let z = Math.floor(z0 / G); z <= Math.floor(z1 / G); z++) for (const i of grid.get(x * 10000 + z) ?? []) s.add(i);
      return [...s].map((i) => boxes[i]);
    },
  };
}

// Vertex: [x, y, z, u, v, nx, ny, nz]
const lerpV = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Split polygon by plane f(v) >= 0 inside. */
function split(poly, f) {
  const ins = [], out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = f(a), db = f(b);
    (da >= 0 ? ins : out).push(a);
    if ((da >= 0) !== (db >= 0)) { const m = lerpV(a, b, da / (da - db)); ins.push(m); out.push(m); }
  }
  return [ins, out];
}

function planes(b) {
  const along = (v) => (v[0] - b.x) * b.fx + (v[2] - b.z) * b.fz;
  const side = (v) => -(v[0] - b.x) * b.fz + (v[2] - b.z) * b.fx;
  const up = (v) => v[1] - (b.y + b.slope * along(v));
  const e = 0.3;
  return [(v) => b.hw - side(v), (v) => b.hw + side(v), (v) => up(v) - b.lo, (v) => b.hi - up(v), (v) => along(v) + e, (v) => b.len + e - along(v)];
}

function area(p) {
  let x = 0, y = 0, z = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    const a = p[0], b = p[i], c = p[i + 1];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
  }
  return Math.hypot(x, y, z) / 2;
}

function subtract(poly, P) {
  for (const f of P) if (poly.every((v) => f(v) < 0)) return [poly];
  let rest = poly; const out = [];
  for (const f of P) {
    const [ins, o] = split(rest, f);
    if (ins.length < 3) return [poly];
    if (o.length >= 3) out.push(o);
    rest = ins;
  }
  return area(rest) < 1e-3 ? [poly] : out;
}

/**
 * tris: array of [v0, v1, v2, chart]. Returns the carved list.
 * Floors lying on the road are sunk just below it; anything standing in the corridor is cut away.
 */
export function carve(tris, C) {
  const out = []; let cut = 0, sunk = 0;
  const cache = new Map();
  for (const t of tris) {
    const [a, b, c] = t;
    const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]);
    const z0 = Math.min(a[2], b[2], c[2]), z1 = Math.max(a[2], b[2], c[2]);
    const y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]);
    const near = C.near(x0, z0, x1, z1).filter((q) => q.x1 >= x0 && q.x0 <= x1 && q.z1 >= z0 && q.z0 <= z1 && q.y1 >= y0 && q.y0 <= y1);
    if (!near.length) { out.push(t); continue; }
    let poly = [a, b, c];
    // Sink flat surfaces that coincide with the road.
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
    if (Math.abs(ny) / nl > 0.8) {
      const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      let drop = 0;
      for (const q of near) {
        if (!q.floor) continue;
        for (const v of [[cx, cy, cz], a, b, c]) {
          const s = (v[0] - q.x) * q.fx + (v[2] - q.z) * q.fz, d = -(v[0] - q.x) * q.fz + (v[2] - q.z) * q.fx;
          if (s < -0.5 || s > q.len + 0.5 || Math.abs(d) > q.hw + 0.8) continue;
          const h = v[1] - (q.y + q.slope * s);
          if (h > -0.12 && h < 0.9) drop = Math.max(drop, h + 0.12);
        }
      }
      if (drop > 0) { poly = poly.map((v) => { const w = v.slice(); w[1] -= drop; return w; }); sunk++; }
    }
    let polys = [poly], hit = false;
    for (const q of near) {
      let P = cache.get(q); if (!P) cache.set(q, (P = planes(q)));
      const next = [];
      for (const p of polys) { const r = subtract(p, P); if (r.length !== 1 || r[0] !== p) hit = true; for (const x of r) next.push(x); }
      polys = next;
      if (!polys.length) break;
    }
    if (hit) cut++;
    for (const p of polys) {
      if (hit && area(p) < 0.01) continue;
      for (let i = 1; i + 1 < p.length; i++) out.push([p[0], p[i], p[i + 1], t[3]]);
    }
  }
  return { tris: out, cut, sunk };
}

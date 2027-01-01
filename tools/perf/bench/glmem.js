// Injected before page scripts. Tracks GPU allocations made through WebGL2.
(() => {
  const P = WebGL2RenderingContext.prototype;
  const prev = new WeakMap();
  const total = { buffer: 0, texture: 0, renderbuffer: 0, peak: 0, programs: 0, contexts: 0, uploads: 0 };
  const big = new Map(); let label = '';
  total.top = () => [...big.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 8).map((e) => `${e.label} ${Math.round(e.bytes / 1048576)} MB`);
  const set = (o, kind, bytes) => {
    if (!o) return;
    const old = prev.get(o);
    if (old) { total[old.kind] -= old.bytes; big.delete(o); }
    if (bytes < 0) { prev.delete(o); return; }
    const e = { kind, bytes, label: label || old?.label || kind };
    prev.set(o, e); total[kind] += bytes; if (bytes > 4e6) big.set(o, e);
    const now = total.buffer + total.texture + total.renderbuffer;
    if (now > total.peak) total.peak = now;
  };
  const get = (o) => prev.get(o)?.bytes ?? 0;
  const BPP = { 0x8229: 1, 0x1903: 1, 0x1906: 1, 0x1909: 1, 0x822b: 2, 0x822d: 2, 0x190a: 2, 0x822e: 4, 0x822f: 4, 0x8230: 8, 0x8051: 4, 0x1907: 4, 0x8058: 4, 0x1908: 4, 0x8c41: 4, 0x8c43: 4, 0x881a: 8, 0x881b: 8, 0x8814: 16, 0x8815: 16, 0x8c3a: 4, 0x8c3d: 4, 0x8059: 4, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x8d48: 1, 0x8d62: 2, 0x8232: 1, 0x8236: 4, 0x8d7c: 4, 0x8d76: 8, 0x8d70: 16, 0x8c3b: 6 };
  const bpp = (internal, type) => BPP[internal] ?? (type === 0x1406 && internal < 0x2000 ? 16 : type === 0x140b && internal < 0x2000 ? 8 : 4);
  const cbpp = (f) => ([0x83f0, 0x83f1, 0x8c4c, 0x8c4d, 0x8dbb, 0x8dbc, 0x9274, 0x9275, 0x9270, 0x9271].includes(f) ? 0.5 : 1);
  const isC = (f) => (f >= 0x83f0 && f <= 0x83f3) || (f >= 0x8c00 && f <= 0x8c03) || (f >= 0x8c4c && f <= 0x8c4f) || (f >= 0x8d64 && f <= 0x8d64) || (f >= 0x8dbb && f <= 0x8dbe) || (f >= 0x8e8c && f <= 0x8e8f) || (f >= 0x9270 && f <= 0x9279) || (f >= 0x93b0 && f <= 0x93dd);
  const st = (gl) => gl.__pm || (total.contexts++, gl.__pm = { buf: {}, unit: 0, tex: {}, rb: null });
  const wrap = (name, fn) => { const o = P[name]; if (!o) return; P[name] = function (...a) { try { label = ''; fn(this, st(this), a); } catch {} return o.apply(this, a); }; };
  const bound = (s, t) => s.tex[s.unit + ':' + (t >= 0x8515 && t <= 0x851a ? 0x8513 : t)];
  const mips = (w, h, d, n) => { let px = 0; for (let i = 0; i < n; i++) { px += w * h * d; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); } return px; };

  wrap('bindBuffer', (gl, s, [t, b]) => { s.buf[t] = b; });
  wrap('bindBufferBase', (gl, s, [t, , b]) => { s.buf[t] = b; });
  wrap('bindBufferRange', (gl, s, [t, , b]) => { s.buf[t] = b; });
  wrap('bufferData', (gl, s, [t, d]) => { set(s.buf[t], 'buffer', typeof d === 'number' ? d : d?.byteLength ?? 0); total.uploads++; });
  wrap('bufferSubData', () => { total.uploads++; });
  wrap('deleteBuffer', (gl, s, [b]) => set(b, 'buffer', -1));
  wrap('activeTexture', (gl, s, [u]) => { s.unit = u - 0x84c0; });
  wrap('bindTexture', (gl, s, [t, x]) => { s.tex[s.unit + ':' + t] = x; });
  wrap('texStorage2D', (gl, s, [t, n, f, w, h]) => (label = `${w}x${h}/${f.toString(16)}`, bound(s, t) && (bound(s, t).__mip = 1), set(bound(s, t), 'texture', mips(w, h, t === 0x8513 ? 6 : 1, n) * (isC(f) ? cbpp(f) : bpp(f)))));
  wrap('texStorage3D', (gl, s, [t, n, f, w, h, d]) => (label = `${w}x${h}x${d}/${f.toString(16)}`, bound(s, t) && (bound(s, t).__mip = 1), set(bound(s, t), 'texture', mips(w, h, d, n) * (isC(f) ? cbpp(f) : BPP[f] ?? 1))));
  wrap('texImage2D', (gl, s, a) => {
    const [t, l, f] = a; let w, h, type;
    if (a.length >= 8) { w = a[3]; h = a[4]; type = a[7]; } else { const i = a[5]; w = i.width || i.videoWidth || 0; h = i.height || i.videoHeight || 0; type = a[4]; }
    const x = bound(s, t); const b = w * h * bpp(f, type); if (!l) label = `${w}x${h}/${f.toString(16)}`;
    if (l === 0 && (t < 0x8515 || t === 0x8515)) set(x, 'texture', b); else set(x, 'texture', get(x) + b);
  });
  wrap('texImage3D', (gl, s, [t, l, f, w, h, d, , , type]) => { if (!l) label = `${w}x${h}x${d}/${f.toString(16)}`; const x = bound(s, t); set(x, 'texture', (l ? get(x) : 0) + w * h * d * bpp(f, type)); });
  wrap('compressedTexImage2D', (gl, s, [t, l, f, w, h]) => { if (!l) label = `${w}x${h}/${f.toString(16)}`; const x = bound(s, t); set(x, 'texture', (l === 0 && (t < 0x8515 || t === 0x8515) ? 0 : get(x)) + w * h * cbpp(f)); });
  wrap('compressedTexImage3D', (gl, s, [t, l, f, w, h, d]) => { if (!l) label = `${w}x${h}x${d}/${f.toString(16)}`; const x = bound(s, t); set(x, 'texture', (l ? get(x) : 0) + w * h * d * cbpp(f)); });
  wrap('generateMipmap', (gl, s, [t]) => { const x = bound(s, t); if (x && !x.__mip) { x.__mip = 1; set(x, 'texture', get(x) * 1.333); } });
  wrap('deleteTexture', (gl, s, [x]) => set(x, 'texture', -1));
  wrap('bindRenderbuffer', (gl, s, [, r]) => { s.rb = r; });
  wrap('renderbufferStorage', (gl, s, [, f, w, h]) => set(s.rb, 'renderbuffer', w * h * bpp(f)));
  wrap('renderbufferStorageMultisample', (gl, s, [, n, f, w, h]) => (label = `${w}x${h} x${n}`, set(s.rb, 'renderbuffer', w * h * bpp(f) * Math.max(1, n))));
  wrap('deleteRenderbuffer', (gl, s, [r]) => set(r, 'renderbuffer', -1));
  wrap('linkProgram', () => { total.programs++; });
  const long = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { long.push([e.startTime, e.duration]); if (long.length > 500) long.shift(); } }).observe({ entryTypes: ['longtask'] }); } catch {}
  try { performance.setResourceTimingBufferSize(5000); } catch {}
  window.__glmem = total; window.__longtasks = long;
})();

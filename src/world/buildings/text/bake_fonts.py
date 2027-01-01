#!/usr/bin/env python3
"""Bake the compact glyph pack read by src/world/buildings/text/.

    python bake_fonts.py FONT_DIR corpus.txt out.bin

Needs: uharfbuzz, fonttools. FONT_DIR holds the OFL fonts named in FACES.
Tamil syllables are shaped offline with HarfBuzz and stored as cluster -> glyph runs.
"""
import json, os, struct, sys, unicodedata
import uharfbuzz as hb
from fontTools.pens.basePen import BasePen

# id, file in FONT_DIR, script, weight
FACES = [
    ('bold', 'notosans.ttf', 'latin', 750),
    ('sans', 'jost.ttf', 'latin', 550),
    ('serif', 'dmserifdisplay.ttf', 'latin', None),
    ('condensed', 'oswald.ttf', 'latin', 600),
    ('script', 'notoserifitalic.ttf', 'latin', 700),
    ('mono', 'spacemono.ttf', 'latin', None),
    ('han-sans', 'notosanssc.ttf', 'han', 700),
    ('han-serif', 'notoserifsc.ttf', 'han', 900),
    ('hangul', 'notosanskr.ttf', 'han', 700),
    ('tamil-sans', 'notosanstamil.ttf', 'tamil', 700),
    ('tamil-serif', 'notoseriftamil.ttf', 'tamil', None),
]
FEATURES = {'liga': False, 'calt': False, 'clig': False, 'kern': True, 'lnum': True}


class Pen(BasePen):
    def __init__(self, s):
        super().__init__(None); self.s = s; self.cs = []; self.c = None
    def q(self, p, on):
        pt = (round(p[0] * self.s), round(p[1] * self.s), on)
        if self.c and self.c[-1] == pt: return
        self.c.append(pt)
    def _moveTo(self, p): self.c = []; self.cs.append(self.c); self.q(p, 1)
    def _lineTo(self, p): self.q(p, 1)
    def _qCurveToOne(self, a, b): self.q(a, 0); self.q(b, 1)
    def _curveToOne(self, a, b, c):
        x0, y0 = self._getCurrentPoint(); self.q(((3*(a[0]+b[0]) - x0 - c[0]) / 4, (3*(a[1]+b[1]) - y0 - c[1]) / 4), 0); self.q(c, 1)
    def _closePath(self):
        if len(self.c) > 1 and self.c[-1] == self.c[0]: self.c.pop()
    _endPath = _closePath


def varint(o, v):
    while v > 127: o.append((v & 127) | 128); v >>= 7
    o.append(v)
def zz(v): return (v << 1) if v >= 0 else ((-v) << 1) - 1


def gb_level1():
    out = []
    for hi in range(0xb0, 0xd8):
        for lo in range(0xa1, 0xff):
            try: out.append(ord(bytes([hi, lo]).decode('gb2312')))
            except UnicodeDecodeError: pass
    return out


class Face:
    def __init__(s, path, w):
        s.face = hb.Face(hb.Blob.from_file_path(path)); s.font = hb.Font(s.face); s.upem = s.face.upem
        if w: s.font.set_variations({'wght': w})
        s.k = 1000 / s.upem; s.map = {}; s.glyphs = []; s.uni = set(s.face.unicodes)
        s.feats = FEATURES
    def shape(s, t, feats=None):
        b = hb.Buffer(); b.add_str(t); b.guess_segment_properties(); hb.shape(s.font, b, feats if feats is not None else s.feats)
        return [(i.codepoint, p.x_advance, p.x_offset, p.y_offset) for i, p in zip(b.glyph_infos, b.glyph_positions)]
    def gid(s, g):
        if g not in s.map: s.map[g] = len(s.glyphs); s.glyphs.append(g)
        return s.map[g]
    def run(s, r):
        return [[s.gid(g), round(a * s.k)] + ([round(x * s.k), round(y * s.k)] if x or y else []) for g, a, x, y in r]
    def box(s, ch):
        g = s.font.get_nominal_glyph(ord(ch)); e = s.font.get_glyph_extents(g)
        return round(e.y_bearing * s.k)


def main(fdir, corpus, out):
    text = unicodedata.normalize('NFC', open(corpus, encoding='utf-8').read())
    used = {ord(c) for c in text}
    latin = set(range(0x20, 0x7f)) | set(range(0xa0, 0x180)) | {ord(c) for c in '–—‘’“”•…€·×'}
    latin |= {c for c in used if 0x180 <= c < 0x250 or 0x1e00 <= c < 0x1f00}
    is_han = lambda c: 0x2e80 <= c <= 0x9fff or 0xf900 <= c <= 0xfaff or 0xff00 <= c <= 0xffef or 0xac00 <= c <= 0xd7af
    han = {c for c in used if is_han(c)} | set(range(0x3001, 0x3004)) | {0x300a, 0x300b, 0x30fb, 0xff08, 0xff09, 0xff0c}
    header, blob = [], bytearray()
    for fid, fn, script, w in FACES:
        path = os.path.join(fdir, fn)
        if not os.path.exists(path): print('skip', fn); continue
        f = Face(path, w)
        h = dict(id=fid, script=script)
        cmap = {}
        clusters = {}
        kern = {}
        if script == 'latin':
            chars = sorted(c for c in latin if c in f.uni and c != 0xad)
            h['cap'] = f.box('H'); h['xh'] = f.box('x'); h['asc'] = 760; h['desc'] = 220
            for c in chars:
                r = f.shape(chr(c)); cmap[c] = f.gid(r[0][0])
            base = [c for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,\'-&' if ord(c) in cmap]
            adv = {c: f.shape(c)[0][1] for c in base}
            for a in base:
                for b in base:
                    r = f.shape(a + b)
                    if len(r) == 2 and (r[0][1] - adv[a]) and abs(r[0][1] - adv[a]) * f.k >= 12:
                        kern[f'{f.gid(r[0][0])},{f.gid(r[1][0])}'] = round((r[0][1] - adv[a]) * f.k)
        elif script == 'han':
            cs = {c for c in han if (0xac00 <= c <= 0xd7af) == (fid == 'hangul')}
            if fid == 'han-sans': cs |= set(gb_level1())
            chars = sorted(c for c in cs if c in f.uni)
            h['cap'] = 800; h['xh'] = 800; h['asc'] = 880; h['desc'] = 120
            for c in chars: cmap[c] = f.gid(f.font.get_nominal_glyph(c))
        else:
            f.feats = {'kern': False}
            V = '\u0bcd'
            chars = sorted(c for c in f.uni if 0xb80 <= c <= 0xbff)
            cons = [chr(c) for c in range(0xb95, 0xbba) if c in f.uni]
            signs = [chr(c) for c in range(0xbbe, 0xbce) if c in f.uni]
            for c in chars:
                r = f.shape(chr(c)); cmap[c] = f.gid(r[0][0])
                if len(r) > 1 or r[0][0] != f.font.get_nominal_glyph(c) or r[0][2] or r[0][3]: clusters[chr(c)] = f.run(r)
            h['cap'] = f.box('க'); h['xh'] = h['cap']; h['asc'] = 900; h['desc'] = 300
            bases = cons + ['க' + V + 'ஷ']
            for c in bases:
                for sg in [''] + signs:
                    clusters[c + sg] = f.run(f.shape(c + sg))
            extra = ['ஸ' + V + 'ரீ']
            for e in extra: clusters[e] = f.run(f.shape(e))
            for a in cons:
                for b in cons:
                    if a + V + b in bases: continue
                    for sg in [''] + signs:
                        t = a + V + b + sg; j = f.shape(t)
                        if [g[0] for g in j] != [g[0] for g in f.shape(a + V) + f.shape(b + sg)]: clusters[t] = f.run(j)
        start = len(blob)
        table = bytearray()
        data = bytearray()
        for g in f.glyphs:
            p = Pen(f.k); f.font.draw_glyph_with_pen(g, p)
            cs = [c for c in p.cs if len(c) > 2]
            xs = [q[0] for c in cs for q in c] or [0]; ys = [q[1] for c in cs for q in c] or [0]
            table += struct.pack('<hhhhhHI', round(f.font.get_glyph_h_advance(g) * f.k), min(xs), min(ys), max(xs), max(ys), 0, len(data))
            varint(data, len(cs))
            px = py = 0
            for c in cs:
                varint(data, len(c))
                for x, y, on in c:
                    varint(data, (zz(x - px) << 1) | on); varint(data, zz(y - py)); px, py = x, y
        h.update(glyphs=len(f.glyphs), table=start, data=start + len(table))
        blob += table + data
        while len(blob) % 4: blob.append(0)
        # delta-coded cmap
        keys = sorted(cmap); flat = []; prev = 0
        for c in keys: flat += [c - prev, cmap[c]]; prev = c
        h['cmap'] = flat
        if clusters: h['clusters'] = clusters
        if kern:
            kf = []
            for k, v in kern.items():
                a, b = map(int, k.split(',')); kf += [a, b, v]
            h['kern'] = kf
        header.append(h)
        print(fid, len(f.glyphs), 'glyphs', len(clusters), 'clusters', len(kern), 'kern', (len(blob) - start) // 1024, 'KB')
    hj = json.dumps(dict(v=1, faces=header), ensure_ascii=False, separators=(',', ':')).encode()
    while len(hj) % 4: hj += b' '
    raw = b'SRF1' + struct.pack('<I', len(hj)) + hj + bytes(blob)
    open(out, 'wb').write(raw)
    print('total', len(raw) // 1024, 'KB')


if __name__ == '__main__':
    main(*sys.argv[1:4])

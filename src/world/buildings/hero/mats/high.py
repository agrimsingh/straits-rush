"""High-tier material layers: 2048 px, photographed sources where they exist, broken-up roughness and light, placed wear.

Every layer keeps the name, order, mean colour, metalness and pattern scale of the standard library (reference.json).
Wear stays at the level of a well-kept city: dust in joints, faint runoff, smudges and unit-to-unit differences.
"""
import json, os, sys
import cv2
import numpy as np
from scipy import ndimage
import fetch
import materials as B
from common import WORK, lin, lum, load, resize, blur, height_normal

N = B.N
REF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'reference.json')))

# Weathering masks: (source, channel, sign). `dark` takes the darker parts of a scan, `warm` its redder parts.
MASKS = {
    'dust': ('dirty_concrete', 'dark'), 'mottle': ('Concrete036', 'dark'), 'patch': ('plastered_wall_03', 'dark'),
    'scuff': ('scuffed_cement', 'dark'), 'floor': ('concrete_floor_02', 'dark'), 'worn': ('concrete_floor_worn_001', 'dark'),
    'runoff': ('blue_plaster_weathered', 'streak'), 'runoff2': ('red_plaster_weathered', 'streak'), 'wash': ('concrete_wall_006', 'streak'),
    'algae': ('worn_mossy_plasterwall', 'dark'), 'lichen': ('concrete_moss', 'dark'), 'oxide': ('rusty_metal_02', 'warm'),
    'oxide2': ('rusty_metal_sheet', 'warm'), 'tarnish': ('rust_coarse_01', 'dark'), 'flake': ('wood_peeling_paint_weathered', 'dark'),
    'crack': ('peeling_painted_wall', 'dark'), 'smudge': ('SurfaceImperfections008', 'alpha'), 'speck': ('SurfaceImperfections013', 'alpha'),
    'spots': ('SurfaceImperfections017', 'alpha'), 'smear': ('Smear004', 'rough'), 'wipe': ('Smear003', 'rough'),
    'drip': ('Leaking006', 'alpha'),
}
GRIME, DUST, SALT, MOSS, LICHEN, RUST, WOOD = ((.62, .58, .52), (1.25, 1.22, 1.16), (1.3, 1.32, 1.36), (.72, .76, .6),
                                                     (1.12, 1.14, .98), (.95, .62, .42), (.62, .5, .4))


def W(mask, k, cover=.3, tint=GRIME, rough=.06, **o):
    """One weathering effect. k: strength 0..1, cover: share of the surface touched."""
    return dict(mask=mask, k=k, cover=cover, tint=tint, rough=rough, **o)


def R(**o): return o


# span: repeats of the standard tile per layer. grid: (cols, rows, bond) of the scan's own units.
# unit: (tone, warmth, roughness, tilt) spread between units. joint: dirt in recesses.
# rough: new mean where real surfaces are less glossy. rstd: roughness spread. con: albedo contrast relative to the standard layer.
# Strengths follow photographs of these surfaces in Singapore: maintained facades show little runoff, crisp joints and fine grain.
# crisp: extra contrast on joints and fine grain. cut: darkness of laid joints.
HIGH = {
    'concrete': R(rstd=.07, joint=.25, con=.9, wear=[W('dust', .25, .2), W('runoff', .22, .2), W('drip', .25, n=4), W('patch', .2, .2, SALT, .02)]),
    'concrete-board': R(src='wood_textured_concrete', gen='board', span=2, rstd=.06, unit=(.03, .01, .03, .01), joint=.2,
                        wear=[W('wash', .3, .25), W('dust', .2, .2), W('drip', .25, n=5)]),
    'granite': R(span=2, grid=(3, 2, 0), rstd=.08, unit=(.04, .012, .04, .01), joint=.5, con=.6, crisp=.8, flat=.9, sat=.3,
                 wear=[W('runoff2', .15, .15), W('mottle', .15, .15), W('drip', .15, n=4)]),
    'granite-polished': R(mix=('seaside_rock', .5), rough=.17, rstd=.04, con=1.1, sat=.5, flat=.9, wear=[W('smudge', .15, .3, DUST, .08), W('wipe', 0, .3, rough=.06)]),
    'limestone': R(src='Travertine009', mix=('Marble026', .6), span=2, lay=(4, 8, .5), tone=.03, joint=.25, cut=.5, jw=2.5, sat=.4, con=.75, rstd=.07, unit=(.035, .015, .04, .01),
                   wear=[W('runoff', .18, .2), W('mottle', .15, .2), W('drip', .18, n=6)]),
    'marble': R(rough=.2, rstd=.04, sat=.4, con=1.0, wear=[W('smudge', .2, .3, (.9, .9, .9), .08), W('smear', 0, .3, rough=.06)]),
    'plaster': R(rstd=.06, con=.9, wear=[W('patch', .2, .25), W('scuff', .18, .15), W('crack', .12, .015, rough=.03)]),
    'tile': R(span=2, grid=(33, 10, 0), rough=.34, rstd=.1, unit=(.035, .012, .05, .02), joint=.35,
              wear=[W('runoff2', .2, .2, rough=.12), W('dust', .18, .2, rough=.1)]),
    'aluminium': R(src='Metal063', span=2, rough=.42, rstd=.05, con=1.4, sat=0, wear=[W('smudge', .15, .3, (.85, .85, .85), .08), W('spots', .12, .12, (.85, .85, .85), .08), W('wipe', 0, .3, rough=.06)]),
    'steel-brushed': R(span=2, mix=('Metal063', .6), rough=.34, rstd=.05, con=1.2, wear=[W('smudge', .25, .3, (.85, .85, .85), .08), W('smear', 0, .3, rough=.07)]),
    'steel-dark': R(src='green_metal_rust', span=2, rough=.48, rstd=.07, sat=0, wear=[W('mottle', .5, .3, DUST, .1), W('speck', .5, .08, (1.6, 1.6, 1.6), -.08), W('smudge', 0, .3, rough=.08)]),
    'bronze': R(src='Metal063', mix=('rust_coarse_01', .5), span=2, rough=.38, rstd=.06, con=1.3, sat=.6,
                wear=[W('tarnish', .45, .3, (.7, .68, .66), .1), W('smudge', 0, .3, rough=.07)]),
    'paint': R(rough=.5, rstd=.06, con=1.1, wear=[W('scuff', .12, .2), W('mottle', .1, .2), W('speck', .15, .03, rough=.1)]),
    'louvre': R(src='green_metal_rust', span=2, rstd=.06, unit=(.05, .01, .04, 0), joint=.3,
                wear=[W('runoff', .25, .25, rough=.1), W('dust', .25, .2, rough=.1)]),
    'perforated': R(mix=('Metal063', .7), span=2, rstd=.06, wear=[W('mottle', .2, .25, rough=.1), W('spots', .2, .12, rough=.1)]),
    'timber': R(span=2, lay=(16, 1, 0), rstd=.08, unit=(.08, .03, .05, .01), joint=.2,
                wear=[W('wash', .3, .25, (.8, .8, .8), .1, fade=.4), W('runoff', .18, .15, rough=.08)]),
    'roof': R(mix=('gravel_floor_03', .5), joint=.3, wear=[W('floor', .5, .3), W('lichen', .35, .15, MOSS, .03), W('patch', .3, .2, SALT, 0)]),
    'paving': R(span=2, grid=(5, 5, 0), rstd=.09, unit=(.05, .015, .06, .015), joint=.5, crisp=.5,
                wear=[W('worn', .4, .3, rough=-.1), W('floor', .4, .25), W('spots', .4, .06, rough=-.05)]),
    'foliage': R(more=('LeafSet023',), rough=.55, rstd=.1, con=1.6, sat=1.2, wear=[W('patch', .5, .3, (1.2, 1.1, .8), .04)]),
    'soil': R(src='farm_soil', mix=('wood_chips', .7), sat=.8, joint=.3, con=1.6, wear=[W('floor', .4, .3, rough=-.08)]),
    'fabric': R(span=2, con=1.2, wear=[W('patch', .15, .3), W('runoff2', .15, .25, SALT, 0)]),
    'spandrel': R(src='Metal063', rough=.16, rstd=.03, con=1, wear=[W('smudge', .3, .3, DUST, .07), W('spots', .3, .12, DUST, .08), W('smear', 0, .3, rough=.05)]),
    'emissive': R(keep=True),
    'glass-clear': R(wear=[W('spots', 0, .12, rough=.05), W('smudge', 0, .3, rough=.03)]),
    'clay-roof': R(grid=(12, 8, .5), rstd=.09, unit=(.08, .03, .05, 0), joint=.4,
                   wear=[W('algae', .35, .2, MOSS, .1, low=True), W('lichen', .25, .08, LICHEN, .1), W('patch', .3, .25, (1, 1, 1), .05, fade=.3)]),
    'brick': R(src='red_brick', size=1.4, grid=(6, 20, .5), sat=.8, con=.85, rstd=.06, unit=(.07, .03, .03, .01), joint=.3,
               wear=[W('mottle', .25, .15, SALT, .03, low=True), W('runoff', .22, .2), W('dust', .2, .2)]),
    'plaster-rough': R(src='plastered_wall_03', flat=.7, rstd=.05, con=.9, nrm=2.5, wear=[W('runoff2', .25, .25), W('drip', .25, n=6), W('algae', .18, .1, MOSS, .03)]),
    'terracotta-floor': R(grid=(9, 9, 0), rstd=.1, unit=(.07, .03, .06, .015), joint=.4,
                          wear=[W('worn', .3, .3, (1.1, 1.12, 1.15), -.12, fade=.2), W('floor', .3, .2, rough=.08)]),
    'timber-painted': R(span=2, grid=(9, 1, 0), rough=.54, rstd=.08, unit=(.04, .015, .05, .01), joint=.3,
                        wear=[W('flake', .2, .015, WOOD, .2), W('wash', .18, .25, rough=.08)]),
    'corrugated': R(rough=.5, rstd=.08, joint=.3, wear=[W('oxide', .4, .08, RUST, .25, low=True), W('runoff', .4, .3, rough=.12), W('mottle', .3, .25, SALT, .1)]),
    'panel': R(keep=True),
}


def z(a):
    return np.clip((a - a.mean()) / (a.std() + 1e-6), -3.5, 3.5).astype(np.float32)


def soft(a, k=2.5):
    return (k * np.tanh(a / k)).astype(np.float32)


def recipe(k):
    s = dict(B.MATS[k]); o = HIGH[s['name']]; ref = REF[s['name']]
    if s['name'] in B.SHARED:
        for key in ('lay', 'tone', 'joint', 'jw'): s.pop(key, None)
    s.update(size=ref['size'], metal=ref['metal'], detile=ref['detile'], grime=ref['grime'], rough=ref['rough'])
    s.update(o)
    return s, ref


def sources():
    out = set()
    for k in range(len(B.MATS)):
        s, _ = recipe(k)
        out |= {s['src'], *s.get('more', ())}
        if 'extra' in s: out.add(s['extra'])
        if 'mix' in s: out.add(s['mix'][0])
        out |= {MASKS[w['mask']][0] for w in s.get('wear', ())}
    return sorted(out)


_mask = {}


def raw_mask(name):
    if name in _mask: return _mask[name]
    src, ch = MASKS[name]
    if ch in ('alpha', 'rough'):
        a = load(fetch.texture(src, '2k', [ch])[ch], 1024, True)
    else:
        c = lin(load(fetch.texture(src, '2k', ['diff'])['diff'], 1024))
        a = (c[..., 0] - c[..., 2]) / (lum(c) + .02) if ch == 'warm' else -np.log(lum(c) + .01)
        a = a - blur(a, 110) * .8
        if ch == 'streak': a = blur(a, (14, 1.5)) + .5 * blur(a, (60, 4))
    _mask[name] = a.astype(np.float32)
    return _mask[name]


def mask(w, rng, upright):
    a = raw_mask(w['mask'])
    if w['mask'] == 'drip':  # separate runs, each starting from its own point
        out = np.zeros((N, N), np.float32)
        for _ in range(w['n']):
            h = int(rng.uniform(.18, .4) * N); wd = int(h * rng.uniform(.35, .7))
            st = cv2.resize(a, (wd, h), interpolation=cv2.INTER_AREA) * rng.uniform(.5, 1)
            if rng.random() < .5: st = st[:, ::-1]
            y, x = rng.integers(0, N, 2)
            iy, ix = (np.arange(h) + y) % N, (np.arange(wd) + x) % N
            out[np.ix_(iy, ix)] = np.maximum(out[np.ix_(iy, ix)], st)
        return out
    if not upright: a = np.rot90(a, int(rng.integers(4)))
    if rng.random() < .5: a = a[:, ::-1]
    a = np.roll(a, tuple(rng.integers(0, 1024, 2)), (0, 1))
    a = resize(np.ascontiguousarray(a), N)
    t = np.quantile(a[::4, ::4], 1 - w['cover']); sp = a.std() * .8 + 1e-6
    m = np.clip((a - t) / sp + .3, 0, 1)
    return (m * m * (3 - 2 * m)).astype(np.float32)


def phase(p, c):
    """Offset, in cells, of the joints in a periodic profile."""
    if c == 1: return 0.
    n = len(p); p = p - ndimage.uniform_filter1d(p, n // c, mode='wrap')
    b = 64; f = ((np.arange(n) + .5) / n * c % 1 * b).astype(int)
    fold = np.bincount(f, p, b) / np.maximum(np.bincount(f, minlength=b), 1)
    return (np.argmin(fold) + .5) / b


def lattice(h, grid, span):
    """Cell index of every texel of a scanned lattice."""
    C, R_, bond = grid; C, R_ = C * span, R_ * span
    g = h - blur(h, N / max(C, R_) / 2)
    u = (np.arange(N) + .5) / N
    oy = phase(g.mean(1), R_)
    v = u * R_ - oy; row = np.floor(v).astype(int) % R_
    cell = np.zeros((N, N), np.int32)
    groups = [row % 2 == 0, row % 2 == 1] if bond else [np.ones(N, bool)]
    for grp in groups:
        ox = phase(g[grp].mean(0), C)
        col = np.floor(u * C - ox).astype(int) % C
        cell[grp] = row[grp][:, None] * C + col[None]
    return cell


def board(m, rng, rows):
    """Board-marked concrete: horizontal boards, each cut from its own part of the scan."""
    yy, xx = np.mgrid[0:N, 0:N]
    v = (yy + .5) / N * rows; row = np.floor(v).astype(int); f = (v - row).astype(np.float32)
    oy, ox = rng.integers(0, N, rows)[row], rng.integers(0, N, rows)[row]
    for k in ('a', 'n', 'ao', 'r', 'h'): m[k] = m[k][(yy + oy) % N, (xx + ox) % N]
    px = N / rows
    fin = np.exp(-((np.minimum(f, 1 - f) * px) / 2.2) ** 2)
    u = (xx + .5) / N * (rows / 12); fu = u - np.floor(u)
    seam = np.exp(-((np.minimum(fu, 1 - fu) * N * 12 / rows) / 2.5) ** 2)
    cut = np.maximum(fin, seam).astype(np.float32)
    step = ((f - .5) * rng.standard_normal(rows)[row] * .08).astype(np.float32)
    m['a'] = m['a'] * (1 - .12 * cut)[..., None]
    m['h'] = .6 + z(m['h']) * .04 + step - cut * .3
    m['n'] = m['n'] * .6 + height_normal((.6 + step - cut * .3).astype(np.float32), 2.5)
    m['ao'] = m['ao'] * (1 - .2 * cut)
    m['cell'] = row
    return m


def tone(a, sat, flat, con):
    """Grade a scan to a chosen spread of log luminance around 1."""
    a = np.maximum(a, 0); L = lum(a) + 1e-4
    lg = np.log(L); lg = lg - blur(lg, N / 10) * flat
    ch = a / L[..., None]; ch = ch / np.maximum(ch.reshape(-1, 3).mean(0), 1e-6)
    ch = 1 + (np.clip(ch, .4, 2.2) - 1) * sat
    return (np.exp(soft(z(lg)) * con)[..., None] * ch).astype(np.float32)


def calibrate(a, avg):
    avg = np.asarray(avg, np.float32)
    for _ in range(5): a = np.clip(a * (avg / np.maximum(a.reshape(-1, 3).mean(0), 1e-6)), .003, .95)
    return a


def build(k):
    s, ref = recipe(k)
    if s.get('keep'): return B.build(k, lambda a: calibrate(a, ref['avg']))
    rng = np.random.default_rng(500 + k)
    span, gen = s.get('span', 1), s.get('gen')
    rep = s.get('rep', 1) * (1 if 'lay' in s or gen in ('board', 'louvre') else span)
    m = B.scan(s['src'], rep)
    if gen == 'leaves': m = B.leaves(m, rng, [B.scan(i) for i in s['more']], 1500, 1.4); s['flat'] = .3
    if gen == 'board' or s.get('rot'): m = B.rot90(m)
    flat = s.get('flat', .6)
    con = ref['con'] * s.get('con', 1)
    if gen == 'louvre': con = .06
    if gen == 'perf': con = .05
    if 'lay' in s: con *= .8
    if gen == 'board': con *= .9
    if s['name'] == 'spandrel': con = .04
    a = tone(m['a'], s.get('sat', 1), flat, con)
    if 'crisp' in s:  # lift grain and joint lines over the broader mottling
        lg = np.log(lum(a) + 1e-4); a = a * np.exp(np.clip(lg - blur(lg, N / 200), -.6, .6) * s['crisp'])[..., None]
    r = z(m['r'] - blur(m['r'], N / 10) * flat)
    if 'mix' in s:
        o = B.scan(s['mix'][0], rep)
        w = mask(W('patch', 1, .5), rng, False) * s['mix'][1]
        if s['metal']: w = np.full((N, N), s['mix'][1] * .6, np.float32)
        a = a * (1 - w[..., None]) + tone(o['a'], s.get('sat', 1), flat, con) * w[..., None]
        r = r * (1 - w) + z(o['r']) * w
        if not s['metal'] and s['rough'] > .25:
            for key in ('n', 'ao', 'h'):
                ww = w[..., None] if m[key].ndim == 3 else w
                m[key] = m[key] * (1 - ww) + o[key] * ww
    r0 = B.MATS[k]['rough'] if gen in ('louvre', 'perf') or 'lay' in s else s['rough']
    m['a'] = a * np.asarray(ref['avg'], np.float32)
    m['r'] = r0 + soft(r) * s.get('rstd', .06)
    if 'extra' in s: m['r'] = m['r'] + z(B.scan(s['extra'])['r']) * .015
    m['n'] = m['n'] * s.get('nrm', 1)
    if 'ao' in s: m['ao'] = 1 - (m['ao'].max() - m['ao']) * s['ao']
    elif s['rough'] < .25 or s['metal'] > .5: m['ao'] = 1 - (1 - m['ao']) * .3
    if s['name'] in B.SHARED or s['src'] != B.MATS[k]['src']:
        if gen not in ('louvre', 'board'):  # hold relief and occlusion near the standard layer
            m['n'] = m['n'] * np.clip(ref['nrm'] * 1.3 / (resize(m['n'], 512).std() + 1e-4), .2, 3)
            m['ao'] = np.clip(1 - (1 - m['ao']) * np.clip((1 - ref['ao']) / (1 - m['ao'].mean() + 1e-4), .2, 3), .2, 1)
            m['h'] = np.clip(ref['h'][0] + z(m['h']) * ref['h'][1], 0, 1)
    if gen == 'louvre':
        m = B.louvre(m, 12 * span); m['cell'] = np.repeat((np.arange(N) * 12 * span // N)[:, None], N, 1)
    if gen == 'perf': m = B.perf(m)
    if gen == 'board': m = board(m, rng, 12 * span)
    if 'lay' in s: m = B.lay(m, dict(s, px=1 / span, joint=s.get('cut', s['joint'])), rng)
    if 'grid' in s: m['cell'] = lattice(m['h'], s['grid'], span)

    h = m['h'].astype(np.float32)
    cav = np.maximum(blur(h, N / 160 / span * 2) - h, 0)
    cav = np.clip(cav / (np.percentile(cav[::4, ::4], 97) + 1e-4), 0, 1)
    a, r = m['a'], m['r'].astype(np.float32)
    if 'unit' in s and 'cell' in m:
        t, warm, rs, tilt = s['unit']; c = m['cell']; U = c.max() + 1
        g = lambda: np.clip(rng.standard_normal(U), -2.2, 2.2).astype(np.float32)[c]
        v, w = 1 + g() * t, g() * warm
        a = a * np.dstack([v * (1 + w), v, v * (1 - w)])
        r = r + g() * rs
        if tilt: m['n'] = m['n'] + np.dstack([g(), g()]) * tilt
    if s.get('joint'):
        j = cav * s['joint'] * (.5 + mask(W('mottle', 1, .6), rng, False))
        a = a * (1 + (np.array(GRIME, np.float32) - 1) * j[..., None]); r = r + .1 * j
    upright = s['detile'] < 2
    for w in s.get('wear', ()):
        q = mask(w, rng, upright)
        if w.get('low'): q = q * np.clip(.35 + 1.5 * cav + (1 - h) * .5, 0, 1)
        r = r + q * w['rough']
        if w['k']:
            q3 = (q * w['k'])[..., None]
            if 'fade' in w: a = a + (lum(a)[..., None] - a) * q3 * w['fade']
            a = a * (1 + (np.array(w['tint'], np.float32) - 1) * q3)
    a = calibrate(a, ref['avg'])
    if not all(np.isfinite(x).all() for x in (a, r, m['n'], m['ao'], h)): raise ValueError(s['name'] + ': invalid texels')
    for _ in range(4): r = np.clip(r + (s['rough'] - r.mean()), .03, 1)
    return B.write(k, dict(s, size=round(s['size'] * span, 3)), a, m['n'], m['ao'], r, h)


def main(only=()):
    os.makedirs(WORK, exist_ok=True)
    todo = [k for k, s in enumerate(B.MATS) if not only or s['name'] in only]
    fetch.pmap(fetch.texture, sorted({recipe(k)[0]['src'] for k in todo}))
    fetch.pmap(raw_mask, sorted({w['mask'] for k in todo for w in recipe(k)[0].get('wear', ())} | {'mottle', 'patch'}))
    path = f'{WORK}/materials.json'
    rows = {r['name']: r for r in json.load(open(path))} if only and os.path.exists(path) else {}
    for r in fetch.pmap(build, todo, 2): rows[r['name']] = r
    json.dump([rows[s['name']] for s in B.MATS if s['name'] in rows], open(path, 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])

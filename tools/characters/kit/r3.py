"""Characters rebuilt with AI-generated textures, fitted proportions and draped garments."""
import os
import numpy as np
from core import *
import body as BD, shoes as SH, acc as AC, hair as HR, garments as GM, cloth as CL, head as HD
import photo as PH, photohead as PHD, photohair as PHR, sewn as SW, measure as MS
from cast import HEADS, face

HEADS.setdefault('f6', face(seed=28, fem=1, jaw=0.96, length=1.03, bridge=1.0, nose=0.95, nosew=0.95, lip=0.95, makeup=0.3))

# id -> recipe. Garment sizes for the two leads are read from their turnaround sheets.
LOOKS = {
    'casual-f': dict(head='f1', hair='long', sheet='f1', acc='sling'),
    'skirt-f': dict(head='f5', hair='pony', sheet='f5', acc='rucksack'),
    'dress-f': dict(head='f6', hair='wavy', make='dress'),
    'senior-f': dict(head='f4', hair='perm', make='senior', drop=0.015),
    'office-f': dict(head='f3', hair='bob', make='office', acc='lanyard'),
    'modest-f': dict(head='f2', hair='tudung', make='modest'),
    'child-f': dict(make='child'),
}


def has(c):
    # the remaining looks are unfinished and only build on request
    o = LOOKS.get(c['id'])
    return bool(o) and ('sheet' in o or bool(os.environ.get('KIT_WIP'))) and PH.available()


def recolour(parts, ref):
    """Move procedural skin onto the tone of the fitted head."""
    k = ref / srgb(BD.SKIN)
    for p in parts:
        if p.share is None:
            p.col = p.col * k
    return parts


def fitted_body(key):
    m = MS.measure(key)
    base = BD.Body('f')
    arm = 2 * base.arm_f.cast(np.array([[BD.SX, 1.15, BD.SZ]]), np.array([[1, 0, 0.]]))[0]
    leg = 2 * base.leg_f.cast(np.array([[BD.HX, 0.28, 0.005]]), np.array([[1, 0, 0.]]))[0]
    name = 'fit_' + key
    BD.BODIES[name] = dict(BD.BODIES['f'], arm=float(np.clip(m['arm_w'] / arm, 0.92, 1.08)),
                           leg=float(np.clip(m['leg_w'] / leg, 0.92, 1.08)) if m['leg_w'] else 1.0,
                           tw=float(np.clip((m['hip_w'] - 0.02) / 0.316, 0.97, 1.03)))
    return BD.Body(name)


def garments(key, b):
    m = MS.measure(key)
    topc = m['top_c'] * 0.8
    neckd = float(np.clip(1.45 - m['neck'], 0.06, 0.1))
    if key == 'f1':
        cuff = float(np.clip(m['low_w'] / 2 * np.pi * 1.05, 0.34, 0.44))
        jc = mix(m['low_c'], PH.lum(m['low_c']), 0.25) * 1.15
        low = SW.trousers(b, jc, hem=m['low_hem'] - 0.05, cuff=cuff, knee=cuff + 0.03)
        top = SW.top(b, topc, hem=m['top_hem'] - 0.03, neckd=neckd, under=low)
        return top, low, topc, jc, False
    waist = m['low_top'] - 0.02
    hemc = float(np.pi * (m['low_w'] + m['low_d']) / 2 * 1.25)
    top = SW.top(b, topc, hem=waist - 0.06, tuck=waist - 0.015, neckd=neckd, neckw=0.095, collar=0.01, seed=1)
    low = SW.skirt(b, m['low_c'] * 1.1, waist, m['low_hem'], hemc, depth=m['low_d'] / 2 - 0.04)
    return top, low, topc, m['low_c'] * 1.1, True


def retex(parts, col, fab='jersey', amt=0.8):
    """Re-dress an offset-shell garment in its own colour with generated fabric detail."""
    k = col / srgb(CL.BASE)
    for p in parts:
        if p.share is not None or p.tint not in ('top', 'bottom', 'accent'):
            continue
        if hasattr(p, 'u'):
            u, v = p.u, p.v
        else:
            u, v = p.P[..., 0] + p.P[..., 2], p.P[..., 1]
        T = PH.tiled(fab, u, v, 0.3)
        p.col = p.col * k * (1 + amt * (T - 1))
        p.bump = p.bump + 0.0015 * (PH.lum(T) - 1)
    return parts


def worn(parts):
    """Fading over the thighs and knees of plain trousers."""
    for p in parts:
        if p.share is None and hasattr(p, 'u'):
            y, z = p.P[..., 1], p.P[..., 2]
            f = (g(y, 0.68, 0.12) + 0.8 * g(y, 0.5, 0.06)) * ss(0.02, -0.05, z)
            p.col = p.col * (1 + 0.35 * f * (0.8 + 0.4 * noise(p.P, 0.06, 2, 3)))[..., None]
            p.ao = 0.5 + 0.5 * p.ao
    return parts


def other(kind, b, c):
    """top, bottom, top colour, bottom colour, bare arms, bare legs"""
    tc, bc = srgb(c['colors']['top']), srgb(c['colors']['bottom'])
    if kind == 'dress':
        tc = PH.print_tile('floral').reshape(-1, 3).mean(0) * 0.8
        top = SW.top(b, tc, 'floral', hem=1.0, tuck=1.045, neckd=0.09, neckw=0.095, collar=0.012, creases=0.3, K=10, seed=2)
        top += SW.skirt(b, tc, 1.06, 0.36, 1.75, 'floral', K=9, seed=3, tint='top')
        return top, None, tc, tc, True, True
    if kind == 'senior':
        tc = PH.print_tile('geo').reshape(-1, 3).mean(0) * 0.8
        top = SW.top(b, tc, 'geo', hem=0.82, ease=0.14, waist_ease=0.2, hem_ease=0.12, sleeve=0.18, collar=0.012, creases=0.3, K=10, seed=4)
        low = SW.trousers(b, bc * 1.2, denim=False, hem=0.30, knee=0.44, cuff=0.42, ease=0.05, seed=2)
        return top, low, tc, bc * 1.2, True, True
    if kind == 'office':
        return retex(GM.top(b, 'office_bl'), tc), worn(retex(GM.bottom(b, 'wide'), bc * 1.2, 'denim', 0.4)), tc, bc * 1.2, False, False
    return retex(GM.top(b, 'tunic'), tc, 'linen'), retex(GM.bottom(b, 'skirt_long'), bc, 'linen'), tc, bc, False, False


def shift_head(P, drop=0.0, k=1.0):
    """Scale the head about its joint and lower it, fading out down the neck."""
    o = np.array([0, 1.535, 0.01])
    w = ss(1.42, 1.50, P[..., 1])[..., None]
    return P + ((P - o) * (k - 1) - [0, drop, 0]) * w


def move(parts, drop=0.0, k=1.0):
    for p in parts:
        p.P = shift_head(p.P, drop, k)
        for a in ('Pb', 'base'):
            if getattr(p, a, None) is not None:
                setattr(p, a, shift_head(getattr(p, a), drop, k))
    return parts


def move_cards(C, drop=0.0, k=1.0):
    C.items = [(HD.to_loc(shift_head(HD.to_game(G), drop, k)), *rest) for G, *rest in C.items]
    return C


def child(kit, c):
    """Procedural throughout: a larger head set lower on a shorter neck."""
    d = kit.character(c, plain=True)
    b = kit.body('c')
    k, drop = 1.15, 0.03
    head = kit.part('kid_head', 'head', 'skin', lambda: move(HD.build_head(HEADS['c1'], torso=b.torso_f)[0], drop, k))
    hair = kit.part('kid_hair', 'hair', 'hair', lambda: move_cards(HR.tied(kit.scalp, 'pony'), drop, k))
    d['parts'] = [head, hair] + d['parts'][2:]
    d['tags'] = d['tags'] + ['baked-head']
    return d


def character(kit, c):
    o = LOOKS[c['id']]
    if o.get('make') == 'child':
        return child(kit, c)
    i = c['id'].replace('-', '')
    covered = o['hair'] == 'tudung'
    if 'sheet' in o:
        b = fitted_body(o['sheet'])
        parts, fit = PHD.build(o['head'], HEADS[o['head']], b.torso_f, vol=6.0 if o['hair'] == 'pony' else 0.0)
        top, low, topc, lowc, bare = garments(o['sheet'], b)
        arms = True
    else:
        b = kit.body(c['body'])
        parts, fit = PHD.build(o['head'], HEADS[o['head']], None if covered else b.torso_f, ears=not covered, res=(600, 720))
        top, low, topc, lowc, arms, bare = other(o['make'], b, c)
    drop = o.get('drop', 0.0)
    if drop:
        move(parts, drop)
    hairc = np.maximum(fit.hairc * 1.6, [0.026, 0.021, 0.018]) if o['head'] != 'f4' else fit.hairc
    base = dict(skin=PH.hexof(fit.ref), top=PH.hexof(topc), bottom=PH.hexof(lowc), hair=HR.HBASE, shoe='#8a8a8a', bag=CL.BASE, accent=CL.BASE)
    ids = []

    def add(n, slot, grp, src):
        ids.append(kit.part(f'{i}_{n}', slot, grp, lambda: src))
        kit.bases[f'{i}_{n}'] = base
    add('head', 'head', 'skin', parts)
    if covered:
        add('tudung', 'hair', 'cloth', AC.tudung(b, f=dict(fit.f, width=fit.f['width'] * 1.03)))
    else:
        add('hair_' + o['hair'], 'hair', 'hair2', move_cards(PHR.make(o['hair'], fit.L, AC.obstacle(b)), drop))
    grp = 'sewn' if any(getattr(p, 'weld', False) for p in top) else 'cloth'
    add('top', 'top', grp, top)
    if low:
        add('bottom', 'bottom', grp, low)
    add('hands', 'body', 'skin', recolour(BD.hand(0.9), fit.ref))
    if arms:
        add('arms', 'body', 'skin', recolour(both(BD.limb_skin(b.arm, BD.SY - 0.12, 0.835, arm_w, (16, 14))), fit.ref))
    if bare:
        add('legs', 'body', 'skin', recolour(both(BD.limb_skin(b.leg, 0.47 if 'sheet' in o else 0.62, 0.05, leg_w, (12, 14))), fit.ref))
    add('shoes', 'shoes', grp, SH.shoes(c['shoes'], 0.93, bare))
    if o.get('acc'):
        add(o['acc'], 'acc', grp, getattr(AC, o['acc'])(b, 0.008, SW.Worn(b, top + (low or []))) if o['acc'] in ('sling', 'rucksack') else getattr(AC, o['acc'])(b))
    d = {k: c[k] for k in ('id', 'sex', 'age', 'years', 'group', 'outfits', 'build') if k in c}
    cols = dict(c['colors'], skin=base['skin'], top=base['top'], bottom=base['bottom'])
    if not covered:
        cols['hair'] = PH.hexof(hairc)
    d.update(colors=cols, parts=ids, tints=cols, recolor=False, tags=c.get('tags', []) + ['kit'])
    return d

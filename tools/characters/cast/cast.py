"""The cast: one entry per person."""
import numpy as np
from lib import *
from body import *
from bake import Surf
import look, parts, cloth, groom, extras

CAST = {
    'office_m': dict(
        seed=11, meta=dict(sex='m', age='adult', years=30, group='cn', outfits=['office', 'smart'], build=0.0),
        skin='#c49474', hair='#1c1714', iris='#3b2618', stubble=0.25, broww=1.05,
        face=dict(jaw=0.97, lean=0.6, nose=0.95, nosew=1.05, bridge=0.8, crease=0.6, eyeh=5.0, lips=1.0, fold=0.3, smile=0.8),
        groom=dict(type='short', len=1.1, vol=1.0, sweep=1.0, fringe=0.15, fade=0.8),
        top=dict(style='shirt', col='#c3ccd6', tuck=True, hem=0.975, sleeve=0.97, vneck=0.02, ease=0.012, sl_ease=0.7, grow=0.025, placket=True),
        bottom=dict(col='#2f3440', kind='twill', loose=0.6),
        shoes=dict(kind='leather', col='#2a2523', sole='#1c1816'), accent='#4a5568', extra=[extras.lanyard('#4a5568')]),
    'casual_f': dict(
        seed=23, fem=1.0, build=-0.2, meta=dict(sex='f', age='adult', years=25, group='in', outfits=['tee', 'smart'], build=-0.2),
        skin='#a07a64', hair='#1a1412', browc='#1a1412', iris='#33200f', lash=1.4, broww=1.0, browy=18.5, blush=0.8,
        face=dict(width=0.97, jaw=0.92, chin=0.88, brow=0.2, nose=0.85, nosew=0.95, bridge=0.9, lips=1.1, mouthw=25, eyeh=5.3, tilt=1.2,
                  crease=1.0, fold=0.0, neck=0.88, adam=0, fem=1.0, smile=1.2, lift=4), lipc='#8c5650',
        groom=dict(type='long', end=1.25, wave=0.6, front=0.5, part=12.0),
        top=dict(style='tee', kind='knit', col='#9a8078', hem=0.89, sleeve=0.3, neck=0.05, ease=0.01, grow=0.02, hang=0.3),
        bottom=dict(col='#55667c', kind='denim', loose=0.45, waist=0.99),
        shoes=dict(kind='sneaker', col='#d6d2ca', sole='#dedad2'), extra=[extras.watch('#6b5a50')]),
    'tudung_f': dict(
        seed=37, fem=1.0, build=0.4, noears=True, accent='#a8948a',
        meta=dict(sex='f', age='adult', years=40, group='my', outfits=['modest', 'modestOffice', 'kurung'], build=0.4, tags=['tudung', 'scarf']),
        skin='#b98a6c', hair='#1e1815', browc='#2a201b', iris='#3a2517', lash=1.2, broww=1.0, browy=18, lipc='#9a5a55',
        face=dict(width=1.0, jaw=0.96, chin=0.95, brow=0.3, nose=0.85, nosew=1.08, bridge=0.7, lips=1.05, mouthw=25.5, eyeh=5.0, tilt=1.0,
                  crease=0.8, fold=0.5, neck=0.92, adam=0, fem=1.0, smile=1.0, lift=3, age=0.25, fat=0.2, lower=1.0),
        top=dict(style='tunic', col='#56677a', hem=0.70, sleeve=0.97, neck=0.02, ease=0.014, flare=0.03, grow=0.025, hang=0.3),
        bottom=dict(col='#3a3a40', kind='twill', loose=0.7, crease=False, ease=0.006),
        shoes=dict(kind='flat', col='#4a3b33'),
        extra=[extras.tudung('#a8948a')]),
    'senior_m': dict(
        seed=51, build=1.0, meta=dict(sex='m', age='senior', years=68, group='cn', outfits=['senior', 'smart'], build=1.0),
        skin='#b07c5e', hair='#6a6764', browc='#6a6560', iris='#4a3526', stubble=0.1, broww=1.0, browa=0.7, lash=0.7, scalp=0.7,
        face=dict(width=1.0, jaw=0.96, chin=1.0, brow=0.9, nose=1.0, nosew=1.12, bridge=0.8, lips=0.85, mouthw=26.5, eyeh=4.6, tilt=0.0,
                  crease=0.7, fold=1.3, neck=1.02, age=1.0, fat=0.2, lean=0.4, smile=0.4),
        groom=dict(type='short', len=0.9, vol=0.6, sweep=-1.0, fade=0.3, line=dict(front=182, recede=10, nape=55)),
        top=dict(style='polo', kind='knit', col='#a9adb0', band='#66707e', hem=0.86, sleeve=0.36, ease=0.018, vneck=0.035, placket=True, hang=0.5, btn=(0.75, 0.75, 0.73)),
        bottom=dict(col='#55524e', kind='twill', loose=0.8, waist=1.0),
        shoes=dict(kind='leather', col='#3b3029', sole='#26211e'),
        extra=[extras.glasses('#4a4038'), extras.watch('#4a3a2c')]),
    # ---- wider cast, focused on men
    'shorts_m': dict(
        seed=61, build=-0.1, bag='#3c3f44', meta=dict(sex='m', age='adult', years=24, group='cn', outfits=['tee', 'fan'], build=-0.1),
        skin='#c79b7c', hair='#1c1714', stubble=0.1,
        face=dict(width=1.03, jaw=1.02, chin=0.95, nose=0.88, nosew=1.1, bridge=0.7, crease=0.3, eyeh=4.8, lips=1.1, mouthw=25, fold=0.2, smile=1.0, lower=0.93),
        groom=dict(type='short', len=1.15, vol=1.1, sweep=-1.0, fringe=0.6, fade=0.5),
        top=dict(style='tee', kind='knit', col='#4f7f86', hem=0.87, sleeve=0.34, ease=0.016, hang=0.5),
        bottom=dict(col='#a5967c', kind='twill', length=0.44, loose=0.8, ease=0.014, crease=False),
        shoes=dict(kind='sneaker', col='#cfccc5', sole='#d8d5ce'), extra=[extras.backpack('#3c3f44')]),
    'summer_m': dict(
        seed=67, build=0.2, bag='#555b52', meta=dict(sex='m', age='adult', years=32, group='cn', outfits=['tee', 'smart', 'night'], build=0.2),
        skin='#c09070', hair='#3a2a20', browc='#2e221b', stubble=0.2,
        face=dict(width=0.97, jaw=0.95, chin=1.05, nose=1.0, nosew=1.0, bridge=0.9, crease=0.8, eyeh=5.1, tilt=1.4, lips=0.95, fold=0.3, smile=0.8, lower=0.98),
        groom=dict(type='short', len=1.2, vol=1.2, sweep=1.0, fringe=0.3, fade=0.3),
        top=dict(style='shirt', col='#b8746a', print=('floral', '#e6d8c4', 0.08), hem=0.86, sleeve=0.36, vneck=0.04, ease=0.018, hang=0.5, placket=True),
        bottom=dict(col='#3a4252', kind='twill', length=0.42, loose=0.8, ease=0.014, crease=False),
        shoes=dict(kind='sandal', col='#4a3c32', sole='#2e2a28'), extra=[extras.crossbody('#555b52')]),
    'jogger_m': dict(
        seed=79, build=-0.3, meta=dict(sex='m', age='adult', years=35, group='cn', outfits=['kit'], build=-0.3),
        skin='#bb8c6c', hair='#1c1714', stubble=0.3,
        face=dict(width=0.98, jaw=1.0, lean=0.8, nose=0.95, nosew=1.05, bridge=0.85, crease=0.5, eyeh=4.9, lips=0.9, fold=0.4, smile=0.5),
        groom=dict(type='short', len=0.7, vol=0.6, sweep=1.0, fade=0.9),
        top=dict(style='tee', kind='knit', col='#c26f45', hem=0.87, sleeve=0.26, ease=0.01, neck=0.04),
        bottom=dict(col='#2a2c30', kind='knit', length=0.36, loose=0.8, ease=0.012, crease=False),
        shoes=dict(kind='sneaker', col='#5a7a90', sole='#dedad2'), extra=[extras.watch('#2a2a2c')]),
    'casual_m': dict(
        seed=97, build=0.3, meta=dict(sex='m', age='adult', years=40, group='in', outfits=['tee', 'smart', 'office'], build=0.3),
        skin='#a07458', hair='#1c1714', stubble=0.5, broww=1.1,
        face=dict(width=1.01, jaw=1.02, nose=1.05, nosew=1.05, bridge=1.05, crease=1.0, eyeh=5.0, lips=1.05, fold=0.6, age=0.2, smile=0.6),
        groom=dict(type='short', len=1.0, vol=1.0, sweep=1.0, back=0.6, fade=0.4),
        top=dict(style='shirt', col='#8fa3b5', print=('gingham', '#dcdcd6', 0.03), hem=0.86, sleeve=0.38, vneck=0.02, ease=0.016, placket=True),
        bottom=dict(col='#55585c', kind='twill', loose=0.6),
        shoes=dict(kind='leather', col='#3a2c24', sole='#26211e'), extra=[extras.glasses('#2a2624')]),
    'malay_m': dict(
        seed=73, build=0.4, bag='#5a4636', meta=dict(sex='m', age='adult', years=28, group='my', outfits=['tee', 'smart', 'fan'], build=0.4),
        skin='#b08363', hair='#1c1714', stubble=0.35,
        face=dict(width=1.03, jaw=1.03, chin=1.0, nose=0.92, nosew=1.1, bridge=0.8, crease=0.9, eyeh=5.1, lips=1.1, mouthw=26.5, fold=0.3, fat=0.2, smile=0.9),
        groom=dict(type='short', len=1.0, vol=1.1, sweep=-1.0, fringe=0.2, fade=0.7),
        top=dict(style='polo', kind='knit', col='#5c7f6a', hem=0.86, sleeve=0.36, vneck=0.035, ease=0.016, placket=True),
        bottom=dict(col='#4b5d75', kind='denim', loose=0.5),
        shoes=dict(kind='sneaker', col='#d0cdc6', sole='#d8d5ce'), extra=[extras.crossbody('#5a4636', -1)]),
    'hawker_m': dict(
        seed=83, build=0.5, accent='#6e5a4a', meta=dict(sex='m', age='adult', years=52, group='cn', outfits=['staff', 'worker'], build=0.5),
        skin='#b8886a', hair='#4a4644', browc='#3a3430', stubble=0.2, scalp=0.75,
        face=dict(width=1.02, jaw=1.0, nose=1.0, nosew=1.12, bridge=0.8, crease=0.5, eyeh=4.7, lips=0.95, fold=1.0, age=0.6, fat=0.2, smile=0.6),
        groom=dict(type='short', len=0.5, vol=0.3, sweep=1.0, fade=0.8, line=dict(front=185, side=125)),
        top=dict(style='tee', kind='knit', col='#d4d2cc', hem=0.86, sleeve=0.32, ease=0.016),
        bottom=dict(col='#3a3a3c', kind='twill', loose=0.7, crease=False),
        shoes=dict(kind='sneaker', col='#3a3a3c', sole='#55524e'), extra=[extras.apron('#6e5a4a'), extras.ballcap('#6e5a4a')]),
    'worker_m': dict(
        seed=89, build=0.3, accent='#3c4658', meta=dict(sex='m', age='adult', years=30, group='in', outfits=['worker'], build=0.3),
        skin='#96694f', hair='#1c1714', stubble=0.5, broww=1.1,
        face=dict(jaw=1.0, lean=0.4, nose=1.02, nosew=1.08, bridge=1.0, crease=1.0, eyeh=5.0, lips=1.1, fold=0.3, smile=0.5),
        groom=dict(type='short', len=0.5, vol=0.3, sweep=1.0, fade=0.8, line=dict(front=185, side=125)),
        top=dict(style='tee', kind='knit', col='#4a5a6e', vest='#c0a040', hem=0.86, sleeve=0.36, ease=0.018),
        bottom=dict(col='#6e6450', kind='twill', loose=0.8, ease=0.016, crease=False),
        shoes=dict(kind='leather', col='#4a3a2c', sole='#26211e', h=1.2), extra=[extras.ballcap('#3c4658')]),
}


CARDS = {'black': '#1c1714', 'brown': '#3a2a20', 'grey': '#6a6764', 'dark': '#4a4644'}


def card_colour(h):
    """Hair card textures are shared between characters of similar colour."""
    k = min(CARDS, key=lambda k: np.abs(hexc(CARDS[k]) - hexc(h)).sum())
    return k, CARDS[k]


def hair_curtain(gr, col):
    """Opaque under-layer following the groomed fall of long hair behind the head."""
    keep = ~gr['infront']
    G = gr['G'][keep]; ang = gr['a'][keep] % (2 * np.pi)
    bins = np.array_split(np.argsort(ang), 24)
    C = np.stack([G[b].mean(0) for b in bins], 1)[5:-3]
    C = C - norm((C - [0, 0, 0.01]) * [1, 0, 1]) * 0.008
    W = groom.hair_weights(C.reshape(-1, 3)).reshape(C.shape[:2] + (19,))
    s = Surf('curtain', C, W, look.hair_base(col, 3), 2, False, 0.6, inside=np.array([0, 1.45, 0.01]))
    s.sway = sm(1.55, 1.3, C[..., 1]) * 0.7; s.two = True
    return s


def hair_core(gr, col):
    """Solid core inside a ponytail or bun."""
    T = gr['G'][gr['tail'] > 0]
    c = T.mean(0)
    r = np.linalg.norm(T - c, axis=-1).mean(0) * 0.8
    if gr['bun']:
        P = extras.boxy(gr['tie'], np.array([0.034, 0.034, 0.028]), 10, 16, 1.0)
    else:
        P = extras.tube(c, 1.0, 12)
        r = r * np.r_[np.ones(len(r) - 2), 0.6, 0.1]
        P = c[:, None] + (P - c[:, None]) * r[:, None, None]
    W = np.broadcast_to(np.eye(19)[4], P.shape[:2] + (19,)).copy()
    s = Surf('core', P, W, look.hair_base(col, 3), 2, True, 0.6)
    if not gr['bun']: s.sway = sm(gr['tie'][1], gr['tie'][1] - 0.2, P[..., 1]) * 0.6
    return s

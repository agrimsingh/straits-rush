"""Lumi, Sunda colugo (Galeopterus variegatus)."""
import numpy as np
from ck.sculpt import Sculpt, norm
from ck import anatomy as A, body as Bd, parts as Pt
from ck.mesh import merge, mesh_sculpt
from ck.creature import Creature
from ck.rig import B
from ck.surface import col, mix, line_dist, blob
from ck.tex import sstep, sample_surface
from creatures import lumi_head as Hd
from creatures.lumi_head import HEAD
from creatures.lumi_kit import Kit, coat, tuft
from creatures.lumi_hands import hands
from creatures.lumi_membrane import add_membrane, paint_tufts
from creatures.lumi_gear import vest, tail

st = Bd.st


def posture(cr):
    cr.joint('clavicleR', (0.04, 0.77, 0.18))
    cr.joint('upperArmR', (0.14, 0.765, 0.18))
    cr.joint('foreArmR', (0.25, 0.55, 0.06))
    cr.joint('head', (0, 0.885, 0.165))


def trunk(sc):
    with sc.using(region='fur'):
        sc.sweep([st((0, 0.37, 0.17), 0.1, 0.07), st((0, 0.44, 0.18), 0.13, 0.105),
                  st((0, 0.55, 0.19), 0.125, top=0.115, bot=0.1), st((0, 0.67, 0.195), 0.122, 0.1),
                  st((0, 0.76, 0.19), 0.115, 0.09), st((0, 0.82, 0.185), 0.095, 0.082)],
                 up=(0, 0, -1), cap0=0.6, cap1=0.6, bone=['hips', 'spine', 'chest'], tag='torso', flow=(0, -1, 0))
        # soft slope from the neck over the shoulders
        sc.tube([(0.04, 0.86, 0.19), (0.085, 0.815, 0.19), (0.115, 0.775, 0.185)], [0.04, 0.034, 0.028], k=0.04, mirror=True,
                bone=['chest', 'clavicleR'], tag='torso', flow=(0.5, -1, 0.1))
        k = HEAD.s
        # the neck is buried in the drape that runs from the cheeks to the shoulders
        sc.sweep([st((0, 0.78, 0.19), 0.105, 0.085), st((0, 0.84, 0.18), 0.095, 0.08),
                  st(HEAD.p((0, -4.0, -2.4)), 4.9 * k, 4.4 * k), st(HEAD.p((0, -2.6, -2.0)), 4.5 * k, 4.1 * k),
                  st(HEAD.p((0, -1.0, -2.2)), 3.8 * k, 3.0 * k)],
                 up=(0, 0, -1), k=0.035, bone=['chest', 'neck', 'head'], tag='neck', flow=(0, -1, 0.2))


def limbs(sc):
    s, e, w = B['upperArmR'], B['foreArmR'], B['handR']
    with sc.using(region='fur'):
        sc.sweep([st(s + [-0.06, -0.01, 0.005], 0.03), st(s + (e - s) * 0.15 + [0.008, 0, 0], 0.03), st(s + (e - s) * 0.55, 0.026),
                  st(e, 0.022), st(e + (w - e) * 0.3, 0.022), st(e + (w - e) * 0.75, 0.017), st(w, 0.0155), st(w + (w - e) * 0.06, 0.012)],
                 k=0.035, mirror=True, bone=['upperArmR', 'foreArmR'], tag='arm', cap1=0.8, up=(1, 0, 0))
        h, kn, f = B['thighR'], B['shinR'], B['footR']
        sc.sweep([st(h + [0, 0.01, 0.02], 0.055), st(h + (kn - h) * 0.4, 0.045), st(kn, 0.03), st(kn + (f - kn) * 0.35, 0.026), st(f, 0.018)],
                 k=0.04, mirror=True, bone=['thighR', 'shinR'], tag='leg', cap1=0.6)
        return Bd.foot(sc, length=0.13, width=0.034, thick=0.02, toes=5, k=0.012)


def head_flow(P):
    L = HEAD.local(P); L[:, 0] = np.abs(L[:, 0])
    fl = norm((L - [0, -1.0, 8]) * [0.8, 0.7, 1] + [0, -1.5, -2])
    down = sstep(-2.5, -6, L[:, 1])[:, None]
    fl = norm(fl * (1 - down) + np.array([0.15, -1, -0.3]) * down)
    fl[P[:, 0] < 0, 0] *= -1
    return HEAD.d(fl)


def build():
    cr = Creature('lumi')
    cr.material.update(sheen=0.8, sheenColor='#fff0dc', wrap=0.6, catchlight=0.8)
    cr.tile_share = 0.36
    posture(cr)
    sc = Sculpt('body')
    trunk(sc)
    core = Sculpt('core'); trunk(core)
    toes = limbs(sc)
    Hd.skull(sc)
    eye = Hd.socket(sc)
    ear = Hd.ears(sc)
    mouth, tip = Hd.mouth(sc)
    with sc.using(region='fur'):
        sc.sweep([st((0, 0.42, 0.2), 0.08, 0.05), st((0, 0.43, 0.3), 0.075, 0.035), st((0, 0.45, 0.38), 0.06, 0.012)],
                 k=0.03, bone='hips', tag='rump', cap1=0.6)
    cr.bone('earR', 'head', HEAD.p(ear['base']), tip=HEAD.p(ear['c'] + ear['up'] * 1.2), mirror=True)
    cr.rig('earR', mirror=True, dir=tuple(norm(HEAD.d(ear['up']))), amount=0.6, maxAngle=0.3)
    with sc.using(HEAD):
        jaw = A.jaw(cr, sc, (0, -2.0, 1.2), mouth, open=0.16, reach=1.6)

    cr.detail_zone(HEAD.p((0, -0.8, 0.5)), 0.125, step=0.0013, share=0.55, tex_share=0.5)

    def paint(tx):
        P = tx.P
        L = tx.local(HEAD)
        x, y, z = L.T
        is_head = sstep(0.84, 0.9, P[:, 1])
        jit = (tx.noise(0.012, 3, 2) - 0.5) * 1.6
        body = coat(P, 0.9, 0)
        face = sstep(0.5, 3.5, z + jit)
        crown = sstep(-2.5, 1.5, y + jit)
        hc = coat(P, 0.55, 50, flecks=0.6 * (1 - face), patches=0.5 * (1 - face), pale=0.25 + 0.3 * crown)
        c = mix(body, hc, is_head)
        throat = is_head * sstep(-2.4, -4.2, y + jit) * sstep(-4, 0, z)
        belly = (1 - is_head) * sstep(-0.2, -0.7, tx.N[:, 2]) * sstep(0.13, 0.09, np.abs(P[:, 0])) * (P[:, 2] > 0.03)
        c = mix(c, col('#b0a690'), np.maximum(throat * 0.65, belly * 0.75))
        c = mix(c, col('#9c927e'), sstep(2.5, 5, z + jit * 0.4) * 0.5 * is_head)
        c = mix(c, col('#d8d2c0'), blob(L, (0, 2.3, 1.6), (0.45, 1.2, 0.8), 0.6) * 0.7)
        # eye: dark surround, then a pale ring of fur strongest below and outside
        d = Hd.opening(eye, L) + (tx.noise(0.004, 2, 6) - 0.5) * 0.25
        q = (L - eye.C) @ eye.Bm
        near = is_head * (np.linalg.norm(q, axis=1) < 5)
        c = mix(c, col('#4a453c'), sstep(1.9, 1.1, d) * 0.45 * near)
        low = 0.4 + 0.6 * sstep(0.6, -0.6, q[:, 1] - 0.4 * q[:, 0])
        c = mix(c, col('#cfc8b2'), sstep(0.85, 0.35, d) * low * near * 0.7)
        foot = tx.tag('foot', 0.004)
        c = mix(c, col('#6e665a'), foot * 0.7)
        tx.fill(c)
        tx.flow = norm(mix(tx.flow, head_flow(P), is_head))
        scale = 1.5 - 0.5 * is_head - 0.35 * sstep(2, 5, z)
        tx.fur(length=0.011, depth=0.8, clump=0.55, clump_len=0.02, contrast=0.17, tip=0.08, density=1.5,
               rough=0.72, rough_var=0.1, fuzz=0.9, gloss=0.2, scale=scale, jitter=0.1, tint='#cfc8b0')
        # lids: a thin dark margin above, fur inside the socket so closed eyes show no seam
        lidm = sstep(0.14, 0.05, d) * sstep(-0.12, -0.02, d) * near * (0.25 + 0.75 * sstep(-0.3, 0.4, q[:, 1]))
        tx.fill('#4a3e36', rough=0.5, fuzz=0.3, gloss=0.4, mask=lidm * 0.85)
        tx.fill('#a39c87', rough=0.75, fuzz=0.8, gloss=0.2, mask=sstep(-0.05, -0.2, d) * near)
        tx.grad *= (1 - lidm)[:, None]
        sock = sstep(0.5, 0.0, d) * near
        tx.ao = tx.ao + (np.maximum(tx.ao, 0.95) - tx.ao) * sock
        tx.occl = tx.occl + (1 - tx.occl) * sock
        # flat nose pad
        nq = (L - tip) / [0.9, 0.5, 0.9]
        nq[:, 0] *= 1 + 0.5 * np.clip(-nq[:, 1], 0, 1)
        nose = sstep(1.05, 0.85, np.linalg.norm(nq, axis=1))
        tx.fill('#5e4844', rough=0.38, fuzz=0, gloss=0.55, mask=nose)
        tx.grad *= (1 - nose)[:, None]
        tx.pores(nose, size=0.0015, depth=0.0001, dark=0.15)
        tx.shade(1 - 0.7 * sstep(0.1, 0.5, tx.cav) * nose)
        dm, tm = line_dist(L, mouth)
        tx.paint('#4a3832', sstep(0.2, 0.05, dm) * sstep(1.0, 0.6, tm), 0.75)
        # inner ear
        eq = (L - (ear['c'] + ear['up'] * 0.3)) @ ear['R']
        inner = sstep(1.0, 0.7, np.hypot(eq[:, 0] / 0.65, eq[:, 1] / 0.75)) * (eq[:, 2] > -0.15) * near_ear(L)
        tx.fill('#7d5a4e', rough=0.55, fuzz=0.4, gloss=0.35, mask=inner * 0.85)

    def near_ear(L):
        return (np.linalg.norm(L - ear['c'], axis=1) < 2).astype(float)

    cr.add_sculpt('body', sc, paint, step=0.004, skin_iters=12)
    jaw.add(cr, budget=200)
    Hd.eyes(cr, eye, lid='#a39c87')
    rng = np.random.default_rng(3)
    with sc.using(HEAD):
        R, _ = A.on_skin(sc, [(1.2 + 0.2 * i, -1.9 - 0.2 * (i % 2), 4.9 - 0.25 * i) for i in range(4)], origin=Hd.MOUTH_O)
    D = np.array([A.aim(65 + 6 * i, -5 - 8 * (i % 2)) for i in range(4)])
    Pt.whiskers(cr, HEAD.p(R), HEAD.d(D), rng.uniform(0.02, 0.035, 4), radius=0.0006, droop=0.25, color='#5a544a', tip='#9a9284', seg=3)
    Pt.claws(cr, merge([Pt.claw_mesh(p, d, 0.016, 0.004, bend=0.5, sides=4, seg=2) for p, d in toes]), color='#4a4038', tip='#a89a88')
    hand = hands(cr)
    vest(cr, core)
    tail(cr)
    sheets = add_membrane(cr, HEAD.p((3.4, -3.0, -2.2)))
    cr.rigopts['lumiWeb'] = dict(off=True, sheets=sheets, hand=hand, face=[round(float(v), 4) for v in HEAD.p((0, 0, 2))])
    fluff(cr, sc, eye, ear)
    return cr


def fluff(cr, sc, eye, ear):
    """Soft fur cards that break up the outline of head, neck and shoulders."""
    c = HEAD.p((0, -3, -1))
    m = mesh_sculpt(sc, 0.005, bounds=(c - [0.2, 0.16, 0.16], c + [0.2, 0.12, 0.16]))
    N0 = m.normals()
    L = HEAD.local(m.v); L[:, 0] = np.abs(L[:, 0])
    w = sstep(3.0, 1.0, L[:, 2]) * sstep(2.0, 2.8, np.linalg.norm(L - eye.C, axis=1)) * sstep(1.2, 1.8, np.linalg.norm(L - ear['c'], axis=1))
    w = w * sstep(0.835, 0.86, m.v[:, 1]) * (1 - 0.3 * sstep(1.5, 2.5, L[:, 1]))
    w = w * (np.abs(m.v[:, 0]) < 0.19)
    rng = np.random.default_rng(4)
    t, b, _ = sample_surface(m.v, m.f, 520, rng, w[m.f].mean(1))
    P = (m.v[m.f[t]] * b[..., None]).sum(1)
    N = norm((N0[m.f[t]] * b[..., None]).sum(1))
    D = head_flow(P) + rng.normal(0, 0.15, P.shape)
    D = norm(D - N * (D * N).sum(1, keepdims=True))
    Ls = rng.uniform(0.011, 0.017, len(P))
    lum = coat(P, 0.55, 50, pale=0.4)[:, 1]
    tone = (lum > np.median(lum)).astype(int)
    kit = Kit(cr)
    roots = {}

    def make(l):
        for i in range(len(P)):
            kit.add(tuft(P[i], N[i], D[i], Ls[i], 0.01, lift=0.16), 'head', (tone[i] / 2, 0, (tone[i] + 1) / 2, 1), mirror=False)
        out = kit.done()
        roots[0] = np.repeat(P, 6, 0)
        return out
    cr.add_mesh('fluff', make, lambda tx: paint_tufts(tx, ['#8a8572', '#a39d88']), tile=(96, 48), bone=lambda V: cr.skin_at(roots[0]),
                card=True, lods=(0,), ao=0.6)

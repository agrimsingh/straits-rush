"""Paint for the one-piece suit, driven by garment coordinates."""
import numpy as np
from .core import *
from .gear import BELT_Y
from .tex import Texels, grade, lum, text, box

ROUGH = {'woven': 0.8, 'quilted': 0.8, 'leather': 0.5, 'perforated': 0.55}


def sub(T, m):
    t = Texels.__new__(Texels)
    t.__dict__.update(T.__dict__)
    t.p, t.n, t.N = T.p[m], T.n[m], int(m.sum())
    for k in ('c', 'r', 'm', 'ao', 'h', 'rel', 'stiff'):
        setattr(t, k, getattr(T, k)[m].copy())
    return t


def merge(T, t, m):
    for k in ('c', 'r', 'm', 'ao', 'h', 'rel', 'stiff'):
        getattr(T, k)[m] = getattr(t, k)


def suit_painter(spec, rig, body, folds, strap_edge):
    S = spec['suit']
    G = lambda c: grade(c, rig.T['saturation'])
    base, pc, tc, dark, thread, prt = (G(S[k]) for k in ('base', 'panel', 'trim', 'dark', 'stitch', 'print'))
    soft = mix(thread, base, 0.3)
    hw = G(S['hardware'])
    fab, pat = S['fabric'], S['pattern']
    rough = ROUGH[fab]
    D = rig.T['drop']
    jacket = G(S['jacket']) if S['jacket'] else None
    jtrim = G(S['jacketTrim'])

    def finish(T, x, y, leather=False):
        if leather or fab in ('leather', 'perforated'):
            T.scan('creased', x, y, 0.6, col=0.05, hgt=0.0005, rgh=0.06)
            T.scan('leather', x, y, 0.7, col=0.04, hgt=0.0002, rgh=0.04)
            if fab == 'perforated' and not leather:
                k = 0.008
                cx, cy = x / k, y / k
                cy = cy + (np.floor(cx) % 2) * 0.5
                d = np.hypot(cx % 1 - 0.5, cy % 1 - 0.5)
                hole = sm(0.28, 0.15, d)
                T.shade(1 - 0.3 * hole)
                T.h -= hole * 0.0006
        else:
            T.scan('suit', x, y, 1.0, col=0.03, hgt=0.00008, rgh=0.04)
            T.scan('stretch', x * 0.8 + 0.3, y * 0.8, 2.5, col=0.02, hgt=0.0001, rgh=0.03)
            if fab == 'quilted':
                q = np.abs((y / 0.045) % 1 - 0.5) * 2
                T.h += (np.sqrt(1 - q * q) - 0.7) * 0.003
                T.ao *= 1 - 0.2 * sm(0.75, 1, q)
        # broad, faint unevenness of dyed cloth
        n = fbm(T.p * 6, 3.0, 2) - 0.5
        T.shade(1 + 0.08 * n)
        T.r += 0.06 * n

    def stretch(T, x, y, k):
        """Ribbed knit gusset, duller than the shell cloth."""
        T.scan('stretch', x, y, 1.0, col=0.08, hgt=0.0004, mask=k)
        rib = np.sin(y * 2 * np.pi / 0.007)
        T.h += 0.0005 * rib * k
        T.shade(1 + 0.1 * rib * k)

    def torso(T, c):
        p = T.p
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        th = c['th']
        front = np.cos(th) >= 0
        R = 0.137
        arc = np.abs(np.where(front, th, wrap(th - np.pi))) * R
        sx = np.where(front, -1, 1) * np.sign(th + 1e-9) * arc
        from_side = np.abs(np.pi / 2 - np.abs(th)) * R
        yy = y + D * sm(0.5, 0.75, y)  # design height independent of posture
        T.base(base, rough)
        F = front.astype(float)
        if pat == 'verticals':
            e = 0.108 - 0.018 * sm(0.52, 0.78, yy) + 0.004 * F
            top = yy - (0.80 - arc * 0.4)
            pd = np.maximum(e - arc, top)
            T.panel(pd, yy, pc, thread)
            T.stitch(pd, yy + arc, thread, 0.004, 1.0)
            T.put(tc, T.line(arc - (e - 0.013), 0.007) * T.fill(top))
            T.put(tc, T.line(arc - (e - 0.024), 0.0025) * T.fill(top) * 0.8 * F)
        elif pat == 'chevron':
            yk = np.where(front, 0.745, 0.77) + arc * 0.25 - yy
            for i in range(3):
                d = (yy - (0.665 - i * 0.05 + arc * 0.6)) * 0.86
                T.put(pc, T.fill(np.maximum(np.abs(d) - 0.013, arc - 0.17)) * F)
            T.put(pc, T.fill(np.abs((yy - (0.565 + arc * 0.5)) * 0.9) - 0.012) * (1 - F))
            T.panel(yk, arc, pc, thread)
            T.put(tc, T.line(yk - 0.009, 0.005))
            T.panel(0.15 - arc, yy, pc, thread)
        elif pat == 'yoke':
            yk = 0.735 + np.where(front, 0.03, -0.02) * gauss(arc, 0.07) - yy
            T.panel(yk, arc, pc, thread)
            T.put(tc, T.line(yk - 0.008, 0.006))
            T.panel(0.125 - arc, yy, pc, thread)
        elif pat == 'sash':
            d = np.abs((yy - 0.64) - x * 1.1) * 0.75
            T.panel(d - 0.04, sx, pc, thread)
            T.put(tc, T.line(d - 0.052, 0.008))
        elif pat == 'blocks':
            T.panel(0.625 - yy + arc * 0.2, arc, pc, thread)
            T.put(tc, T.line(0.64 - yy + arc * 0.2, 0.01))
            T.panel(0.13 - arc, yy, pc, thread)
        elif pat == 'retro':
            for i in range(3):
                T.put(tc if i == 1 else pc, T.line(arc - 0.06 - i * 0.016, 0.011))
        else:
            T.put(tc, T.line(arc - 0.07, 0.004))
            T.panel(0.14 - arc, yy, pc, thread)
        # tailoring
        T.seam(np.where(front, arc - (0.062 + 0.03 * sm(0.45, 0.75, yy)), np.maximum(np.abs(arc - (0.062 + 0.03 * sm(0.45, 0.75, yy))), yy - 0.62)), yy, soft, 0.004, 0.85, 0.0012, 0.003)
        T.seam(yy - (0.79 - np.maximum(0, arc - 0.05) * 0.3), arc, soft, 0.004, 0.9, 0.0015, 0.004)
        ins = T.panel(from_side - 0.014 + np.maximum(0, yy - 0.62) * 0.5 + (np.maximum(0, 0.6 - yy) * 0.4 if body.straps else 0), yy, dark, None, 0.97, raise_=-0.0015)
        stretch(T, th * R, yy, ins)
        # front: placket, zip, prints
        pl = T.fill(arc - 0.011) * F * sm(0.42, 0.43, yy)
        T.h += 0.0012 * pl
        T.rel += 0.004 * sm(0.016, 0.006, arc) * F * sm(0.42, 0.44, yy)
        T.stitch(arc - 0.011, yy, thread, 0.003, F)
        # piping along the placket, zip teeth and pull
        pipe = T.line(arc - 0.011, 0.0028) * F * sm(0.42, 0.43, yy)
        T.put(pc if lum(base) < 0.6 else dark, pipe)
        T.h += 0.001 * pipe
        zp = T.fill(arc - 0.0035) * F * sm(0.42, 0.43, yy)
        T.put(dark * 0.7, zp, 0.6)
        tooth = ((yy / 0.005 + (x > 0) * 0.5) % 1 < 0.55) * T.fill(arc - 0.0024) * zp
        T.put(hw * 0.85, tooth * 0.9)
        T.h += 0.0008 * tooth
        pull = T.fill(box(x, yy - 0.765, 0.005, 0.011, 0.002)) * F
        T.put(hw, pull, 0.35, 0.9)
        T.h += 0.002 * pull
        if jacket is None and pat != 'chevron':
            diag = S['harness'] == 'diagonal'
            # lettering is projected flat so it keeps its proportions, and stays clear of the strap
            fx = -x
            tx, ty, px_, py, wmax = (0.052, 0.758, 0.054, 0.728, 0.056) if diag else (-0.06, 0.735, 0.058, 0.735, 0.07)
            T.put(prt, text(spec['sponsor'], fx - px_, yy - py, 0.014, wmax, 'bold') * F, 0.6)
            if spec['label']:
                T.panel(np.where(front, box(fx - tx, yy - ty, 0.028, 0.0105, 0.003), 1.0), fx + yy, dark, thread, 0.7, 0.001, 0.004)
                T.put((0.8, 0.8, 0.78), text(spec['label'], fx - tx, yy - ty, 0.011, 0.046, 'plain') * F)
        # back
        Bk = 1 - F
        T.seam(np.where(front, 1.0, yy - 0.455), arc, thread)
        if jacket is None:
            ink = 0.92 + 0.08 * noise(p * 300)
            ch = pat == 'chevron'
            off = 0.008 if S['harness'] == 'diagonal' else 0.0
            bx = x + off
            T.put(prt, text(spec['label'], bx, yy - (0.722 if ch else 0.748), 0.024, 0.12, 'bold') * Bk * ink, 0.6)
            if spec['number']:
                T.put(prt, text(str(spec['number']), bx + off * 0.2, yy - 0.672, 0.058 if ch else 0.072, 0.12, 'heavy', 0.15) * Bk * ink, 0.6)
        if S['belt']:
            T.put(dark, T.fill(np.abs(y - BELT_Y) - 0.02), 0.85)
        if jacket is not None:
            jk = T.panel(0.60 - yy, arc, jacket, jtrim, 0.5, 0.004)
            T.put(jtrim, T.line(yy - 0.612, 0.008))
            finish(T, th * R, yy, True)
        else:
            finish(T, th * R, yy)

    def arm(T, c):
        s, a = c['sa'], c['aa']
        C = 0.27
        cm = a / (2 * np.pi) * C
        am = np.abs(cm)
        out = cm * body.arm_out
        r0, j, e = body.arm_s0, body.arm_sj, body.arm_se
        sl = jacket if jacket is not None else (pc if S['sleeves'] == 'panel' else base)
        T.base(sl, 0.5 if jacket is not None else rough)
        if jacket is None:
            stretch(T, cm, s, T.panel(C / 2 - am + 0.004 - 0.024 * sm(r0 + 0.08, r0 + 0.17, s) * sm(j + 0.06, j - 0.04, s), s, dark, None, 0.97, raise_=-0.0015))
        T.seam(C / 2 - am - 0.06, s, soft, 0.004, 0.85, 0.001, 0.003)
        T.seam(s - (r0 + 0.045 + 0.012 * np.cos(a)), cm, thread, 0.004, 0.9, 0.0014, 0.0045)
        alt = base if S['sleeves'] == 'panel' else pc
        if jacket is not None:
            T.put(base, T.line(s - (r0 + 0.13), 0.022))
            T.put(jtrim, T.line(s - (r0 + 0.152), 0.006))
            T.put(jtrim, T.line(out + 0.02, 0.005) * sm(r0 + 0.16, r0 + 0.17, s))
        elif pat == 'verticals' or S['sleeves'] == 'split':
            w = 0.03 - 0.012 * sm(r0, e, s)
            T.panel(np.maximum(np.abs(out - 0.03) - w, r0 + 0.07 - s + np.abs(out - 0.03) * 0.8), s, alt, thread)
            T.put(tc, T.line(out - 0.03 - w - 0.009, 0.005))
        elif pat == 'chevron':
            T.panel(s - (r0 + 0.045 + 0.012 * np.cos(a)), cm, alt, thread)
            for i in range(3):
                T.put(tc if i == 2 else alt, T.fill(np.abs(s - (r0 + 0.095 + i * 0.034) + np.abs(out - 0.03) * 0.7) - (0.004 if i == 2 else 0.011)))
            T.panel(np.maximum(np.maximum(np.abs(out - 0.025) - 0.04, j + 0.05 - s), s - (e - 0.05)), s, alt, thread)
        elif pat in ('yoke', 'blocks'):
            T.panel(s - (r0 + 0.07), cm, alt, thread)
            T.put(tc, T.line(s - (r0 + 0.08), 0.008))
            T.panel(np.maximum(np.abs(out - 0.03) - 0.012, j - s), s, alt)
        else:
            T.put(alt, T.line(out - 0.02, 0.016))
            T.put(tc, T.line(out - 0.045, 0.008))
        # padded elbow reinforcement
        T.pad(np.hypot(am * 0.9, (s - j) * 0.65) - 0.032, cm + s, sl * 0.82, soft, rough - 0.2, 0.005)
        if jacket is None and pat != 'chevron':
            bd = np.hypot(out - 0.03, s - (r0 + 0.12)) - 0.017
            T.panel(bd, cm + s, dark, thread, 0.7, 0.001, 0.004)
            # embroidered wave mark
            T.put((0.8, 0.8, 0.78) if lum(tc) < 0.3 else tc, T.line(out - 0.03 + np.sin((s - r0) * 160) * 0.004, 0.008) * T.fill(bd + 0.007))
        cf = T.panel(e - 0.035 - s, cm, jtrim if jacket is not None else dark, soft, 0.92)
        T.h += 0.0004 * np.sin(cm * 1500) * cf
        finish(T, cm, s, jacket is not None)

    def leg(T, c):
        s, a = c['sl'], c['al']
        C = 0.44
        cm = a / (2 * np.pi) * C
        am = np.abs(cm)
        out = cm * body.leg_out
        r0, j, e = body.leg_s0, body.leg_sj, body.leg_se
        T.base(base, rough)
        T.seam(np.maximum(np.abs(out - 0.035), 0.11 - np.abs(s - j) if S['knees'] else -1.0), s, soft, 0.004, 0.6, welt=0.003)
        if pat == 'retro':
            for i in range(2):
                T.put(tc if i else pc, T.line(out - 0.07 - i * 0.022, 0.014))
        else:
            T.panel(np.abs(out - 0.09) - 0.028, s, pc, thread)
            T.put(tc, T.line(out - 0.052, 0.006))
        if S['knees']:
            T.pad(np.hypot(am * 0.85, (s - j - 0.01) * 0.62) - 0.05, cm + s, pc if pat == 'verticals' else dark, thread, rough - 0.2, 0.0045)
        stretch(T, cm, s, T.panel(np.maximum(C / 2 - am - 0.05, np.abs(s - (r0 + 0.12)) - 0.2), s, dark, None, 0.97, raise_=-0.0015))
        T.panel(e - 0.02 - s, cm, dark, soft, 0.95, raise_=0.004)
        T.shade(1 - 0.1 * sm(e - 0.15, e, s))
        finish(T, cm, s)

    def regions(T, c):
        # a clean armhole line instead of the raw field boundary
        reg = c['w'].argmax(1)
        hole = c['sa'] - (body.arm_s0 + 0.03 + 0.012 * np.cos(c['aa']))
        outer = np.abs(T.p[:, 0]) - (body.rig.S[0] - 0.012)
        reg = np.where((reg == 1) & (hole < 0) & (outer < 0.02), 0, reg)
        reg = np.where((reg == 0) & (outer > 0) & (T.p[:, 1] > body.rig.S[1] - 0.12) & (c['F'][:, 1] < 0.03), 1, reg)
        for i, fn in enumerate((torso, arm, leg)):
            m = reg == i
            if m.any():
                t = sub(T, m)
                fn(t, {k: v[m] for k, v in c.items()})
                merge(T, t, m)

    def relief(T, c):
        """Displacement the mesh carries: main folds, seams, panels and the press of the straps."""
        regions(T, c)
        p = T.p
        e = strap_edge(p)
        free = sm(0.0, 0.03, e)
        f = folds.eval(c) * free * (1 - 0.8 * T.stiff)
        keep = sm(body.collar_y + 0.005, body.collar_y - 0.03, p[:, 1]) * sat(sm(0.31, 0.36, p[:, 1]) + (p[:, 2] < -0.1))
        keep = keep * mix(1.0, sm(body.arm_se - 0.04, body.arm_se - 0.08, c['sa']), c['w'][:, 1])
        # cloth sinks under each strap and swells beside it
        press = (-0.007 * sm(0.02, -0.006, e) + 0.0035 * gauss(e - 0.028, 0.018)) * mix(0.4, 1.0, sm(body.collar_y, body.collar_y - 0.06, p[:, 1]))
        if S['belt']:
            press = press + 0.005 * gauss(p[:, 1] - BELT_Y - 0.05, 0.028) * c['w'][:, 0] * free
        Fs = np.sort(c['F'], 1)
        keep = keep * sm(0.0, 0.02, Fs[:, 1] - Fs[:, 0])
        return f + np.clip(T.rel, -0.004, 0.01) * free * keep + press

    def paint(T):
        c = body.coords(T.p)
        regions(T, c)
        e = strap_edge(T.p)
        free = sm(0.0, 0.03, e) * (1 - 0.8 * T.stiff)
        f = folds.eval(c) * free
        w = folds.fine(c) * free
        T.h += w
        cav = sat(-f / 0.007)
        crest = sat(f / 0.01)
        T.ao *= (1 - 0.4 * cav) * (1 - 0.3 * sat(-w / 0.002))
        T.shade(1 - 0.14 * cav + 0.05 * crest - 0.1 * sat(-w / 0.002))
        p = T.p
        rel = body.back(np.abs(p[:, 0]), p[:, 1]) * sm(0.0, 0.06, p[:, 2] - c['zc']) * c['w'][:, 0]
        T.shade(1 + np.clip(rel * 4, -0.1, 0.06))
        T.ao *= 1 - sat(-rel / 0.012) * 0.4
        # soft contact shadow along every strap
        u = sm(0.03, 0.0, e)
        T.ao *= 1 - 0.65 * u
        T.shade(1 - 0.35 * u * u)
        # light wear where the suit rubs: elbows and seat
        wear = gauss(c['sa'] - body.arm_sj, 0.04) * sat(np.cos(c['aa'])) * c['w'][:, 1]
        T.c += (lum(T.c)[:, None] * 1.1 - T.c) * (0.25 * wear)[:, None]
        T.r = np.clip(T.r, 0.3, 1)
    paint.relief = relief
    return paint

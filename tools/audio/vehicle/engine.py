"""Cycle-accurate combustion engine model.

Every firing in the loop is placed by crank angle. Each cylinder has its own strength, timing
and header length, and each cycle varies a little. Blowdown pulses plus gated combustion noise
run through a fixed exhaust response (pipe reflections, chambers, silencer), which is the same
at every rpm. Intake, valvetrain and body layers are added, then the fixed body/EQ.
Real engine recordings add mechanical texture (and, for the low engines, re-timed cycles).
All processing is circular so each loop is an exact whole number of engine cycles.
"""
import numpy as np

import dsp as d
import rec
from dsp import SR

L = True  # loops throughout


def pulse_shape(sec, rise=0.12, neg=0.3):
    """Asymmetric pressure pulse: sharp blowdown front, longer decay, small rebound."""
    n = max(16, d.N(sec * 4))
    t = d.T(n)
    tr, td = sec * rise, sec
    p = (1 - np.exp(-t / tr)) * np.exp(-t / td)
    p /= p.max()
    q = (t / (sec * 1.6)) ** 2 * np.exp(2 - t / (sec * 0.8))
    return d.fade(p - neg * q, 0, sec)


def exhaust_ir(e, r):
    """Fixed exhaust path: reflections in tailpipe and collector, chamber bumps, silencer loss."""
    n = d.N(0.12)
    c = e.get('c', 520.0)  # speed of sound in hot gas
    ir = np.zeros(n)
    for length, refl, k in e['pipes']:
        dly = 2 * length / c
        g = 1.0
        for i in range(k):
            pos = i * dly * SR
            j = int(pos)
            if j >= n - 200:
                break
            w = d.N(0.00015 * (1 + i * 0.6)) + 4
            ir[j:j + w] += g * np.hanning(w) / (w / 2)
            g *= refl
    for f, tau, a in e.get('chambers', []):
        ir += d.modal(r, 0.12, [(f, tau, a)])[:n]
    # radiation from the open end: partial differentiation
    ir = ir - e.get('rad', 0.85) * d.lp(ir, e.get('radf', 900), 1)
    return ir


def layout(e, u):
    """Choose cycle count and exact sample length near the target rpm. Returns (n, cycles, hz)."""
    r0, r1 = e['rpm']
    rpm = r0 * (r1 / r0) ** u
    stroke = e.get('stroke', 4)
    cps = rpm / 60 / (stroke / 2)
    target = e.get('len', 2.2)
    cycles = max(int(e.get('mult', 1)), int(round(cps * target / e.get('mult', 1))) * e.get('mult', 1))
    n = int(round(cycles / cps * SR))
    hz = len(e['fire']) * cycles * SR / n
    return n, cycles, hz


def render(e, name, u, on, r=None):
    r = r or d.rng(f'{name}-{u}-{on}')
    fixed = d.rng(f'{name}-fixed')  # per-engine character, identical in every layer
    n, C, hz = layout(e, u)
    fire = np.array(e['fire'], float) / 720.0 if e.get('stroke', 4) == 4 else np.array(e['fire'], float) / 360
    ncyl = len(fire)
    per = n / C
    gap = SR / hz / SR

    cyl_amp = 1 + fixed.uniform(-1, 1, ncyl) * e.get('spread', 0.15)
    cyl_off = fixed.uniform(-1, 1, ncyl) * e.get('skew', 0.004)
    hdr = np.array(e.get('hdr', 0.4 + fixed.uniform(-0.05, 0.05, ncyl)))

    jit = e.get('jit_on', 0.08) if on else e.get('jit_off', 0.3)
    jit *= 1.6 - 0.9 * u
    # slow hunting of the governor / load
    hunt = d.wobble(r, n, 3.0)

    order = np.tile(np.arange(ncyl), C)
    base = (np.repeat(np.arange(C), ncyl) + fire[order] + 0.1) * per
    wob = np.interp(base % n, np.arange(n), hunt)
    pos = base + (cyl_off[order] + wob * e.get('hunt', 0.004) * (1.5 - u)) * per
    pos = pos + r.standard_normal(len(pos)) * per / ncyl * (e.get('tjit', 0.012) if on else 0.025) * (1.5 - u)
    pos += hdr[order] / 500 * SR
    amp = cyl_amp[order] * np.maximum(0.1, 1 + jit * r.standard_normal(len(pos))) * (1 + 0.05 * wob)
    if not on:
        # overrun: mostly pumping, occasional weak burns
        weak = r.random(len(pos)) < e.get('misfire', 0.25)
        amp = amp * np.where(weak, 0.35, 1.0)

    # blowdown: partly crank-angle, partly fixed time
    w = min(e.get('wmax', 0.006), max(e.get('wmin', 0.0008), gap * e.get('duty', 0.28)))
    rise = e.get('rise', 0.15) * (1.0 if on else 3.0)
    P = pulse_shape(w, rise, e.get('neg', 0.3))
    P2 = pulse_shape(w * 1.5, rise * 1.4, e.get('neg', 0.3))
    sel = r.random(len(pos))
    ex = d.conv(d.place(n, pos, amp * (sel > 0.3), L), P, L) + d.conv(d.place(n, pos, amp * (sel <= 0.3), L), P2, L)

    # combustion turbulence riding on each pulse
    gate = d.conv(d.place(n, pos, amp, L), pulse_shape(w * 1.6, 0.1, 0), L)
    gnorm = gate / (np.percentile(gate, 99) + 1e-9)
    comb = d.bp(r.standard_normal(n), e.get('comb_lo', 400), e.get('comb_hi', 3500), 2, L)
    comb = d.un(comb) * gnorm * e.get('rasp', 0.12) * (1.0 if on else 0.4)

    # each burn has its own texture, so the upper harmonics shimmer instead of droning
    tex = np.zeros(n)
    grp = r.integers(0, 4, len(pos))
    for g in range(4):
        k = d.N(min(0.03, max(0.006, gap * 1.5)))
        ir_t = d.bp(r.standard_normal(k), 500, 4000) * np.exp(-d.T(k) / (k / SR / 3))
        sel_g = grp == g
        tex += d.conv(d.place(n, pos[sel_g], amp[sel_g], L), ir_t, L)
    tex = d.un(tex) * d.rms(ex) * e.get('tex', 0.5) * (1.0 if on else 0.4)

    pops = np.zeros(n)
    if not on and e.get('pops', 0) and u > 0.1:
        k = r.poisson(e['pops'] * n / SR * (0.5 + u))
        pp = r.choice(pos, k) + gap * SR * r.uniform(0.2, 0.6, k)
        pa = r.uniform(0.8, 1.8, k) * e.get('pop_amp', 1.8)
        ppulse = pulse_shape(0.0025, 0.06, 0.5) * 1
        pops = d.conv(d.place(n, pp, pa, L), ppulse, L)
        pops = pops + d.conv(d.place(n, pp, pa * 0.4, L), d.burst(r, 0.05, 0.008, 500, 4500), L)

    src = ex + comb + tex
    ir = exhaust_ir(e, d.rng(f'{name}-ex'))
    drive = e.get('drive', 1.2) * (0.7 + 0.6 * u) * (1 if on else 0.5)
    y = d.conv(d.satp(src, drive), ir, L)
    cut = (e['cut'][0] + (e['cut'][1] - e['cut'][0]) * u) * (1 if on else e.get('off_cut', 0.4))
    y = d.lp(y, cut, 2, L)
    exhaust = d.un(y)

    # overrun burble and flow hiss
    flow = d.noise(r, n, [(80, -40), (300, 0), (1500, -6), (5000, -16), (14000, -40)])
    flow = flow * (0.7 + 0.5 * np.clip(gnorm, 0, 2)) * (1 + 0.15 * d.wobble(r, n, 12))

    # intake
    ipos = pos - 0.45 * per
    iamp = amp if on else amp * 0.5
    iw = min(0.012, gap * 0.5)
    ip = d.conv(d.place(n, ipos, iamp, L), pulse_shape(iw, 0.5, 0.2), L)
    igate = ip / (ip.max() + 1e-9)
    ih = e.get('intake', 350)
    inoise = d.un(d.res(r.standard_normal(n), ih, 3, L) + 0.6 * d.res(r.standard_normal(n), ih * 2.3, 4, L))
    intake = d.un(ip) + d.un(d.res(ip, ih, 4, L)) * 0.8 + inoise * igate * 0.5
    intake = d.un(d.lp(intake, 1800, 2, L))

    # valvetrain: ticks at valve events exciting head casting modes
    tpos = np.concatenate([base + per * o for o in (0.22, 0.55, 0.78)])
    tpos = tpos + r.standard_normal(len(tpos)) * 8
    ta = r.lognormal(0, 0.4, len(tpos))
    mf = d.rng(f'{name}-metal')
    cast = d.modal(mf, 0.04, d.plate(mf, *e.get('metal', (900, 4500)), 18, 0.008, 0.004, -0.4))
    cast = cast + d.fit(d.nb(mf, 0.8, 1500, 6000) * 0.3, len(cast))
    ticks = d.un(d.conv(d.place(n, tpos, ta, L), cast, L))

    # chassis / body resonance excited by crank forces
    bf = d.rng(f'{name}-body')
    body_ir = d.modal(bf, 0.1, d.plate(bf, *e.get('body', (120, 1200)), 24, 0.012, 0.006, -0.2))
    body = d.un(d.conv(ex, body_ir, L))

    g_ex = 1.0
    g_in = e.get('g_in', 0.35) * (1 if on else 0.35)
    g_tk = e.get('g_tk', 0.07) * (1 if on else 1.3)
    g_fl = e.get('g_fl', 0.06) * (0.6 + u) * (1 if on else 1.2)
    g_bd = e.get('g_bd', 0.3)
    out = g_ex * exhaust + g_in * intake + g_tk * ticks + g_fl * d.un(flow) + g_bd * body

    for extra in e.get('extras', []):
        out = out + extra(e, r, n, u, on, hz, pos, amp, per, C)

    # Broadband mechanical texture taken from a real engine recording.
    src_name, lvl = e.get('real', ('eng_lift', 0.5))
    tex_r = rec.bed(src_name, n, semis=round(-2 + 5 * u, 1), at=(u * 7) % 2)
    tex_r = d.un(d.hp(rec.residual(tex_r), 250, 2, L))
    tex_r = tex_r * (0.75 + 0.5 * np.clip(gnorm, 0, 1.5))
    out = d.un(out) + lvl * d.un(tex_r) * (1 if on else 0.8)
    if 'cyc' in e:  # recorded cycles re-timed onto this loop's firing grid
        cname, f0, per_cyc, clvl = e['cyc']
        out = out + clvl * rec.psola(r, cname, f0, n, C * per_cyc)

    # Voicing. The harmonic ladder follows the firing frequency, so pitch reads clearly through
    # the gears, and a broad fixed formant curve keeps the character of the body.
    out = shape(out, e, hz, u, on)
    if pops.any():
        out = out + d.hp(pops, 150, 2, L) / (np.abs(pops).max() + 1e-9) * e.get('pop_lvl', 5.0)
    out = out + 0.18 * np.roll(d.lp(out, 2500, 1, L), d.N(0.0071))
    out = d.comp(out, 1, 2.2, rel=0.05, loop=L)
    # Same fundamental phase in every layer, so crossfades add instead of cancelling.
    cyc = round(hz * n / SR)
    ph = np.angle(np.fft.rfft(out)[cyc])
    out = np.roll(out, int(round(ph / (2 * np.pi) * n / cyc)))
    return d.un(out), hz


def shape(x, e, hz, u, on):
    """Pull each firing harmonic toward a planned ladder and the gaps between them with it."""
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    P = np.abs(X) ** 2
    sub = e.get('sub', 0.5)  # grid in units of the firing frequency
    grid = hz * sub
    K = int(min(9000, 40 * hz) / grid)
    ks = np.arange(1, K + 1)
    fk = ks * grid
    c = np.concatenate([[0], np.cumsum(P)])
    lo = np.searchsorted(f, fk - grid / 2)
    hi = np.searchsorted(f, fk + grid / 2)
    have = 10 * np.log10((c[hi] - c[lo]) + 1e-12)
    h = fk / hz
    slope = e.get('slope', 6.0) - e.get('open', 2.0) * (u - 0.6)  # dB per octave of harmonic number
    if not on:
        slope += e.get('off_slope', 3.5)
    want = -slope * np.log2(np.maximum(h, 1))
    is_h = np.abs(h - np.round(h)) < 0.01
    want = want + np.where(is_h & (h >= 1), 0, e.get('sublvl', -11))
    want = want + np.where(h < 1, e.get('lowsub', 0), 0)
    fs, gs = zip(*e['formant'])
    want = want + np.interp(np.log(fk), np.log(fs), gs)
    if not on:
        want = want + np.interp(np.log(fk), np.log([300, 800, 2000, 5000]), [0, -2, -5, -8])
    amt = e.get('shape', 0.85)
    diff = want - have
    diff -= np.median(diff[(fk > 100) & (fk < 3000)])
    g = np.clip(diff * amt, -24, 16)
    # no single partial may carry more than `cap` of the energy
    cap = e.get('cap', 0.28)
    for _ in range(6):
        pw = 10 ** ((have + g) / 10)
        over = pw / pw.sum() / cap
        g = g - 10 * np.log10(np.maximum(over, 1))
    # smooth the correction above the first dozen harmonics so noise isn't combed
    sm = np.convolve(np.pad(g, 3, mode='edge'), np.ones(7) / 7, 'valid')
    w = np.clip((fk - 1200) / 1500, 0, 1)
    g = g * (1 - w) + sm * w
    G = np.interp(f, fk, g)
    G = G + np.interp(np.log(np.maximum(f, 1)), np.log([20, 40, 60, 6000, 10000, 16000]), [-40, -12, 0, 0, -10, -40])
    return d.un(np.fft.irfft(X * d.db(G), n))


# ------------------------------------------------------------------ character layers
def whistle(f0, f1, lvl, bw=0.12):
    """Breathy airflow tone (lattice or turbo), kept soft and noisy."""
    def fn(e, r, n, u, on, hz, pos, amp, per, C):
        c = (f0 + (f1 - f0) * u) * (1 + 0.02 * d.wobble(r, n, 2))
        y = d.un(d.sweep_noise(r, n, c, bw, True))
        return y * lvl * (0.4 + 0.6 * u) * (1 if on else 0.3)
    return fn


def turbine(mult, lvl):
    def fn(e, r, n, u, on, hz, pos, amp, per, C):
        f = hz * mult * (1 + 0.004 * d.wobble(r, n, 3))
        ph = d.loop_phase(f, n)
        y = np.sin(ph) + 0.3 * np.sin(2 * ph)
        y = d.un(y) * (1 + 0.25 * d.wobble(r, n, 30, 5))
        air = d.un(d.res(r.standard_normal(n), hz * mult, 10, L))
        return (0.6 * y + 0.6 * air) * lvl * (0.5 + 0.5 * u) * (1 if on else 0.4)
    return fn


def knock(lo, hi, tau, lvl, count=10, off=0.0, spread=0.3, many=1, jitter=0.0, keep=1.0):
    """A struck body on each firing: diesel knock, wooden hull, loose steel panels."""
    def fn(e, r, n, u, on, hz, pos, amp, per, C):
        fx = d.rng(f'knock{lo}{hi}')
        p = np.concatenate([pos + (off + r.uniform(0, jitter + 1e-6, len(pos)) * (j > 0 or many > 1)) * per for j in range(many)])
        a = np.tile(amp, many) * r.lognormal(0, spread, len(p))
        y = np.zeros(n)
        for g in range(3):
            ir = d.modal(fx, tau * 6, d.plate(fx, lo, hi, count, tau, tau * 0.5, -0.3))
            s = slice(g, None, 3)
            y += d.conv(d.place(n, p[s], a[s], L), ir, L)
        return d.un(y) * lvl * (1 if on else keep)
    return fn


def E(**k):
    base = dict(spread=0.25, skew=0.006, jit_on=0.14, jit_off=0.35, duty=0.3, rise=0.08, neg=0.35, rasp=0.2, drive=1.8,
                pipes=[(0.9, -0.4, 5), (0.4, -0.35, 4)], chambers=[(480, 0.004, 0.04), (900, 0.003, 0.04)],
                cut=(3000, 5500), intake=450, g_in=0.4, g_tk=0.25, g_fl=0.16, g_bd=0.35, rad=0.93, radf=400,
                formant=[(50, -6), (100, -1), (300, 0), (700, 2), (1500, 2), (3000, -1), (6000, -8)])
    base.update(k)
    return base


ENGINES = {
    # Inline four: rounded thrum.
    'quayside': E(rpm=(1800, 7600), fire=[0, 180, 360, 540], slope=6.0, sublvl=-9, real=('eng_lift', 0.4), tex=0.3, rasp=0.14, g_fl=0.1, g_tk=0.18, steps=[0.0, 0.2, 0.4, 0.62, 0.92],
                  off_steps=[0.0, 0.3, 0.62, 0.9], len=2.4),
    # High-revving two-stroke single with air whistling through the lattice.
    'breezeblock': E(rpm=(3000, 9600), stroke=2, fire=[0], mult=2, jit_on=0.18, slope=5.0, sublvl=-9, real=('eng_d4', 0.4), duty=0.22, rise=0.05,
                     drive=2.6, rasp=0.22, tex=0.4, pipes=[(0.6, -0.5, 6)], intake=700, g_tk=0.3,
                     formant=[(60, -14), (150, -6), (400, 0), (1000, 3), (2000, 1), (3500, -4), (6000, -12)],
                     extras=[whistle(1300, 2100, 0.22, 0.1)]),
    # Smooth inline six with a soft turbine layer.
    'channel-gt': E(rpm=(1500, 6600), fire=[0, 120, 240, 360, 480, 600], sub=0.5, spread=0.12, jit_on=0.06, tjit=0.005,
                    slope=5.0, sublvl=-13, cap=0.4, real=('eng_lift', 0.4), duty=0.4, rise=0.15, drive=1.3, rasp=0.1, tex=0.25, g_tk=0.12, g_fl=0.12,
                    formant=[(60, -8), (150, -1), (500, 1), (1200, 2), (2500, 0), (6000, -9)],
                    extras=[turbine(5.0, 0.2), whistle(1500, 2600, 0.1, 0.2)]),
    # Slow single-cylinder diesel in a wooden hull.
    'tongkang': E(rpm=(1500, 4200), fire=[0], slope=5.0, sublvl=-12, real=('eng_lift', 0.2), cyc=('eng_lift', 21, 1, 1.2), tex=0.25, sub=0.5, duty=0.12, wmax=0.007, jit_on=0.15,
                  pipes=[(1.4, -0.45, 5)], intake=250, g_tk=0.2, metal=(500, 2500), body=(120, 600),
                  formant=[(30, -14), (60, -2), (120, 4), (300, 2), (600, -3), (1200, -10), (2500, -18), (5000, -28)],
                  extras=[knock(220, 900, 0.018, 0.7, 6, 0.05, keep=0.7), knock(900, 2200, 0.005, 0.2, 8, 0.0, keep=0.6)]),
    # Raspy 270-degree twin with overrun pops.
    'louvre': E(rpm=(2200, 8800), fire=[0, 270], slope=5.0, sublvl=-5, real=('eng_jawa', 0.4), lowsub=3, duty=0.25, rise=0.05, drive=3.0, rasp=0.35,
                tex=0.45, pops=7, pop_lvl=6.0, off_slope=3.5, jit_on=0.16,
                formant=[(50, -8), (120, 0), (400, 1), (1000, 3), (2000, 1), (3500, -5), (6000, -13)]),
    # Gruff turbo-diesel four with rattling steel panels.
    'hauler': E(rpm=(1100, 4000), fire=[0, 180, 360, 540], slope=4.5, sublvl=-6, real=('eng_lift', 0.3), cyc=('eng_lift', 21, 2, 0.8), spread=0.35, jit_on=0.16, drive=2.4,
                duty=0.25, rise=0.05, rasp=0.3, tex=0.6, pipes=[(1.5, -0.45, 5), (0.6, -0.4, 4)], intake=300,
                formant=[(30, -12), (60, -2), (110, 3), (250, 2), (600, 0), (1200, -3), (2500, -9), (5000, -18)],
                extras=[knock(700, 2600, 0.006, 0.3, 12, keep=0.8), knock(300, 1800, 0.02, 0.3, 14, 0.1, 0.8, 2, 0.2, keep=1.2),
                        whistle(1800, 2800, 0.08, 0.12)]),
}

STEPS = [0.0, 0.32, 0.62, 0.92]
OFF_STEPS = [0.15, 0.65]


def steps(name, load):
    e = ENGINES[name]
    return e.get('steps', STEPS) if load == 'on' else e.get('off_steps', OFF_STEPS)


def layer_gain(u, on):
    """Per-layer trim in dB on top of the level-matched files."""
    return round(float(-5 + 5 * np.sqrt(u) if on else -8 + 4 * u), 1)

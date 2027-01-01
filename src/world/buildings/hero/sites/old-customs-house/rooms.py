"""Materials, painted boards and furnished dining rooms of Customs House."""
import math, os
import numpy as np
import cv2
import art, views
from props import stand, table, stool, setting, sofa, pendant, card

SERIF = lambda: art.font('robotoserif/RobotoSerif[GRAD,opsz,wdth,wght].ttf', 600, wdth=50)
SANS = lambda: art.font('oswald/Oswald[wght].ttf', 500)

# wall, floor, seat, wood, light colour, power, kind
TENANTS = [
    ('#c9b9a2', '#8a6c55', '#7b4a38', '#6b4c38', '#ffc890', 1.0, 'bar'),
    ('#d6d0c4', '#9a9086', '#4e5c52', '#8a6a4c', '#ffd9ae', .9, 'dine'),
    ('#8c7b6a', '#6a5646', '#a07a48', '#4e3a2c', '#ffc58a', .85, 'bar'),
    ('#b9bcb4', '#8a8680', '#5a4e46', '#7a6450', '#ffe2c4', .75, 'dine'),
    ('#c4a892', '#7a6250', '#6e4a4c', '#5e4634', '#ffd0a0', .9, 'kitchen'),
    ('#6f6258', '#5a4a40', '#8a6a50', '#4a382c', '#ffb878', .8, 'dine'),
    ('#8a4a40', '#4a3c36', '#6a2e2a', '#3a2c26', '#ff5a40', 1.1, 'bar'),
]


def cached(name, fn):
    f = f'{art.OUT}/{name}.png'
    return f if os.path.exists(f) and not os.environ.get('REART') else fn()


def shelf_art():
    r = np.random.default_rng(3); w, h = 512, 256; im = np.ones((h, w, 3), np.float32) * art.hexc('#6a4a30')
    im *= np.linspace(.7, 1.2, h)[:, None, None]
    for j in range(4):
        y = 60 + j * 62; im[y:y + 5] = art.hexc('#3a2a1e'); im[y + 5:y + 9] = (1, .8, .55); x = 6
        while x < w - 14:
            bw, bh = int(r.integers(8, 13)), int(r.integers(28, 46)); c = art.hexc(['#b07a30', '#5a7a40', '#c8c0b0', '#8a3026', '#d0a050', '#40607a'][r.integers(6)]) * r.uniform(.7, 1.2)
            im[y - int(bh * .65):y, x:x + bw] = c; im[y - bh:y, x + bw // 3:x + bw - bw // 3] = c * .8; im[y - int(bh * .45):y - int(bh * .2), x + 1:x + bw - 1] = (.85, .8, .7)
            x += bw + int(r.integers(2, 8))
    return art.save('shelf', im)


def mural_art():
    """Loose painted shapes in the colours of the rooftop mural: grey ground, yellow foot, red and black figure."""
    r = np.random.default_rng(8); w, h = 512, 400; C = lambda c: tuple(map(float, art.hexc(c)))
    im = np.ones((h, w, 3), np.float32) * art.hexc('#6a6a68')
    def blob(x, y, sx, sy, c, n=18, j=.25):
        a = np.linspace(0, 6.283, n, endpoint=False); rr = 1 + r.uniform(-j, j, n)
        cv2.fillPoly(im, [np.stack([x + sx * rr * np.cos(a), y + sy * rr * np.sin(a)], 1).astype(np.int32)], C(c), cv2.LINE_AA)
    blob(120, 330, 190, 110, '#c9a23a'); blob(330, 90, 190, 110, '#b8452e'); blob(250, 60, 90, 60, '#d07a30')
    blob(360, 210, 130, 160, '#2a2828'); blob(370, 190, 80, 95, '#cfc6b8', j=.1); blob(380, 170, 85, 55, '#2a2828')
    blob(470, 300, 60, 120, '#b08a3a'); blob(250, 250, 60, 90, '#a83a2c')
    for _ in range(40):
        x, y = int(r.uniform(180, 500)), int(r.uniform(20, 380))
        cv2.ellipse(im, (x, y), (int(r.uniform(10, 60)), int(r.uniform(8, 40))), r.uniform(0, 180), 0, r.uniform(80, 260), C(['#1e1c1c', '#d8d0c0', '#c0502e', '#d0a840'][r.integers(4)]), int(r.integers(3, 9)), cv2.LINE_AA)
    im *= (.9 + .1 * cv2.GaussianBlur(r.random((h, w)).astype(np.float32), (0, 0), 6) * 4 - .15)[..., None]
    return art.save('mural', cv2.GaussianBlur(im, (0, 0), 1.5))


def picture_art(i):
    r = np.random.default_rng(20 + i); n = 128; im = np.ones((n, n, 3), np.float32) * .15
    pal = [['#c9b48e', '#7a5a40', '#3e5058'], ['#8a9a8a', '#d8cfb8', '#a0603e'], ['#d0c4b0', '#40506a', '#b08a50']][i]
    im[8:-8, 8:-8] = art.hexc(pal[0])
    for j in range(5): cv2.circle(im, (int(r.uniform(30, 98)), int(r.uniform(30, 98))), int(r.uniform(10, 28)), tuple(map(float, art.hexc(pal[1 + j % 2]))), -1, cv2.LINE_AA)
    return art.save(f'pic{i}', im)


def menu_art(i):
    r = np.random.default_rng(40 + i); w, h = 256, 192
    bg = ['#1e1a18', '#20302c', '#e8e2d6'][i]; im = np.ones((h, w, 3), np.float32) * art.hexc(bg)
    if i == 0:
        m = art.text_mask('KITCHEN', SANS(), 200, 50, .1, False)[..., None]; im[50:100, 28:228] = im[50:100, 28:228] * (1 - m) + art.hexc('#d8503a') * m
        im[120:126, 60:196] = .7
    elif i == 1:
        for j in range(6):
            c = (int(50 + (j % 3) * 78), int(55 + (j // 3) * 82)); cv2.circle(im, c, 32, (.85, .82, .75), -1, cv2.LINE_AA)
            cv2.circle(im, c, 22, tuple(map(float, art.hexc(['#b0602a', '#6a8a3a', '#c8a040', '#8a3a2a'][j % 4]))), -1, cv2.LINE_AA)
    else:
        for j in range(9): im[30 + j * 16, 30:int(r.uniform(120, 226)), :] = .3
    return art.save(f'menu{i}', im)


def checker_art():
    """Patchwork of plain and battened panels on the west wall."""
    w, h = 430, 512; im = np.zeros((h, w, 3), np.float32)
    for j in range(8):
        for i in range(5):
            c = art.hexc(['#b49c80', '#a08060', '#c8c0b2', '#8a725c'][(i + j * 2 + (j // 3)) % 4]); y0, x0 = j * 64, i * 86
            im[y0:y0 + 64, x0:x0 + 86] = c
            if (i + j) % 2: im[y0:y0 + 64:8, x0:x0 + 86] = c * .7; im[y0 + 1:y0 + 64:8, x0:x0 + 86] = c * .8
            im[y0:y0 + 64, x0:x0 + 2] = c * .6
    return art.save('checker', im)


def solar_art():
    n = 256; im = np.ones((n, n, 3), np.float32) * art.hexc('#26303e')
    for i in range(0, n, 32): im[i:i + 2] = art.hexc('#5a6470'); im[:, i:i + 2] = art.hexc('#5a6470')
    im[:5] = im[-5:] = .7; im[:, :5] = im[:, -5:] = .7
    return art.save('solar', im)


def green_art():
    s = art.Sprite(256, 512, 11); r = s.r
    for i in range(2600):
        c = art.hexc(['#3e5a26', '#56702c', '#2e4420', '#6a7a34'][r.integers(4)]) * (.6 + .6 * i / 2600)
        s.leaf(r.uniform(-10, 266), r.uniform(-10, 522), r.uniform(10, 20), r.uniform(0, 6.28), c)
    return art.save('greenwall', s.c + (s.a[..., None] < .3) * art.hexc('#1c2614'))


def model_sprite(name, model, w, h, px=160, gain=1., rot=0, s=1.):
    return views.sprite(art.OUT, name, lambda q: q.prop(model, rot=rot, s=s), w, h, px, 24, gain)


def materials(k):
    M = k.material
    M('wall', '#e4e3df', .82, tex='painted_plaster_wall', size=2.4, con=.35, bump=.5, bevel=.03, wear=.6)
    M('trim', '#e4e3df', .8, tex='painted_plaster_wall', size=2.4, con=.3, bump=.4, bevel=.025, wear=.5)
    M('frame', '#b4b7b6', .45, .2, dens=.5)
    M('frame2', '#8f9194', .45, .2, dens=.5)
    M('dark', '#2c2e31', .5, .1, dens=.5)
    M('steel', '#a4a6a6', .4, .6, dens=.5)
    M('bronze', '#5e4a3c', .5, .2, dens=.6)
    M('louvre', '#a2a5a6', .5, .1)
    M('void', '#1c1d1e', .9)
    M('screen', '#d6d2ca', .6, .05, tex='painted_concrete_02', con=.3, wear=.6, dens=.9)
    M('screenback', '#a8a49c', .8, wear=.5)
    M('batten', '#c8b8a0', .7, wear=.4, dens=.6); M('battenback', '#8c7c68', .8)
    M('roof', '#b4b1aa', .9, tex='concrete_wall_008', size=3, con=.8, wear=.8, dens=.25)
    M('deck', '#80695a', .7, tex='wood_planks', size=2, con=1, dens=.35, flat=.2)
    M('glass', '#c8d4d4', clear=.12); M('smoke', '#8a9494', clear=.6)
    M('rail', '#c0d0cc', clear=.14)
    M('lamp', '#f0e6d6', .5, emit='#ffd7a6', glow=6, dens=.5)
    M('bulb', '#e8dccb', .5, emit='#ffc27a', glow=10, dens=1.)
    M('neon', '#c8b8d8', .5, emit='#9a50ff', glow=8, dens=1.)
    M('bark', '#6e6254', .9, tex='palm_tree_bark', size=1, con=1.2, dens=.6)
    M('wood', '#7a5c44', .6, tex='teak_veneer', size=1, con=.8, dens=.6)
    M('mint', '#a4bdb6', .35, dens=.6)
    M('soil', '#3a3028', .95, dens=.3)
    M('seat', '#3a3836', .6, dens=.6)
    M('rattan', '#8a7058', .8, dens=.6)
    M('cushion', '#8a5048', .9, dens=.6)
    for i, c in enumerate(('#a39c92', '#98938c', '#aca69c')): M(f'cloth{i}', c, .9, tex='rough_linen', size=1, con=.5, bump=.3, wear=.3, dens=.5)
    M('navy', '#34405e', .9, tex='rough_linen', size=1, con=.5, dens=.5)
    M('awning', '#4a4c50', .9, tex='rough_linen', size=1, con=.5, dens=.4)
    M('core', '#26331c', .9, dens=.3)
    leaf = dict(alpha=True, leaf=.25, dens=2.2)
    M('shrub0', '#ffffff', .6, image=cached('shrub0', lambda: art.shrub('shrub0', '#4a662c', seed=1)), **leaf)
    M('shrub1', '#ffffff', .6, image=cached('shrub1', lambda: art.shrub('shrub1', '#58702e', seed=5)), **leaf)
    M('bloom', '#ffffff', .6, image=cached('bloom', lambda: art.shrub('bloom', '#4a662c', '#a85a70', seed=7)), **leaf)
    M('trail', '#ffffff', .6, image=cached('trail', lambda: art.shrub('trail', '#4a662c', '#a85a70', seed=3, trail=True)), **leaf)
    M('fan', '#ffffff', .55, image=cached('fan', lambda: art.fan('fan', '#5f7c2a')), **leaf)
    # CC0 models rendered to sprites
    M('pot3d', '#ffffff', .6, image=model_sprite('pot3d', 'potted_plant_02', .9, .9, 128, 1.3), **leaf)
    M('ring3d', '#ffffff', .5, image=model_sprite('ring3d', 'lifebuoy', .8, .85, 96, 1.2), alpha=True, dens=2.)
    M('gold', '#a89878', .4, .4, emit='#ffc94a', glow=3, dens=2.2)
    M('ink', '#4a3a32', .5, .1, emit='#ffd27a', glow=3, dens=2.2)
    M('inkw', '#a8a6a2', .5, emit='#fff0dc', glow=2.5, dens=2.2)
    M('mural', '#ffffff', .8, image=cached('mural', mural_art), dens=1.2)
    M('checker', '#ffffff', .8, image=cached('checker', checker_art), dens=.6)
    M('greenwall', '#ffffff', .8, image=cached('greenwall', green_art), dens=.8)
    M('solar', '#ffffff', .3, .1, image=cached('solar', solar_art), dens=.5)
    M('plant', '#bdbbb5', .6, wear=.6, dens=.4)
    for i, (bg, fg, t) in enumerate((('#3f86c8', '#f4f0e0', 'KINKI'), ('#3a78c0', '#f4f4f4', 'SUPER LOCO'), ('#2a2220', '#e8d8c0', 'SABAI'), ('#1f2226', '#e8e4dc', 'ROOFTOP'))):
        f = cached(f'tenant{i}', lambda: art.board(f'tenant{i}', 256, 160, bg, [(t, .3, .62, None), ('CUSTOMS HOUSE', .7, .8, None)], SANS(), fg))
        M(f'board{i}', '#ffffff', .5, image=f, eimage=f, emit='#ffffff', glow=1.2, dens=1.4)
    for i in range(3):
        f = cached(f'menu{i}', lambda: menu_art(i)); M(f'menu{i}', '#ffffff', .5, image=f, eimage=f, emit='#ffffff', glow=.8, dens=1.2)
    indoor(k)


def indoor(k):
    M = lambda n, c, r=.7, **kw: k.material(n, c, r, indoor=1, dens=kw.pop('dens', .4), **kw)
    for i, (w, f, s, wd, l, p, _) in enumerate(TENANTS):
        M(f'iw{i}', w, .85, tex='plastered_wall_04', con=.5, bump=.2)
        M(f'if{i}', f, .45, tex='wood_floor', size=2, con=1, flat=.2, dens=.3)
        M(f'is{i}', s, .9, dens=.6); M(f'it{i}', wd, .5, tex='teak_veneer', size=1, con=.8)
        M(f'il{i}', '#fff0dc', .5, emit=l, glow=8, dens=.8)
    M('iceil', '#5a524a', .9, dens=.25); M('idark', '#2a2826', .5); M('iware', '#e0dcd4', .3); M('imarble', '#bdb6aa', .3)
    M('ibrass', '#8a6c44', .4, metal=.5); M('isteel', '#9a9c9c', .4, metal=.4); M('ired', '#a02a20', .5, emit='#ff3020', glow=1.5)
    f = cached('shelf', shelf_art); M('ishelf', '#ffffff', .4, image=f, eimage=f, emit='#ffffff', glow=.7, dens=.9)
    for i in range(3): M(f'ipic{i}', '#ffffff', .6, image=cached(f'pic{i}', lambda: picture_art(i)), dens=.7)
    M('ileaf', '#ffffff', .6, image=cached('spikes', lambda: art.spikes('spikes')), alpha=True, dens=1.5)
    M('icurt', '#b8ad9c', .95, tex='rough_linen', size=1, con=.6)


def room(k, x0, x1, y0, y1, z, depth, ti, power=1., sides=True, front=1.3, rows=1, shell=True):
    """Furnished room behind a facade opening at depth z. In a full-detail-only kit, CC0 furniture replaces the scripted props."""
    w, f, s, wd, l, p, kind = TENANTS[ti % len(TENANTS)]; t = ti % len(TENANTS); r = k.rng; real = k.mode == 'hi'
    W, zb, c = x1 - x0, z - depth, (x0 + x1) / 2
    if shell:
        with k.using(f'if{t}'): k.quad((x0, y0, z), (x1, y0, z), (x1, y0, zb), (x0, y0, zb))
        with k.using('iceil'): k.quad((x0, y1, zb), (x1, y1, zb), (x1, y1, z), (x0, y1, z))
    with k.using(f'iw{t}'):
        k.rect(x0, y0, x1, y1, zb)
        if sides: k.reveal(x0, y0, x1, y1, zb, z, 'b t')
    with k.reuse(f'in{t}'):
        with k.using(f'it{t}'):
            for x in np.arange(x0 + 1.2, x1 - .6, 2.4): k.box(x - .08, y1 - .22, zb, x + .08, y1, z, skip='+y +z -z')
            if kind != 'kitchen': k.box(x0, y0, zb, x1, y0 + .95, zb + .05, skip='-z -y -x +x')
    if kind == 'bar' and W > 3.4:
        bw = min(W - 1, 5.)
        with k.using('ishelf'), k.reuse('shelf'): k.rect(c - bw / 2, y0 + 1.0, c + bw / 2, min(y1 - .4, y0 + 2.9), zb + .07, fit=True)
        with k.using(f'it{t}'): k.box(c - bw / 2, y0, zb + 1.0, c + bw / 2, y0 + 1.05, zb + 1.55, skip='-y -z')
        with k.using('imarble'): k.box(c - bw / 2 - .05, y0 + 1.05, zb + .95, c + bw / 2 + .05, y0 + 1.1, zb + 1.65, skip='-y')
        if real: k.fprop('wine_bottles_01', c - .8, y0 + 1.1, zb + 1.3); k.fprop('wine_bottles_01', c + .9, y0 + 1.1, zb + 1.3)
        with k.reuse(f'in{t}'):
            for x in np.arange(c - bw / 2 + .4, c + bw / 2 - .2, .8):
                if real: k.fprop('bar_chair_round_01', x, y0, zb + 2.0, r.uniform(0, 360))
                else:
                    with stand(k, x, y0, zb + 2.0): stool(k, f'is{t}', 'idark')
    elif kind == 'kitchen':
        with k.using('isteel'):
            k.box(x0 + .5, y0, zb, x1 - .5, y0 + .9, zb + .7, skip='-y -z'); k.box(x0 + .8, y0 + 2.0, zb, x1 - .8, y0 + 2.6, zb + .8, skip='+y -z')
            k.box(x1 - 1.4, y0, zb + .7, x1 - .5, y0 + 2.0, zb + 1.4, skip='-y -z')
        with k.using(f'it{t}'): k.box(x0 + .6, y0, zb + 1.8, x1 - 1.6, y0 + 1.0, zb + 2.4, skip='-y')
    else:
        with stand(k, c, y0, zb + .4): sofa(k, W - .8, f'is{t}', f'it{t}')
        for x in np.arange(x0 + 1.3, x1 - .8, 2.5):
            with k.using(f'ipic{r.randrange(3)}'), k.reuse('pic'): k.rect(x - .45, y0 + 1.45, x + .45, y0 + 2.35, zb + .03, fit=True)
    n = max(1, int(W / 2.1))
    with k.reuse(f'in{t}'):
        for row in range(rows):
            for i in range(n):
                x = x0 + (i + .5) * W / n + r.uniform(-.2, .2); d = z - front - row * 2.2 - r.uniform(0, .5)
                with stand(k, x, y0, d, r.uniform(-20, 20) + 90 * (i % 2)):
                    if real:
                        table(k, f'it{t}', 'idark', .8, .8, round_=bool(t % 2))
                        for a in (0, 180):
                            with k.at(rot=a + r.uniform(-10, 10)): k.prop('dining_chair_02' if t % 3 else 'modern_arm_chair_01', 0, .68, 0)
                        k.prop('potted_plant_04', 0, 0, .75)
                    else: setting(k, f'it{t}', f'is{t}', 'idark', 2 if (i + row) % 3 else 4, 'iware')
                with stand(k, x, y0 + 2.05 + r.uniform(0, .2), d): pendant(k, 'ibrass' if t % 2 else 'idark', f'il{t}', y1 - y0 - 2.1)
        with stand(k, x0 + .5, y0, z - .6):
            if real: k.prop('potted_plant_02', s=1.5)
            else:
                with k.using('idark'): k.cyl(0, 0, .2, 0, .45, 8, .25)
                with k.using('ileaf'):
                    for a in (0, 1.6): card(k, (0, 0, 1.0), 1.0, 1.3, a)
    nl = max(1, round(W / 3.5))
    for i in range(nl):
        x = x0 + (i + .5) * W / nl
        k.light((x, y1 - .35, z - depth * .45), 55 * p * power * (W / nl) / 3.5, l, 'AREA', (x, y0, z - depth * .45), dims=(1.5, 1.5))
        with k.using(f'il{t}'), k.reuse('lamp'): k.quad((x - .1, y1 - .01, z - 2.6), (x + .1, y1 - .01, z - 2.6), (x + .1, y1 - .01, z - 2.4), (x - .1, y1 - .01, z - 2.4))
    k.light((c, y1 - .4, zb + 1.0), 25 * p * power, l, 'AREA', (c, y0 + 1, zb), dims=(min(W - .5, 4), .3))

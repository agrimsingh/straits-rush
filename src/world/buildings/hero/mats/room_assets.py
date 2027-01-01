"""Prepares the textures, screen and artwork images, and CC0 props used by the Blender room renderer."""
import json, os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import fetch, prints
from common import WORK, HIGH, lin, srgb, lum, load, save, norm01

# key: (source, metres per tile)
TEX = {
    'plaster': ('plastered_wall_04', 2.0), 'carpet': ('Carpet012', 1.2), 'carpet2': ('Carpet016', 1.0),
    'ceiling': ('OfficeCeiling001', 2.4), 'oak': ('oak_veneer_01', 1.0), 'walnut': ('american_walnut_veneer', 1.0),
    'floorwood': ('laminate_floor_02', 1.7), 'marble': ('Marble021', 1.6), 'marble2': ('Marble016', 1.6),
    'stone': ('marble_01', 1.5), 'terrazzo': ('Terrazzo013', .5), 'leaves': ('Moss002', 1.0), 'stonewall': ('Tiles143', 2.4), 'concrete': ('concrete_wall_008', 2.7),
    'fabric': ('Fabric030', .5), 'leather': ('Leather026', .6), 'tiles': ('Tiles107', 1.2), 'brick': ('Bricks059', 1.5),
    'metal': ('Metal009', .8), 'cfloor': ('concrete_floor_worn_001', 3.0),
    'planks': ('wood_floor', 1.7), 'oldplanks': ('wood_floor_worn', 2.0), 'terracotta': ('terracotta_floor_tiles', 2.08),
    'lime': ('plastered_wall_03', 4.0), 'check': ('gingham_check', .6), 'jacquard': ('floral_jacquard', .6),
}
MODELS = ['potted_plant_01', 'potted_plant_02', 'potted_plant_04', 'pachira_aquatica_01', 'modern_arm_chair_01',
          'mid_century_lounge_chair', 'coffee_table_round_01', 'dining_chair_02', 'modern_wooden_cabinet',
          'ceramic_vase_01', 'ceramic_vase_02', 'ceramic_vase_03', 'ceramic_vase_04', 'stationery_supplies',
          'wine_bottles_01', 'cardboard_box_01', 'power_box_01', 'utility_box_01',
          'korean_fire_extinguisher_01', 'croissant', 'calathea_orbifolia_01',
          'chinese_armchair', 'chinese_cabinet', 'chinese_chandelier', 'chinese_console_table',
          'chinese_screen_panels', 'chinese_sofa', 'chinese_stool', 'chinese_tea_table', 'ceiling_fan',
          'antique_ceramic_vase_01', 'tea_set_01', 'plastic_crate_02', 'plastic_thermos',
          'metal_jug', 'wall_clock', 'gallinera_chair', 'vintage_cabinet_01', 'vintage_day_bed', 
          'ornate_mirror_01']
# framed photographs cropped from CC0 panoramas: (id, yaw 0..1)
ART = [('mossy_forest', .3), ('kiara_1_dawn', .6), ('lakeside_sunrise', .2), ('autumn_forest_01', .7), ('table_mountain_1', .4), ('venice_dawn_1', .5)]
ONYX = 'Onyx006'
D = f'{WORK}/roomassets'

# High tier: photographed scans in place of procedural ones, plus a few extra surfaces and props.
HIGH_TEX = {
    'leaves': ('Moss001', 1.0), 'fabric': ('poly_wool_herringbone', .55),
    'leather': ('fabric_leather_02', .6), 'tiles': ('Tiles039', 1.6), 'brick': ('red_brick_03', 1.5), 'metal': ('Metal063', 1.2),
    'parquet': ('herringbone_parquet', 2.0), 'browntile': ('brown_floor_tiles', 1.9), 'bigtile': ('large_floor_tiles_02', 3.0),
    'fingertile': ('long_white_tiles', 1.27), 'granite': ('granite_tile', 2.3), 'brocade': ('quatrefoil_jacquard_fabric', .6),
    'wear': ('scuffed_cement', 1.6), 'plaster': ('painted_plaster_wall', 2.0), 'marble': ('Marble012', 1.6),
}
# Spread of linear albedo each surface is held to indoors. Painted walls stay quiet; floors and joinery show their grain.
SPREAD = {'plaster': .04, 'lime': .05, 'bigtile': .08, 'granite': .1, 'ceiling': .08, 'carpet2': .2, 'cfloor': .16, 'concrete': .15, 'marble': .07,
          'floorwood': .2, 'walnut': .18, 'oak': .18, 'wear': .07, 'metal': .12}
HIGH_MODELS = ['book_encyclopedia_set_01', 'desk_lamp_arm_01', 'clipboard', 'brass_vase_01', 'brass_vase_03', 'carrot_cake',
               'strawberry_chocolate_cake', 'wooden_bowl_01', 'utility_box_02', 'marble_bust_01', 'mantel_clock_01',
               'vintage_grandfather_clock_01', 'fancy_picture_frame_01', 'plastic_crate_03', 'pot_enamel_01']
BASE_TEX, BASE_MODELS = dict(TEX), list(MODELS)
if HIGH:
    TEX.update(HIGH_TEX); MODELS += HIGH_MODELS


def prep(key):
    src, size = TEX[key]
    f = fetch.texture(src, '2k' if HIGH and size >= 1.2 else '1k')
    n = 2048 if HIGH and size >= 1.6 else 1024
    a = lin(load(f['diff'], n))
    mean = a.reshape(-1, 3).mean(0)
    # stored at a fixed mean so the renderer can tint any surface to a chosen albedo; chroma noise is damped
    rel = a / np.maximum(mean, 1e-4); l = lum(a)[..., None] / lum(mean)
    if HIGH and key in ('brick', 'fabric', 'leather'):  # lift scans that read flat indoors
        g = min(2.5, max(1, (.22 if key == 'brick' else .12) / (l.std() + 1e-4))); l = np.maximum(1 + (l - 1) * g, .1); rel = np.maximum(1 + (rel - 1) * g, .1)
    if HIGH and key in SPREAD:
        g = np.clip(SPREAD[key] / (l.std() + 1e-4), .3, 3)
        l = 1 + .7 * np.tanh((l - 1) * g / .7); rel = 1 + .7 * np.tanh((rel - 1) * g / .7)
        if key in ('wear', 'metal', 'plaster', 'ceiling'): rel = np.repeat(l, 3, -1)
    save(srgb((l + (rel - l) * (.35 if HIGH else .25)) * .4), f'{D}/{key}_c.jpg')
    r = load(f['arm'], n)[..., 1] if 'arm' in f else load(f['rough'], n, True) if 'rough' in f else np.full((n, n), .5, np.float32)
    save(np.clip(.5 + (r - r.mean()) / (r.std() + 1e-3) * .15, 0, 1), f'{D}/{key}_r.jpg')
    if HIGH and 'disp' in f: save(norm01(load(f['disp'], n, True)), f'{D}/{key}_h.jpg')
    return key, size


def screen(k, rng):
    W, H = 320, 180
    dark = k % 3 == 0
    bg, fg = ((28, 34, 44), (150, 165, 185)) if dark else ((225, 230, 236), (110, 118, 130))
    im = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(im)
    acc = [(50, 110, 200), (40, 150, 120), (200, 110, 50), (120, 80, 180)][k % 4]
    d.rectangle((0, 0, W, 14), fill=acc); d.rectangle((0, 14, 60, H), fill=tuple(int(c * .8) for c in bg))
    if k % 2:
        for i in range(10):
            h = int(rng.integers(20, 100)); d.rectangle((80 + i * 22, 160 - h, 94 + i * 22, 160), fill=acc)
    else:
        for j in range(12):
            d.rectangle((75, 26 + j * 12, 75 + int(rng.integers(80, 230)), 31 + j * 12), fill=fg)
    im.save(f'{D}/screen{k}.png')


def art(k):
    src, yaw = ART[k]
    P = cv2.imread(fetch.hdri(src, '4k' if HIGH else '2k'), cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32)
    H, W = P.shape[:2]; w = W // 5
    c = np.roll(P, -int(yaw * W), 1)[int(H * .5 - w / 3):int(H * .5 - w / 3) + w * 2 // 3, :w]
    c = c / (np.percentile(lum(c), 60) + 1e-6) * .25
    c = c / (1 + c)
    if k % 3 == 2: c = np.repeat(lum(c)[..., None], 3, -1)
    c = np.pad(c, ((w // 14, w // 14), (w // 14, w // 14), (0, 0)), constant_values=.8)
    save(srgb(c), f'{D}/art{k}.png')


# Patterned encaustic tiles: (ground, motif, accent) in sRGB.
PATTERNS = [((214, 204, 184), (62, 104, 104), (160, 84, 60)), ((206, 196, 176), (120, 70, 56), (70, 84, 96)),
            ((220, 214, 200), (84, 110, 140), (176, 140, 80))]


def pattern(k):
    """Seamless 4 x 4 field of patterned floor tiles, stored in full colour."""
    g, a, b = PATTERNS[k]
    n = 512; c = (np.arange(n, dtype=np.float32) + .5) / n * 2 - 1
    x, y = np.meshgrid(c, c); r = np.hypot(x, y); th = np.arctan2(y, x)
    cx, cy = 1 - abs(x), 1 - abs(y); rc = np.hypot(cx, cy); tc = np.arctan2(cy, cx)
    img = np.empty((n, n, 3), np.float32); img[:] = g
    pet = 4 if k != 1 else 8
    img[r < .5 + .16 * np.cos(pet * th)] = a
    img[r < .3 + .1 * np.cos(pet * th + np.pi)] = g
    img[r < .14] = b
    img[rc < .42 + .1 * np.cos(8 * tc)] = b
    img[rc < .24] = g
    img[rc < .12] = a
    d = abs(x) + abs(y)
    img[(abs(d - 1) < .035) & (r > .7)] = a
    img[np.minimum(cx, cy) < .012] = (120, 114, 104)
    big = np.tile(img / 255, (4, 4, 1))
    rng = np.random.default_rng(k)
    tone = np.kron(rng.uniform(.93, 1.05, (4, 4)), np.ones((n, n)))[..., None]
    grain = lum(lin(load(fetch.texture('plastered_wall_04', '1k')['diff'], 1024)))
    grain = (grain / grain.mean())[..., None] ** .5
    out = cv2.resize(lin(big * tone).astype(np.float32), (1024, 1024), interpolation=cv2.INTER_AREA)
    mean = out.reshape(-1, 3).mean(0)
    out = (mean + (out - mean) * .7) * grain  # worn cement tiles
    save(srgb(out), f'{D}/pattern{k}_c.jpg')
    save(np.clip(.5 + (grain[..., 0] - 1) * 2, 0, 1), f'{D}/pattern{k}_r.jpg')
    return f'pattern{k}', .8


def menu(k, rng):
    """Backlit hawker menu board: dish photographs suggested by shapes, with no lettering."""
    W, H = 768, 256
    bg = [(236, 226, 200), (150, 30, 26), (232, 180, 50), (30, 70, 60)][k]
    im = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 54), fill=[(160, 36, 30), (230, 180, 60), (40, 40, 40), (220, 210, 180)][k])
    food = [(214, 150, 60), (150, 80, 40), (230, 220, 190), (190, 60, 30), (120, 150, 70), (220, 180, 110)]
    for i in range(5):
        x = 12 + i * 152
        d.rectangle((x, 66, x + 138, 200), fill=(70, 52, 40) if i % 2 else (96, 74, 56))
        d.ellipse((x + 14, 80, x + 124, 186), fill=(238, 236, 230))
        d.ellipse((x + 30, 96, x + 108, 170), fill=food[int(rng.integers(6))])
        for _ in range(7):
            px, py = int(rng.integers(40, 90)) + x, int(rng.integers(106, 152))
            d.ellipse((px, py, px + 12, py + 10), fill=food[int(rng.integers(6))])
        d.rectangle((x + 20, 214, x + 118, 228), fill=(60, 50, 44) if sum(bg) > 450 else (230, 220, 200))
    im.filter(ImageFilter.GaussianBlur(1.5)).save(f'{D}/menu{k}.png')


def scroll(k, rng):
    """Hanging scroll with an ink-wash suggestion of hills."""
    W, H = 256, 512
    im = Image.new('RGB', (W, H), (120, 104, 80) if k else (70, 84, 80)); d = ImageDraw.Draw(im)
    d.rectangle((28, 60, W - 28, H - 50), fill=(214, 204, 180))
    x = np.arange(28, W - 28)
    for j, tone in enumerate((170, 130, 80)):
        ph = rng.uniform(0, 6, 3)
        y = 230 + j * 70 - 60 * np.sin(x / 37 + ph[0]) * np.sin(x / 61 + ph[1]) - 8 * np.sin(x / 9 + ph[2])
        d.polygon([(28, H - 50)] + list(zip(x.tolist(), y.tolist())) + [(W - 29, H - 50)], fill=(tone + 20, tone + 14, tone))
    d.rectangle((W - 64, H - 100, W - 48, H - 84), fill=(160, 40, 30))
    im.filter(ImageFilter.GaussianBlur(2)).save(f'{D}/scroll{k}.png')


def sources(high=False):
    tex = {**BASE_TEX, **HIGH_TEX} if high else BASE_TEX
    return sorted({s for s, _ in tex.values()} | set(BASE_MODELS) | set(HIGH_MODELS if high else []) | {a for a, _ in ART} | {ONYX} | (set(prints.SCANS) if high else set()))


def main():
    os.makedirs(D, exist_ok=True)
    sizes = dict(fetch.pmap(prep, TEX))
    sizes.update(fetch.pmap(pattern, range(len(PATTERNS))))
    models = dict(zip(MODELS, fetch.pmap(fetch.model, MODELS)))
    rng = np.random.default_rng(5)
    for k in range(6): screen(k, rng)
    for k in range(4): menu(k, rng)
    for k in range(2): scroll(k, rng)
    fetch.pmap(art, range(6))
    if HIGH: sizes.update(prints.main())
    q = 2 if HIGH else 1
    o = lin(load(fetch.texture(ONYX, '1k')['diff'], 512 * q))[:, :200 * q]; o = o / o.mean() * .5
    save(srgb(o * np.array([1, .85, .65])), f'{D}/onyx.png')
    json.dump(dict(dir=D, tex=sizes, models=models), open(f'{D}/assets.json', 'w'))


if __name__ == '__main__':
    main()

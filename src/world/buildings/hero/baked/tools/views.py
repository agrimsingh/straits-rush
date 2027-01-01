"""Pre-renders furnished rooms into day and night images for opaque glazing."""
import os, math
import bpy
import numpy as np
import cv2
from scipy import ndimage
import scene as S
from kit import Kit


def grab(path):
    sc = bpy.context.scene; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()


def save_rgb(path, lin):
    cv2.imwrite(path, (S.to_srgb(lin)[..., ::-1] * 255 + .5).astype(np.uint8)); return path


def room_views(out, name, build, w, h, px=256, dist=9., eye=1.2, samples=48, day=1., night=1.):
    """`build(k)` fills a kit in a facade frame whose opening spans (0, 0)-(w, h) at z = 0.
    Returns (day, night) image paths, each exposed to the mean given by `day` and `night`."""
    a, b = f'{out}/{name}_d.png', f'{out}/{name}_n.png'
    if os.path.exists(a) and not os.environ.get('REART'): return a, b
    os.makedirs(out, exist_ok=True)
    sc = S.reset(); S._models.clear(); k = Kit(sum(map(ord, name)))
    with k.only('hi'), k.wall((0, 0), (w, 0)): build(k)
    lib = S.Lib(k.mats); S.hi_object(k, lib, 0); S.props(k, 0); L = S.add_lights(k)
    S.camera((w / 2, -dist, eye), (0, 1, 0), math.degrees(2 * math.atan(w / 2 / dist)), px, int(px * h / w))
    sc.camera.data.shift_y = (h / 2 - eye) / w
    sc.cycles.samples = samples; sc.cycles.use_denoising = True
    for o in L: o.hide_render = True
    lib.lights(0); S.sky((1, 1, 1), 1); D = grab(f'/tmp/{name}_d.exr')
    for o in L: o.hide_render = False
    lib.lights(1); S.sky((0, 0, 0), 0); N = grab(f'/tmp/{name}_n.exr')
    print(f'[views] {name} day {D.mean():.3f} night {N.mean():.3f}', flush=True)
    return save_rgb(a, D * day / max(D.mean(), 1e-3)), save_rgb(b, N * night / max(N.mean(), 1e-3))


def sprite(out, name, build, w, h, px=256, samples=32, gain=1., view='front', depth=0.):
    """Renders a model standing at the origin, facing -y, into an RGBA sprite spanning x in -w/2..w/2 and z in 0..h.
    `view` 'top' looks down over x -w/2..w/2, y -h/2..h/2. Lighting is even, so the result serves as albedo."""
    f = f'{out}/{name}.png'
    if os.path.exists(f) and not os.environ.get('REART'): return f
    os.makedirs(out, exist_ok=True)
    sc = S.reset(); k = Kit(sum(map(ord, name)))
    with k.only('hi'): build(k)
    lib = S.Lib(k.mats); S.hi_object(k, lib, 0); S.props(k, 0); lib.lights(0)
    if view == 'top': S.camera((0, 0, 10), (0, 0, -1), 30, px, int(px * h / w), ortho=w)
    else: S.camera((0, -10 - depth, h / 2), (0, 1, 0), 30, px, int(px * h / w), ortho=w)
    sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.film_transparent = True
    S.sky((1, 1, 1), 1.1); S.sun((-.3, -.5, 1), 1.2, angle=30)
    sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.filepath = f'/tmp/{name}.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath); W, H = im.size; a = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(a)
    a = a.reshape(H, W, 4)[::-1].copy(); al = a[..., 3]
    rgb = S.to_srgb(a[..., :3] / np.maximum(al, 1e-3)[..., None] * gain)
    idx = ndimage.distance_transform_edt(al < .5, return_distances=False, return_indices=True)
    rgb = rgb[idx[0], idx[1]]
    cv2.imwrite(f, (np.dstack([rgb[..., ::-1], al]) * 255 + .5).astype(np.uint8)); return f

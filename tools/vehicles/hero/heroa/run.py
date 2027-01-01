"""Entry point inside Blender: blender -b --factory-startup --python run.py -- <asset module> [--draft] [--recompose]"""
import importlib, os, pickle, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('HEROA_CACHE', os.path.expanduser('~/.cache/heroa'))
sys.path[:0] = [HERE, os.path.join(HERE, 'assets')]
sys.path.append(os.path.join(CACHE, 'bpy-site'))

import numpy as np
import bl
import pipeline as pl

args = sys.argv[sys.argv.index('--') + 1:]
name, draft = args[0], '--draft' in args
work = os.path.join(CACHE, 'work', name + ('-draft' if draft else ''))
os.makedirs(work, exist_ok=True)
bl.reset()
mod = importlib.import_module(name)
asset = mod.build(draft)
pl.log('modelled', sum(pl.count(p) for p in asset.parts), 'tris in', len(asset.parts), 'parts')
store = os.path.join(work, 'bake.pkl')
if '--recompose' in args and os.path.exists(store):
    saved, baked = pickle.load(open(store, 'rb'))
    for p, (m, uv, t, sk) in zip(asset.parts, saved):
        p.mesh, p.uv, p.tan = m, uv, t
        if sk is not None:
            p.skin = sk
else:
    pl.unwrap(asset)
    baked = pl.bake_all(asset)
    if hasattr(mod, 'extra_bakes'):
        asset.meta.update(mod.extra_bakes(asset))
    pickle.dump(([(p.mesh, p.uv, p.tan, p.skin if isinstance(p.skin, tuple) else None) for p in asset.parts], (baked, asset.meta)), open(store, 'wb'))
if '--recompose' in args:
    baked, asset.meta = baked
maps = pl.composite(asset, baked, getattr(mod, 'post', None))
from PIL import Image
for k in ('col', 'ao', 'rough'):
    Image.fromarray((np.clip(maps[k], 0, 1) * 255).astype(np.uint8).squeeze()).resize((768, 768)).save(os.path.join(work, k + '.png'))
out = os.environ.get('HEROA_OUT') or os.path.join(pl.ROOT, 'public/__cursor/assets/vehicles/hero/heroa')
mod.export(asset, maps, out)

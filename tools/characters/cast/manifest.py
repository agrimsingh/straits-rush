"""Write set.json for every built character: blender -b --python manifest.py -- [dir]"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import chm
import cast

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out = args[0] if args else 'public/__cursor/assets/characters/cast'
tex, parts, chars = {}, [], []
for cid, S in cast.CAST.items():
    f = f'{out}/{cid}.json'
    if not os.path.exists(f):
        continue
    info = json.load(open(f))
    hc = cast.card_colour(S['hair'])[1]
    colors = dict(skin=S['skin'], hair=hc, top=S['top']['col'], bottom=S['bottom'].get('col', S['top']['col']), shoe=S['shoes']['col'])
    for k in ('accent', 'bag'):
        if k in S: colors[k] = S[k]
    lods = {}
    for lod, n in info['body'].items():
        k = f'{cid}_{lod}'
        tex[k] = dict(albedo=k + '_a.webp', normal=k + '_n.webp', orm=k + '_o.webp')
        lods[lod] = dict(mesh=k + '.bin', tex=k, tris=n)
    parts.append(dict(id=cid, slot='full', lods=lods, tintBase=colors, pivots=info['pivots']))
    if info.get('headless'):
        # unlisted body-only part, for pairing with heads from another set
        parts.append(dict(id=cid + '_body', slot='body', tintBase=colors,
                          lods={l: dict(mesh=f'{cid}_body_{l}.bin', tex=f'{cid}_{l}', tris=n) for l, n in info['headless'].items()}))
    ids = [cid]
    if info['hair']:
        hl = {}
        for lod, n in info['hair'].items():
            px = 1024 if lod == 'hero' else 512
            k = f"{info['card']}{px}"
            tex[k] = dict(albedo=k + '.webp', orm='cards_o.png', alphaTest=0.35, strand='v')
            hl[lod] = dict(mesh=f'{cid}_hair_{lod}.bin', tex=k, tris=n)
        parts.append(dict(id=cid + '_hair', slot='hair', lods=hl, tintBase=dict(hair=hc)))
        ids.append(cid + '_hair')
    chars.append(dict(id=cid, parts=ids, colors=colors, recolor=True, **S['meta']))
chm.write_set(out, 'cast', tex, parts, chars)
print('T', len(chars), 'characters')

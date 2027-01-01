"""Catalogue of kit parts and the characters assembled from them."""
from head import face

HEADS = {
    'm1': face(seed=11, jaw=1.02, chin=1.5, length=1.03, bridge=1.0, nose=1.05, nosew=1.0, crease=0.3, eyeopen=1.0, beard=0.25, brow=1.1, lip=0.9, mouthw=1.03, smile=0.5, tone=0.8, noselen=1.5),
    'f1': face(seed=12, fem=1, jaw=0.98, length=0.99, bridge=1.15, nose=1.02, nosew=1.0, crease=0.9, eyeopen=1.08, eyew=1.03, lip=1.1, makeup=0.35, brow=1.2, tilt=1.2, smile=1.0, noselen=1.0),
    'f2': face(seed=13, fem=1, age=0.35, fat=0.25, jaw=1.06, width=1.03, length=0.96, bridge=0.8, nose=0.92, nosew=1.15, crease=0.7, lip=1.12, mouthw=1.04, makeup=0.2, smile=1.1, noselen=-2.0, tone=0.3),
    'm2': face(seed=14, age=1.0, fat=0.25, jaw=0.96, cheek=0.95, lip=0.9, mouthw=0.97, width=1.02, length=1.03, bridge=0.85, nose=1.08, nosew=1.15, crease=0.3, eyew=0.96, browcol='#5a5550', scalp='#6a6662', hairline=0.8, smile=0.5, browh=-1.5, tone=-0.5),
}

# id: (body, head, hair, top, bottom, shoes, accessories, meta, colours)
def person(id, body, head, hair, top, bottom, shoes, acc=(), **kw):
    return dict(id=id, body=body, head=head, hair=hair, top=top, bottom=bottom, shoes=shoes, acc=list(acc), **kw)


CAST = [
    person('office-m', 'm', 'm1', 'part', 'shirt', 'trousers', 'derby', ['lanyard'],
           sex='m', age='adult', years=30, group='cn', outfits=['office', 'smart'], build=0.0,
           colors=dict(skin='#b88c6e', hair='#26201d', top='#b8bdc2', bottom='#2c2e34', shoe='#2a2422', accent='#3a3d44')),
    person('casual-f', 'f', 'f1', 'long', 'blouse', 'jeans', 'sneaker', ['crossbody'],
           sex='f', age='adult', years=25, group='in', outfits=['tee', 'smart'], build=-0.1, tags=['longhair'],
           colors=dict(skin='#9a7058', hair='#2a211d', top='#cfcac0', bottom='#56677c', shoe='#cfcac0', bag='#7a5c44')),
    person('modest-f', 'f', 'f2', 'tudung', 'tunic', 'skirt_long', 'flat', [],
           sex='f', age='adult', years=40, group='my', outfits=['modest', 'modestOffice', 'kurung'], build=0.2, tags=['scarf'],
           colors=dict(skin='#aa7e62', hair='#2a2421', top='#a8968e', bottom='#4a4044', shoe='#4a3a30', accent='#6e5a50')),
    person('senior-m', 'mh', 'm2', 'thin', 'polo_st', 'chinos', 'derby', ['glasses'],
           sex='m', age='senior', years=68, group='cn', outfits=['senior', 'smart'], build=0.8,
           colors=dict(skin='#a67c66', hair='#6e6a67', top='#a2a8ae', bottom='#5c5850', shoe='#3a2c24')),
]

# Wider crowd: women in everyday dress and a child.
HEADS.update({
    'f3': face(seed=24, fem=1, age=0.12, jaw=0.97, length=1.02, bridge=0.85, nose=0.93, nosew=1.06, crease=0.4, eyeopen=0.98, lip=0.98, mouthw=0.98, makeup=0.3, brow=0.95, browtilt=-0.5, smile=0.8, tone=0.6),
    'f4': face(seed=25, fem=1, age=0.9, fat=0.3, jaw=1.0, width=1.01, length=0.98, bridge=0.85, nose=1.02, nosew=1.12, crease=0.4, lip=0.95, brow=0.85, browcol='#544c46', scalp='#5a5654', smile=1.0, tone=0.2),
    'f5': face(seed=26, fem=1, age=0.05, fat=0.12, jaw=1.03, width=1.01, length=0.97, bridge=0.95, nose=0.97, nosew=1.08, crease=0.75, eyeopen=1.05, lip=1.08, mouthw=1.02, makeup=0.2, brow=1.05, smile=1.2, noselen=-1.5, tone=-0.3),
    'c1': face(seed=27, fem=0.8, fat=0.6, jaw=1.06, cheek=0.8, chin=-4.0, width=1.05, length=0.88, bridge=0.4, nose=0.6, nosew=0.95, crease=0.4, eyeopen=1.2, eyew=1.08, lip=0.9, mouthw=0.82, brow=0.55, browh=2.5, browcol='#6a5446', smile=1.0, noselen=-7.0, asym=0.3),
})


def extra(id, body, head, hair, top, bottom, shoes, acc, years, group, outfits, skin, hc, tc, bc, sc, **more):
    age = 'child' if body == 'c' else 'senior' if years >= 62 else 'adult'
    return person(id, body, head, hair, top, bottom, shoes, acc, sex='f', age=age, years=years, group=group, outfits=outfits,
                  build=0.6 if body == 'fh' else 0.0, tags=['scarf'] if hair == 'tudung' else [],
                  colors=dict(skin=skin, hair=hc, top=tc, bottom=bc, shoe=sc, **more))


CAST += [
    extra('office-f', 'f', 'f3', 'bob', 'office_bl', 'wide', 'flat', ['lanyard'], 32, 'cn', ['office', 'smart'], '#bc9278', '#2c231f', '#a9b6c2', '#34363c', '#3a302c'),
    extra('skirt-f', 'f', 'f5', 'pony', 'summer', 'skirt_midi', 'sneaker', ['crossbody'], 27, 'cn', ['skirt', 'tee'], '#b48a70', '#2e241f', '#cfc8ba', '#7d8a78', '#c8c4bc', bag='#4a403a'),
    extra('dress-f', 'f', 'f3', 'bun', 'dress', None, 'flat', [], 30, 'cn', ['dress'], '#b0866c', '#33271f', '#8a6a5e', '#8a6a5e', '#8a6c54'),
    extra('senior-f', 'fh', 'f4', 'perm', 'print_top', 'capri', 'flat', ['glasses'], 67, 'cn', ['senior', 'tee'], '#ae846c', '#6a6664', '#857a80', '#44464c', '#4a3c34'),
    extra('child-f', 'c', 'c1', 'pony', 'kid_tee', 'shorts', 'sneaker', ['backpack'], 9, 'cn', ['child'], '#bc9278', '#2a221e', '#c9b48a', '#4e5a70', '#b8b4ac', bag='#8a5a5e'),
]

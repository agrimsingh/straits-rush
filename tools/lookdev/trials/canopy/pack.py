"""Packs a canopy mask into one file: uint32 header length, JSON header, then a JPEG of sunlight
visibility with row 0 at v = 0.
python3 pack.py BAKE OUT.bin"""
import sys, json, struct, io
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1:3]
H = json.load(open(src + '.json'))
H.pop('box', None)
im = ImageOps.flip(Image.open(src + '.png').convert('L'))
b = io.BytesIO(); im.save(b, 'JPEG', quality=92)
H['mime'] = 'image/jpeg'
h = json.dumps(H).encode()
open(out, 'wb').write(struct.pack('<I', len(h)) + h + b.getvalue())
print(out, im.size, len(b.getvalue()))

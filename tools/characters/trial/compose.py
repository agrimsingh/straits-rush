"""Side-by-side sheets: compose.py out.jpg "label=left.jpg" "label=right.jpg" """
import sys
from PIL import Image, ImageDraw, ImageFont

out, *items = sys.argv[1:]
H = 540
ims = []
for it in items:
    label, path = it.split('=', 1)
    im = Image.open(path).convert('RGB')
    im = im.resize((round(im.width * H / im.height), H), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    f = ImageFont.load_default(18)
    w = d.textlength(label, font=f)
    d.rectangle([0, 0, w + 16, 28], fill=(0, 0, 0))
    d.text((8, 4), label, fill=(255, 255, 255), font=f)
    ims.append(im)
S = Image.new('RGB', (sum(i.width for i in ims) + 6 * (len(ims) - 1), H), (20, 20, 20))
x = 0
for i in ims:
    S.paste(i, (x, 0)); x += i.width + 6
S.save(out, quality=88)

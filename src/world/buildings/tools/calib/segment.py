#!/usr/bin/env python3
"""Optional: labels each photo so that measurement skips trees, sky, traffic and people.

  segment.py [out/calib]      reads out/calib/photos.json (written by `calib.py list`) and writes out/calib/seg/<id>.png
  segment.py out/calib 0/2      one shard of two, to run side by side

Needs torch and transformers. Uses openmmlab/upernet-convnext-tiny (MIT), trained on ADE20K.
Labels written: 0 other, 1 building, 2 vegetation, 3 sky, 4 ground, 5 sign.
"""
import json, os, sys

import numpy as np
import torch
from PIL import Image
from transformers import UperNetForSemanticSegmentation

MODEL = "openmmlab/upernet-convnext-tiny"
GROUPS = {
    1: ("building", "wall", "house", "skyscraper", "windowpane", "door", "column", "tower", "hovel", "awning", "railing", "blind", "curtain", "screen door", "canopy", "booth", "bannister"),
    2: ("tree", "plant", "palm", "grass", "flower"),
    3: ("sky",),
    4: ("road", "sidewalk", "floor", "earth", "path", "stairs", "stairway", "step"),
    5: ("signboard", "poster", "bulletin board", "trade name", "flag"),
}


def main(work="out/calib", part="0/1"):
    out = os.path.join(work, "seg")
    os.makedirs(out, exist_ok=True)
    todo = [(k, f) for k, f in json.load(open(os.path.join(work, "photos.json"))).items() if not os.path.exists(os.path.join(out, k + ".png"))]
    k0, n0 = map(int, part.split("/"))
    todo = todo[k0::n0]
    if n0 > 1: torch.set_num_threads(max(1, (os.cpu_count() or 2) // n0))
    if not todo:
        return
    dev = "cuda" if torch.cuda.is_available() else "cpu"  # MPS returns wrong labels for this model
    net = UperNetForSemanticSegmentation.from_pretrained(MODEL).to(dev).eval()
    lut = np.zeros(256, np.uint8)
    for i, name in net.config.id2label.items():
        for g, names in GROUPS.items():
            if name.split(",")[0].strip() in names:
                lut[int(i)] = g
    mean, std = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)
    for n, (k, f) in enumerate(todo):
        try:
            im = Image.open(f); im.draft("RGB", (800, 800)); im = im.convert("RGB")
        except OSError:
            continue
        s = 352 / min(im.size)
        W, H = (max(64, round(v * s / 32) * 32) for v in im.size)
        if max(W, H) > 768:
            s = 768 / max(im.size); W, H = (max(64, round(v * s / 32) * 32) for v in im.size)
        x = (np.asarray(im.resize((W, H), Image.BILINEAR), np.float32) / 255 - mean) / std
        with torch.inference_mode():
            y = net(pixel_values=torch.from_numpy(x.transpose(2, 0, 1)[None].copy()).to(dev)).logits[0].argmax(0).cpu().numpy()
        Image.fromarray(lut[y]).resize((W // 2, H // 2), Image.NEAREST).save(os.path.join(out, k + ".png"))
        if n % 100 == 0:
            print(n, len(todo), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])

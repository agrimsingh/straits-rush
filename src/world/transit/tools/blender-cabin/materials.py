"""Surface palette shared by the bake and the runtime shader.

kind selects the procedural finish in runtime/cabin/material.ts.
"""

# finish kinds understood by the shader
PAINT, FLOOR, SEAT, STEEL, BRUSH, RUBBER, LAMP, GLOSS, VENT, TREAD, CLOTH, DECAL, SCREEN, PERF = range(14)

# name: (srgb colour, roughness, metalness, kind, emission)
MATS = {
    'wall': (0xd4d1ca, 0.34, 0, PAINT, 0),
    'ceil': (0xd6d3cc, 0.42, 0, PAINT, 0),
    'trim': (0xc9c7c1, 0.38, 0, PAINT, 0),
    'cheek': (0xa9abac, 0.30, 0, PAINT, 0),
    'floor': (0xa8a59e, 0.28, 0, FLOOR, 0),
    'pad': (0x5e6063, 0.3, 0, FLOOR, 0),
    'seat': (0xffffff, 0.3, 0, SEAT, 0),
    'reserved': (0x9c3a3e, 0.3, 0, SEAT, 0),
    'perch': (0xffffff, 0.34, 0, SEAT, 0),
    'grip': (0xffffff, 0.30, 0, PAINT, 0),
    'steel': (0xd0d1d2, 0.2, 1.0, STEEL, 0),
    'brush': (0xcfd0d1, 0.34, 0.7, BRUSH, 0),
    'alu': (0xb4b6b8, 0.36, 0.8, BRUSH, 0),
    'darksteel': (0x5c5e60, 0.40, 0.8, BRUSH, 0),
    'rubber': (0x1c1d1f, 0.65, 0, RUBBER, 0),
    'bellows': (0x2a2b2e, 0.6, 0, RUBBER, 0),
    'seam': (0x4a4b4c, 0.6, 0, RUBBER, 0),
    'lamp': (0xfff6ec, 0.3, 0, LAMP, 4.5),
    'spot': (0xf4f6ff, 0.3, 0, LAMP, 3.0),
    'bezel': (0x0c0d10, 0.12, 0, GLOSS, 0),
    'vent': (0xcfd0d1, 0.45, 0.1, VENT, 0),
    'duct': (0x8a8b8c, 0.8, 0, RUBBER, 0),
    'tread': (0xa4a6a8, 0.38, 0.9, TREAD, 0),
    'sill': (0xa8aaac, 0.35, 0.9, VENT, 0),
    'web': (0xd8d2c0, 0.85, 0, CLOTH, 0),
    'speaker': (0xbdbcb8, 0.5, 0.2, PERF, 0),
    'red': (0xb02a26, 0.32, 0, PAINT, 0),
    'amber': (0x7a2a18, 0.3, 0, LAMP, 0.5),
    'dome': (0x101114, 0.1, 0, GLOSS, 0),
    'decal': (0xe6e4de, 0.38, 0, DECAL, 0),
    'print': (0xd6d3cc, 0.30, 0, DECAL, 0),
    'screen': (0xffffff, 0.12, 0, SCREEN, 1.0),
    'led': (0xffffff, 0.2, 0, SCREEN, 1.3),
    'door': (0xd8d5ce, 0.30, 0, PAINT, 0),
    'cabinet': (0x8c8e90, 0.5, 0.3, PAINT, 0),
}
NAMES = list(MATS)

# Artwork cells drawn at runtime by runtime/cabin/art.ts, in pixels of a 2048 x 2048 sheet: x, y, w, h.
ART = {
    'map': (0, 0, 640, 480),
    'care': (640, 0, 300, 400),
    'care2': (940, 0, 300, 400),
    'pcu': (1240, 0, 160, 520),
    'unlock': (1400, 0, 160, 300),
    'bans': (0, 480, 560, 150),
    'fire': (1560, 0, 160, 220),
    'cctv': (1720, 0, 160, 200),
    'plate': (1560, 220, 300, 150),
    'exit': (1560, 370, 300, 130),
    'wheel': (1860, 220, 160, 160),
    'campaign': (640, 400, 220, 220),
    'notice': (860, 400, 240, 160),
    'clear0': (0, 1000, 768, 48),
    'clear1': (0, 1048, 768, 48),
    'num0': (1280, 640, 400, 100),
    'num1': (1280, 740, 400, 100),
    'num2': (1280, 840, 400, 100),
    'extlabel': (1700, 640, 200, 200),
}
# door codes A1..A12 and B1..B12
for i in range(24):
    ART[f'code{i}'] = ((i % 12) * 100, 1120 + (i // 12) * 64, 100, 64)


def art_uv(name):
    x, y, w, h = ART[name]
    S = 2048.0
    # canvas textures are flipped, so v grows upward
    return ((x + 2) / S, 1 - (y + h - 2) / S, (x + w - 2) / S, 1 - (y + 2) / S)


def art_aspect(name):
    _, _, w, h = ART[name]
    return w / h


def linear(c):
    f = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(((c >> s) & 255) / 255) for s in (16, 8, 0))

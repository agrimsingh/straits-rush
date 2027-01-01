"""Shared room layout: real size of each set and how its variants are sourced."""
from fetch import HIGH

# kind: (width, height, depth) in metres
SHAPES = {
    'office': (4.5, 2.9, 5.5), 'office-open': (7.0, 3.0, 9.0), 'meeting': (4.5, 2.9, 5.2), 'lobby': (8.0, 5.0, 10.0),
    'shop': (5.0, 3.2, 6.0), 'cafe': (5.0, 3.2, 6.0), 'restaurant': (6.0, 3.3, 7.0), 'hotel': (4.4, 2.8, 5.4),
    'plant': (5.0, 3.4, 6.0), 'dark': (4.2, 2.8, 4.8),
    'home': (4.6, 3.3, 6.0), 'kopitiam': (5.4, 3.6, 8.0),
}
# CC0 Poly Haven panoramas: (id, yaw in degrees from the left edge of the panorama)
PANORAMAS = {
    'plant': [('boiler_room', 150), ('industrial_pipe_and_valve_01', 250)],
}
PHOTOS = {} if HIGH else PANORAMAS  # the high tier models every room after Singapore examples
VARIANTS = 4
RENDERED = {k: VARIANTS - len(PHOTOS.get(k, [])) for k in SHAPES}

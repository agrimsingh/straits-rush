"""Brine's proportions. Carapace and chela frames are in centimetres; everything else is kart metres."""
import numpy as np
from ck.sculpt import Frame, norm, v3
from ck.rig import GRIP_R, WHEEL_AXIS

# (right, dorsal, forward). He sits reared up in the seat.
CARA = Frame.anatomical((0, 0.665, 0.06), scale=0.01, pitch=22)

EYE_C = v3([13.4, 3.0, 22.6])
EYE_R = 2.25
EYE_ROOT = v3([11.8, -0.5, 16.8])
GAZE = norm([0.38, 0.05, 1.0])

G = v3(GRIP_R)
AX = norm(WHEEL_AXIS)
RIM = norm(np.cross(AX, [1, 0, 0]))
# The chela closes sideways across the rim, coming in from behind and outboard.
F = norm([-0.68, 0.08, -0.73])
_u = norm(np.cross(F, RIM))
# Roll the chela so its broad face shows; the dactyl closes from above and outboard.
U = norm(_u * 0.85 + np.cross(_u, F) * 0.5)
S_ = np.cross(U, F)
HOLD = 21.5                          # cm from wrist to grip centre
# Pinch just above the grip centre, clear of the spoke below it.
W = G + RIM * 0.02 - F * HOLD * 0.01
SHOULDER = v3([0.15, 0.54, 0.03])
ELBOW = v3([0.36, 0.6, 0.07])
CHELA = Frame(W, 0.01, np.stack([S_, U, F], 1))

# coxa, knee, ankle, tip of the two right legs
LEGS = [
    np.array([[0.13, 0.46, 0.02], [0.2, 0.5, -0.15], [0.17, 0.385, -0.35], [0.13, 0.29, -0.48]]),
    np.array([[0.155, 0.415, 0.09], [0.255, 0.465, -0.06], [0.2, 0.36, -0.3], [0.165, 0.27, -0.44]]),
]


def overrides():
    r = {'clavicleR': SHOULDER - [0.08, 0, 0], 'upperArmR': SHOULDER, 'foreArmR': ELBOW, 'handR': W,
         'thighR': LEGS[0][0], 'shinR': LEGS[0][1], 'footR': LEGS[0][2]}
    out = {}
    for k, p in r.items():
        out[k] = [round(float(c), 4) for c in p]
        out[k[:-1] + 'L'] = [-out[k][0], *out[k][1:]]
    return out

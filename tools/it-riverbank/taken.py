"""Adds the footprints of the stunts-c set pieces near the shore to shore.json, from `cap.ts --taken FILE`."""
import json, sys, numpy as np
P = 'src/world/trackside/it/riverbank/shore.json'
D = json.load(open(P)); T = json.load(open(sys.argv[1]))
S = np.array([r[:2] for b in D['banks'] for r in b['st']])
C = sorted({(int(float(x)), int(float(z))) for x, z in (c.split(',') for c in T['cells'])})
C = [c for c in C if np.min(np.hypot(S[:, 0] - c[0], S[:, 1] - c[1])) < 16]
D['taken'] = [v for c in C for v in c]
json.dump(D, open(P, 'w'), separators=(',', ':'))
print(len(C))

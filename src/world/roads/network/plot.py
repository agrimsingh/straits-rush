#!/usr/bin/env python3
"""Review plots from the dump written by validate.ts --dump=file.json.  plot.py dump.json outdir"""
import json, sys, math
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection

d = json.load(open(sys.argv[1])); out = sys.argv[2]
E, W, L = d["edges"], d["water"], d["land"]
def A(p, k=3): return np.array(p).reshape(-1, k)
def base(ax, bg="#11151c"):
    ax.set_facecolor("#1d3b57"); ax.add_collection(PolyCollection([A(p, 2) for p in L], fc="#252a31", ec="none"))
    ax.add_collection(PolyCollection([A(p, 2) for p in W], fc="#1d3b57", ec="none"))
    ax.set_aspect("equal"); ax.invert_yaxis(); ax.set_xticks([]); ax.set_yticks([])
def segs(z=lambda a: a[:, 1]):
    S, C, T = [], [], []
    for e in sorted(E, key=lambda e: A(e["pts"])[:, 1].max()):
        a = A(e["pts"]); xy = a[:, [0, 2]]
        S.append(np.stack([xy[:-1], xy[1:]], 1)); C.append((a[1:, 1] + a[:-1, 1]) / 2)
    return np.concatenate(S), np.concatenate(C)
S, C = segs()
norm = matplotlib.colors.TwoSlopeNorm(vmin=-12, vcenter=4, vmax=max(14, C.max()))
lw = np.where(np.abs(C - 4) > 0.5, 2.6, 0.6)
fig, ax = plt.subplots(figsize=(10.6, 10), dpi=150, facecolor="#11151c"); base(ax)
lc = LineCollection(S, array=C, cmap="turbo", norm=norm, linewidths=lw); ax.add_collection(lc)
c = d["coverage"]; ax.set_xlim(c["minX"], c["maxX"]); ax.set_ylim(c["maxZ"], c["minZ"])
for n, (x, zz) in {"Benjamin Sheares Bridge": (1000, -950), "Keppel Viaduct (AYE)": (-1500, 1080), "MCE tunnel": (1500, 1000), "CTE tunnel": (-1250, -700), "Esplanade Bridge": (120, -550), "Rochor/Ophir flyovers": (750, -1700)}.items():
    ax.annotate(n, (x, zz), (x + 60, zz - 80), color="w", fontsize=9)
cb = fig.colorbar(lc, ax=ax, fraction=0.03, pad=0.01); cb.ax.tick_params(colors="w"); cb.set_label("deck height y (m)", color="w")
ax.set_title("Road network heights", color="w", fontsize=15); fig.tight_layout(); fig.savefig(f"{out}/heights.png"); plt.close(fig)

# profiles
P = d["profiles"]
fig, axs = plt.subplots(len(P), 1, figsize=(12, 2.4 * len(P)), dpi=130)
col = {"ground": "#666", "ramp": "#e08a00", "elevated": "#d62728", "trench": "#17becf", "tunnel": "#1f4fd6"}
for ax, p in zip(np.atleast_1d(axs), P):
    a = np.array(p["pts"]); s, y, t = a[:, 0], a[:, 1], a[:, 2]
    ax.fill_between(s, t, min(y.min(), t.min()) - 3, color="#e6dcc8", lw=0)
    wet = a[:, 3] > 0
    ax.fill_between(s, t, min(y.min(), t.min()) - 3, where=wet, color="#7fb3e0", lw=0)
    for i, g in enumerate(p["grade"]): ax.plot(s[i:i + 2], y[i:i + 2], color=col[g], lw=2.2)
    for x0 in p.get("cross", []): ax.plot([x0], [p["crossY"][p["cross"].index(x0)]], "k^", ms=5)
    ax.set_title(p["name"], fontsize=10, loc="left"); ax.set_xlim(0, s[-1]); ax.grid(alpha=.3); ax.set_ylabel("y (m)")
axs = np.atleast_1d(axs); axs[0].legend([plt.Line2D([], [], color=v, lw=3) for v in col.values()], col.keys(), ncol=5, fontsize=8, loc="upper right")
axs[-1].set_xlabel("distance (m); triangles mark crossing roads"); fig.tight_layout(); fig.savefig(f"{out}/profiles.png"); plt.close(fig)

tc = {"through": "#4c9be8", "left": "#2ca25f", "slightLeft": "#8fd19e", "right": "#e6550d", "slightRight": "#fdae6b", "uturn": "#c51b8a", "mergeLeft": "#9467bd", "mergeRight": "#9467bd"}
fig, axs = plt.subplots(2, 3, figsize=(15, 10.4), dpi=110, facecolor="w")
for ax, j in zip(axs.flat, d["junctions"]):
    r = j["r"]; ax.set_facecolor("#d9d6cf")
    for e in j["edges"]:
        a = A(e["pts"]); xy = a[:, [0, 2]]
        t = np.gradient(xy, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; nrm = np.stack([t[:, 1], -t[:, 0]], 1) * e["w"] / 2
        ax.fill(*np.concatenate([xy + nrm, (xy - nrm)[::-1]]).T, color="#4a4d52", lw=0)
    for h in j["hulls"]: ax.fill(*A(h, 2).T, color="#4a4d52", lw=0)
    for l in j["lanes"]: ax.plot(*A(l)[:, [0, 2]].T, color="#aaa", lw=.7)
    for l in j["conn"]:
        a = A(l["pts"])[:, [0, 2]]; ax.plot(*a.T, color=tc[l["turn"]], lw=1.4)
        k = len(a) // 2
        if len(a) > 2: ax.annotate("", a[k + 1], a[k], arrowprops=dict(arrowstyle="-|>", color=tc[l["turn"]], lw=0, mutation_scale=9))
    for q in j["stops"]: ax.plot(*q, "s", color="w", ms=4)
    for q in j["cross"]: ax.plot(*A(q, 2).T, color="#ffe14d", lw=3, alpha=.7, ls=(0, (1, .6)))
    ax.set_xlim(j["x"] - r, j["x"] + r); ax.set_ylim(j["z"] + r, j["z"] - r); ax.set_aspect("equal"); ax.set_xticks([]); ax.set_yticks([]); ax.set_title(j["name"], fontsize=10)
fig.legend([plt.Line2D([], [], color=tc[k], lw=3) for k in ["through", "left", "right", "mergeLeft", "uturn"]], ["through", "left turn", "right turn", "merge", "u-turn"], ncol=5, loc="lower center")
fig.suptitle("Lane connectors (white squares: stop lines, yellow: crossings)"); fig.tight_layout(rect=(0, .03, 1, 1)); fig.savefig(f"{out}/junctions.png"); plt.close(fig)

fig, ax = plt.subplots(figsize=(10.6, 10), dpi=150, facecolor="#11151c"); base(ax)
ax.add_collection(LineCollection(S, colors="#4b515a", linewidths=.7))
sk = {"promenade": "#00e5ff", "quay": "#ffca28", "wall": "#b0bec5", "revetment": "#ff7043", "bank": "#9ccc65", "canal": "#ce93d8"}
ax.add_collection(LineCollection([A(s["pts"], 2) for s in d["shores"]], colors=[sk[s["kind"]] for s in d["shores"]], linewidths=2.5))
for r_, cc in zip(d["routes"], plt.cm.Set1.colors):
    a = A(r_["pts"]); ax.plot(a[:, 0], a[:, 2], color=cc, lw=1.8, alpha=.9)
for h in d["hubs"]: ax.plot(h["x"], h["z"], "wo", ms=6); ax.annotate(h["id"], (h["x"], h["z"]), (h["x"] + 40, h["z"] - 30), color="w", fontsize=9)
for k, cc, m in [("erp", "#ff1744", "^"), ("busStop", "#76ff03", ".")]:
    f = np.array(d["features"].get(k, [[0, 0]])); ax.scatter(f[:, 0], f[:, 1], s=30 if k == "erp" else 8, c=cc, marker=m, zorder=5, label=k)
sg = np.array(d["signals"]); ax.scatter(sg[:, 0], sg[:, 1], s=3, c="#fff59d", alpha=.5)
for k, cc in sk.items(): ax.plot([], [], color=cc, lw=3, label=k)
ax.legend(loc="lower left", fontsize=8); ax.set_xlim(c["minX"], c["maxX"]); ax.set_ylim(c["maxZ"], c["minZ"])
ax.set_title("Routes between districts, shoreline kinds, signals and features", color="w", fontsize=13); fig.tight_layout(); fig.savefig(f"{out}/routes.png"); plt.close(fig)

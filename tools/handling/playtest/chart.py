"""Chart for the class and assist studies: python3 chart.py expert.json assist.json out.jpg"""
import json, sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ex, asg = (json.load(open(f)) for f in sys.argv[1:3])
def E(setup, course, driver):
    return next((r for r in ex if r["key"]["setup"] == setup and r["key"]["course"] == course and r["key"]["driver"] == driver), None)
def A(mode, course, driver):
    return next(r for r in asg if r["key"] == {"course": course, "driver": driver, "mode": mode})

S = ["100", "125", "135", "150"]
X = [100, 125, 135, 150]
fig, ax = plt.subplots(2, 3, figsize=(16, 9), dpi=100)
fig.suptitle("Expert speed class and steering assist: scripted playtest", fontsize=18, weight="bold")

def lines(a, title, yl, series):
    for label, f, st in series:
        a.plot(X, [f(s) for s in S], st, label=label, marker="o")
    a.axvline(135, color="#999", ls=":", lw=1)
    a.set_title(title, fontsize=13); a.set_ylabel(yl); a.set_xlabel("class speed, % of standard"); a.set_xticks(X)
    a.grid(alpha=.3); a.legend(fontsize=9)

lap = "greybox" if E("100", "greybox", "skilled") else "balanced"
lines(ax[0][0], "Lap time saved vs standard", "lap time reduction, %", [
    (f"{'test lap' if c == 'balanced' else c}, {d}", lambda s, c=c, d=d: 100 * (1 - E(s, c, d)["time"] / E("100", c, d)["time"]), "-")
    for c in dict.fromkeys(["balanced", lap]) for d in ["skilled", "average"]])
lines(ax[0][1], "Drift braking, skilled driver", "seconds per run", [
    ("tight 90° corner", lambda s: E(s, "corner", "skilled")["brake"], "-"),
    (f"{lap} lap", lambda s: E(s, lap, "skilled")["brake"], "-"),
    (f"{lap} lap, no yaw help", lambda s: E(s if s == "100" else s + "-noyaw", lap, "skilled")["brake"], "--")])
drops = ["corner:drop", "s-bend:drop", "sweeper:drop"]
lines(ax[0][2], "Falls on open-edged corners, average driver", "% of runs with a fall", [
    ("with compensation", lambda s: 100 * sum(E(s, c, "average")["fallShare"] for c in drops) / 3, "-"),
    ("no yaw help", lambda s: 100 * sum(E(s if s == "100" else s + "-noyaw", c, "average")["fallShare"] for c in drops) / 3, "--")])
J = [("jump", "ramp"), ("jump-ballistic", "ballistic ramp"), ("jump-drop", "ramp onto 6 m drop")]
lines(ax[1][0], "Jump carry beyond standard", "metres", [(l, lambda s, c=c: E(s, c, "skilled")["jumpMean"] - E("100", c, "skilled")["jumpMean"], "-") for c, l in J])

D = ["novice", "average", "skilled", "edger"]
def bars(a, title, c, key, yl):
    M = [("off", "#888"), ("capped", "#d95f02"), ("uncapped", "#1b9e77")]
    ref = A("off", c, "skilled")["time"]
    for i, (m, col) in enumerate(M):
        v = [A(m, c, d)["time"] - ref for d in D]
        b = a.bar([j + (i - 1) * .27 for j in range(len(D))], v, .27, color=col, label=f"assist {m}")
        a.bar_label(b, fmt="%.1f", fontsize=8)
    a.axhline(0, color="k", lw=1)
    a.set_xticks(range(len(D)), ["novice", "average", "skilled", "overdriver"])
    a.set_title(title, fontsize=13); a.set_ylabel(yl); a.legend(fontsize=9); a.grid(axis="y", alpha=.3); a.margins(y=.12)
bars(ax[1][1], f"Assist on {lap} lap", lap, "time", "s vs skilled manual (lower is faster)")
bars(ax[1][2], "Assist on tier-3 carousel course", "carousel", "time", "s vs skilled manual (lower is faster)")
fig.tight_layout(rect=(0, 0, 1, .95))
fig.savefig(sys.argv[3])

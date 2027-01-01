# Hits and shoves

[Back to the overview](../../README.md)

Every spin used to turn the same way, and a graze pushed a kart as far as a hard hit. After the game was delivered, a small team spent about two hours on 31 December making collisions easier to read.

Five builders each took one area and a sixth built repeatable test scenes. Before they started, the simulation was given one shared record of each hit, with its direction and strength, so shoves, reactions and effects all read the same facts. Only shoves, including the small slide on item hits, change how races play out. Everything else is visual and has its own off switch.

In the first blind round, two critics judged 17 scenes and preferred the new version in all 34 comparisons.

| Change | First round | Later rounds |
|---|---|---|
| Shoves | Balance tests only | Stronger version shipped |
| Hit reactions | 8 to 0 | 1 to 4, then 3 wins and a tie |
| Hit effects | 10 to 0 | 5 to 0 |
| Driver reactions | 8 to 0 | 4 to 0, then a small unreviewed tweak |
| Glide meter | 8 to 0 | 4 to 0 |

Each prompt is a **template**, rewritten in general form from the work our agents did. The pictures use scripted driving and, except for the glide meter, custom camera angles.

## Shoves that scale with speed

**Goal.** A hard side hit should move a kart clearly further than a graze, and races should play out as before.

![A light graze and a hard hit, before and after. Before, both moved the kart about 0.7 m. After, the graze moves it 0.30 m and the hard hit 1.44 m](../media/shoves.gif)

*The dashed line is the kart's path before contact. The numbers are how far it had moved sideways one second later. The moment after contact plays at half speed.*

**Prompt template**

```text
Every collision between vehicles pushes equally hard. Measure closing
speeds over <n> races and find the light, typical and hard cases. Map
them onto a curve that keeps the typical push where it is. Limit extra
push near edges, drops and walls. Rerun <n> matched races and compare
lap times, overtakes, wall hits and the spread of the field. Include a
control run with a meaningless change to learn the noise.
```

**How it works.** The builder logged 16,650 contacts in 80 races. The median first contact closed at 3.8 m/s and one in ten at about 10 or more. Speed class made almost no difference, so one curve serves all four. A typical contact at 3.5 m/s keeps the old push. The curve is under `bump` in `src/sim/kart/tuning.json`.

With the first curve a hard hit moved a kart three times as far as a graze. Most of that came from softer grazes, and the hard hit gained only 0.2 m. The second version adds extra push for hard side hits only. That extra fades out toward nose-to-tail contacts and is cut to the room available, staying 2 m from edges and 4 m from drops.

**Result.** On open road a hard side hit now moves a kart up to about 1.4 m and a light graze 0.3 m, where both moved it about 0.7 m. Over 240 matched races, average lap time was 84.44 seconds against 84.43 before. Differences in overtakes, wall hits and the spread of the field were within noise. Fully strong side hits happen about three times a race between computer drivers.

In the first round wall hits rose from 2.8 to 3.1 a race. In a follow-up, nudging one value in the old build from 6.8 to 6.79 raised them about as much as the new shoves did, so the gap was put down to noise.

## Hits with a direction

**Goal.** Show from the kart alone which side was hit and how hard.

![An ice blast from the left and then the right, before and after](../media/hit-away.gif)

**Prompt template**

```text
Record the direction and strength of every hit in one shared place.
Turn, tip and throw the vehicle away from the side that was struck.
Grade the reaction across <levels>, from a jolt to a double roll-over,
and let the driver recoil a moment after the body. With reduced motion
on, use a smaller turn and lean. Film the same hit from the left and
from the right.
```

**How it works.** A nudge jolts, a spin turns once up on two wheels, a crash rolls over in the air and a slam rolls twice. Item hits also push the kart sideways for real, from about 0.3 m for a nudge to 1.25 m for a slam. The push is purely sideways, so the time a hit costs stays the same. In races 57% of hits get one. Hits in the air, off the road, near edges or hazards, or close to dead centre are skipped.

**Result.** Critics preferred the new version 8 to 0. Critics then asked for a softer start, wheels that came down sooner and less sliding. The second round did all three and won only the slam, 1 to 4. The quicker, wider reactions of the first round were easier to read.

The third round restored that motion and kept what had won: a slam that strikes the road and bounces into a lower second flight, and a driver whose arms fly up in a tumble. It beat the first round in three scenes and tied in the fourth.

## Clearer hit effects

**Goal.** On medium and low quality, each level of hit should look different and leave the struck kart visible. High and ultra already had this.

![Spin, crash and slam effects on medium quality, before and after](../media/gameplay/hit-effects.jpg)

Before, every hit from a spin up threw a ring of dust that lasted about a second. At night one critic found the old crash weaker than the old spin.

**Prompt template**

```text
Bring the tiered hit effects of <high quality> to <lower quality>.
Give <light hit> sparks and debris only, <medium hit> one burst under
half a second, and keep the wide ring for <heaviest hit>. Throw debris
out past the sides and keep mist low, inside the real blast radius.
Find which system draws anything that still hides the target.
Measure total particle area before and after. It should not rise.
```

**How it works.** A spin throws sparks and pieces of whatever caused it, so a durian bursts into husk and pulp. A crash adds paint chips and one dust burst under half a second. A slam gets the wide ring and a lightning bolt. Debris from a hit clears within a second and fades as it nears the camera.

**Result.** Critics preferred the first round 10 to 0 and the second over the first 5 to 0.

| Particle area over time, nine test cases | Before | After |
|---|--:|--:|
| Medium | 3,489 m²·s | 1,318 m²·s (−62%) |
| Low | 2,655 m²·s | 1,271 m²·s (−52%) |

Two things in the first round needed another look. It had replaced the slam's lightning with a red haze, and a critic preferred the original lightning at night, so a sharp bolt came back. And thick white smoke still covered struck karts. It came from the tyres, an area the brief had left out. Struck karts now leave a few low, short puffs, and drift smoke is unchanged.

## Drivers who notice

**Goal.** Let drivers react to a rival alongside and to an attack on its way.

![Two drivers look ahead before the change and at each other after it](../media/gameplay/driver-glance.jpg)

**Prompt template**

```text
Make drivers glance at a rival drawing alongside and brace before an
incoming attack, using the threat direction and timing the game already
computes. Wait a beat, turn the head first and let the shoulders follow.
Keep hands on the wheel. Space glances several seconds apart and skip
them while drifting or airborne. Check that it reads from <game camera>.
```

**How it works.** The item system already knew the direction and arrival time of each threat. A driver waits 0.2 seconds, checks over one shoulder and flows straight into a hunch. Glances are at least 3.5 seconds apart. The pose is applied before the arms are solved, so hands stay on the wheel.

**Result.** Critics preferred the new version 8 to 0. In the first-round clip the incoming kite showed only for the last instant. With the HUD off, one critic said the driver's look back warned the player nearly two seconds early. In the shipped game the driver looks back up to about 1.6 seconds before a hit and braces in the last second. In three simulated races drivers were fully braced for all 36 kite and ball hits.

The first turns were abrupt and the look back lasted 1.2 seconds. Easing the turns, cutting that look to about half and ending glances once the rival pulls ahead won 4 to 0. From the normal chase camera a glance is easy to miss, which is why the picture above is framed tightly on the two drivers.

## A glide meter

**Goal.** Show the hidden reserve behind guided glides. Diving adds up to 12% speed from that reserve and climbing refills it.

![Four states of the glide meter: holding reserve, diving, empty and climbing to refill](../media/gameplay/glide-meter.jpg)

**How it works.** The meter appears under the speedometer only while gliding. Each state has an icon and a word as well as a colour, and an empty bar tells the player to climb.

**Result.** Critics preferred the new version 8 to 0. One critic noted that without it the speed sat flat at 113 km/h and then sagged to 101 with no explanation.

Climbing takes over half a second to start refilling, and the first version said "Refill" as soon as the player pulled up, while the bar was still falling. The label now follows the bar. Dive also changed from yellow to pink to stand apart from the orange boost bar. The polish won 4 to 0.

## Stage the same moment twice

Each visual change was filmed in four or five scenes of 4 to 8 seconds. The "before" clip came from the same build with the change switched off, so both sides moved identically. The [clip critic template](../prompts/clip-critic.md) shows how critics judged them.

**Prompt template**

```text
Build repeatable test scenes for <moments> that run unchanged on the old
and new builds. Fix the seed, place the vehicles and drive them by
script. Trigger events from positions and other events, so small timing
differences don't break a scene. Check every scene without rendering
first, and log the time of each event and <measurements> beside the clip.
```

**Result.** In the final 11 takes every hit and contact landed on the same simulation step in both builds. To turn a visual change off in the game, add `?impacts=0`, `?clearfx=0`, `?aware=0` or `?glidemeter=0` to the address.

## What held up

- **Share the facts before splitting the work.** One record of hit direction and strength let five builders work in parallel.
- **Anchor a new curve on the typical case.** Keeping ordinary contacts unchanged left race balance where it was.
- **Run a meaningless change as a control.** It showed that a 10% rise in wall hits could be noise.
- **Judge a critic's fixes like any other change.** Following them lost four of five reaction scenes. The one that won was kept.
- **Look outside the assigned code for what hides the action.** The worst smoke came from the tyres.

---

← [Menus and race feel](presentation.md) · [Back to the overview](../../README.md) · [Performance](performance.md) →

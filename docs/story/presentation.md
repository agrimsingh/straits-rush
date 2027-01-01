# Menus and race feel

[Back to the overview](../../README.md)

The first menus were dark cards and stacked lists. On the evening of 29 December they were replaced with a grittier street-racing style that keeps some kart-racer snap, and the race camera, effects and HUD followed. The first camera and effects prototypes were too strong. Trimming them and spacing out their effects is what got them into the game.

Critic agents scored out of 10 unless a table says otherwise. Each prompt is a **template**, rewritten in general form from the work our agents did.

## Menus

**Goal.** Give the menus a look of their own that belongs in a realistic city, without making them slower to use or load.

![The home menu before, with dark cards, and after, with a full-screen race shot and heavy italic type](../media/gameplay/menu-home.jpg)

The brief began with a list of banned habits: dark translucent panels, stacked buttons, one bright accent on a dark ground, and the layout with a list on the left, a preview in the middle and stats on the right. An early set of concepts, including a miniature island and a row of food stalls, was dropped as too toy-like for the world.

**Prompt template**

```text
Prototype a new menu for <game> in the style of <direction>. Study real
menus from <reference games> and take principles only. Avoid <banned habits>.
Build <four screens> as a working flow with the real roster and art.
Capture backdrops inside the game, composed like <kind of photography>,
and light characters to match. Give the design its own palette, type,
shapes and motion. Keep every control reachable by keyboard, mouse and
gamepad, and add no loading time. Deliver the same four screenshots and
a short clip of the transitions.
```

### Pick a direction and borrow from the rest

Three prototypes competed. The two critics split, so the combined score decided.

| Prototype | Idea | Score out of 120 |
|---|---|--:|
| Winner | Low tracking shots, weathered type and an asphalt selector bar | 86 |
| Second | Night meets on wet streets, each mode later in the evening | 83 |
| Third | Sunset shots flooded with colour, with stickers and paint strokes | 76 |

Both critics said the winner lacked a staged garage and some playful snap. The build-out added a spotlit garage and took the runner-up's clock times, so the modes run from afternoon into night. The third prototype was the easiest to use, but its heavy tints and smeared backdrops buried the city.

Four builders then split the screens, one file or folder each, and reused the old menu logic underneath.

### Keep photos rigid

The prototype's transitions zoomed each photo in from up to 1.5 times its size through a heavy blur and a flash. Karts looked like they were melting. Blur, skew, squash and overshoot came off photos and karts, which now slide or scale as rigid images and settle in about 0.2 seconds. Scenes change with a crisp wipe.

![The garage before, with a grid of kart tiles, and after, with one large spotlit kart](../media/menu-garage.jpg)

**Result.** The first full version beat the old menus.

| Criterion | Old | New |
|---|--:|--:|
| Originality | 4 | 7 |
| Usability | 8 | 8 |
| Fit with the world | 5 | 9 |
| Fit with the requested style | 4 | 8 |
| Craft | 7 | 8 |

### Show the player's own kart

Right after a player picked a driver, track select showed someone else. The close chase shots also cropped the kart and hid the course.

**Prompt template**

```text
<screen> shows a fixed character even after the player chose another.
Capture one empty backdrop per <level> from a shared camera angle, with
its landmark in view. Render matching cut-outs of each character and
vehicle in day and night light, with a contact shadow, and combine them.
Keep the number and size of images modest.
```

**Result.** The second round beat the first 39 to 32 out of 50. The critic gave up some sense of speed for previews that show the whole kart and the place. The cost is that every preview uses the same rear three-quarter pose. That round also fixed the phone layouts and made labels plainer, so "Again" became "Race again".

### Hold the loading screen still

The redesign delayed race launches by about 0.3 seconds and was slower in all eight test runs. Blocking its images made no clear difference. Hiding the animated backdrop did, so while a race loads the screen now cuts straight to its picture with no animation or filters. The median launch went from 8.58 to 8.32 seconds, against 8.34 before the redesign.

The redesign took about two hours from the first concepts to the finished menus.

## Race presentation

**Goal.** Bring the same energy to the camera, effects and HUD while leaving the driving alone and the road ahead clear.

![The same drift and boost before and after. The new version adds edge blur, coloured trails and a green position number](../media/gifs/drift-boost.gif)

Camera, effects and HUD were built in parallel behind one switch and filmed in the same three test scenes: a pack start, a drift into a boost and a hit.

**Prompt template**

```text
Add the energy of <reference genre> to the <camera, effects or HUD> of
<game>. Change presentation only. Leave the simulation and its clock
untouched. Put everything behind the shared switch <flag>, with your part
selectable on its own. Keep the road ahead and the vehicle readable,
respect reduced-motion settings and stay under <1 ms> a frame.
Film these scenes with the switch off and on, on the same seed: <scenes>.
```

**Result.** The combination won 4 to 0 in a blind review and the critic raised feel and fun from 7 to 9. On a boost the camera pulls back, sparks and trails fly and the speedometer changes colour in one beat. One rough reading on low quality put it at about 56 fps against 60 before.

To compare for yourself, turn off **Street-racing style** under Settings, Interface, or add `?feel=0` to the address. `?feel=cam,hud` turns on single parts.

### Ration camera moves

The first camera won on a single boost and a single wall hit, and lost in the crowded pack and in a chaotic hit. Its boost surge felt great once and would have fired 10 to 12 times a minute.

| Camera move | First version | Shipped |
|---|---|---|
| Pull-back on a top boost | 1.9 m | 1.45 m, with a 5 s cooldown |
| Surges a minute | 10–12 | About 5 |
| Jolts a minute | 7–9 | About 3.5 |
| Lower, wider view | 0.35 m, 4° | 0.18 m, 2° |
| Pull-back after a heavy crash | 1.3 m for 1.2 s | Removed |
| Lean into drifts | About 2° more | Kept, with a gentler entry |

The crash move took the camera away just as the player was trying to recover. Invented bumps for road joints every 24 m went too, since they matched nothing on the road. Only a stronger boost can break through the cooldown.

**Result.** The trimmed camera won two scenes and tied two. The critic called the gain modest and found no reason to hide it behind an option.

### Keep effects at the edges

The first effects split 2 to 2. Edge blur on the night start and sparks along a wall won. A grey wash and smoke over a hit lost, and so did daylight blur that smeared landmarks.

- Sustained blur dropped from 0.085 to 0.05 and the sharp centre grew wider. The short kick at the start of a boost stayed strong.
- Light trails, which read as laser beams, became shorter and dimmer, and are much fainter in daylight.
- The full-screen flash, lingering smoke and colour fringing were cut. The loss of colour on a hit fell from 0.7 s to 0.35 s.

**Result.** Three wins and a tie. Feel rose from 6 to 7.5.

### Save callouts for news

The new HUD names who hit you and colours the position number as places change. Its first version showed about 23 callouts a minute, with one on screen a third of the time. Drift levels alone caused 9 or 10, though the sparks and meter already showed them.

**Prompt template**

```text
Count callouts per minute in <n> computer-driven races, by kind. Remove
any that repeat what <another cue> already shows. Chain quick overtakes
into one callout and announce only two or more places. Give minor
callouts a shared gap and a per-kind cooldown. Let important ones, such
as being hit or taking the lead, through at once.
```

Now only the top drift level gets a callout, minor ones wait 3 seconds after any other, and the same kind waits 8. The rules are in `src/ui/feel/calls.ts`.

**Result.** Callouts fell to about 7 a minute, on screen an eighth of the time. Rolling speed digits were dropped because mid-roll they looked like a row of bars.

### Frame the start and finish

A low front view of the driver at the finish won at once. The countdown sweep lost in its one-second form, so only the 2.2-second version plays, and restarts and time trials skip it. A last pass hid the HUD until the sweep settles and held the finish shot until results open. All three fixes in that pass won.

## Handling underneath

**Goal.** Get handling right first, as the brief asked. The controller was tuned on a plain test track against about 200 measured targets, drawn from footage and published figures.

![Early karts on the grey test track](../media/greybox.jpg)

**Prompt template**

```text
Build an arcade vehicle controller on a fixed timestep that runs without
graphics. Put every tunable in one file. Measure <acceleration, top speed,
turn rates, boost times> in scripted runs and compare each with its target
in <targets file>. Record any deliberate departure with its reason.
For each optional move, measure the time a clean attempt saves and check
that abusing it saves less.
```

**How it works.** Top speed is 28 m/s. A tight drift charges its three boost levels in 0.85, 1.8 and 2.75 seconds, and each pays a boost of 1.13 times top speed. Karts can also slipstream, glide, grind rails, ride walls and drive on water. Every value is in `src/sim/kart/tuning.json`, and `npm run headless -- tools/handling/run.ts` reruns the measurements.

### Pay for the clean ride

On the first real track, fast boost strips swallowed the reward at the end of a rail or wall. In the fastest class a wall ride saved only 0.14 seconds. Rides were made faster and paid longer. Then a critic found that hopping along a rail every 0.1 seconds saved 1.2 to 1.3 seconds against 0.7 to 0.8 for riding it. Hops now give up some speed and only earn it back, and leaving a wall early forfeits speed.

**Result.** After the fix, a clean ride on that track saved 0.39 to 0.86 seconds, and mashing hops or leaving early saved less in all 16 cases.

### Record every departure

Departures from the targets live in `tools/handling/overrides.json` with a reason each. The one miss in an independent check, 76 of 77 passed, was deliberate: gentle drifts charge at half speed where the target was 0.4, so a steady line through a medium corner still builds a boost.

One exploit stayed. Zigzag drifting down a straight gains up to 3.4%, because removing it cost ordinary drivers 13–19% of their drift boost.

**Result.** Feel and fun rose over the afternoon.

| Review | Blind result | Feel | Fun |
|---|---|--:|--:|
| First drivable version | No earlier version | 8 | 7 |
| Rails, walls, gliding and water | Tie | 8 | 7 |
| First pass on the night track | Won | 8 | 8 |
| Second pass on the night track | Won | 9 | 8 |

The last win turned mostly on the recovery camera, which stopped losing the kart behind the rescue drone. In the final sweep, all 190 computer-driven races finished with no kart stuck or lost. Balance rests on scripted drivers and critic agents, and there was no structured playtest with human players. [Hits and shoves](gameplay-feel.md) covers the later work on collisions.

## What held up

- **Count how often an effect fires.** A surge that delights once in a clip wears thin at ten a minute.
- **Ask the critic for a verdict per element.** Keep, tone down or drop turned two split reviews into defaults in one more round.
- **Build menus from the game's own pictures.** The prototype that tinted and smeared the city came last.
- **Give every part the same switch and the same test scenes.** Separately built parts combined cleanly, and players got a way back to the old look.
- **Test the lazy way to play each move.** A reward that looks right on a clean run can pay more for mashing a button.

---

← [Chasing realism](realism.md) · [Back to the overview](../../README.md) · [Hits and shoves](gameplay-feel.md) →

# Chasing realism

[Back to the overview](../../README.md)

Over 30 December the realism score across 33 fixed views on all five tracks rose from 4.04 to 4.50. The total adds up the small changes critics saw from one round to the next. Up to 500 agents worked on it, aiming for 7.5.

Critic agents scored realism out of 10 against real photos, where 4 is a decent indie scene, 5 a mid-range commercial game, 8 top-tier AAA and 10 a photograph. A separate geometry score covers layout and shape. [The loop](the-loop.md#pass-rules) describes how reviews ran.

![Two race views in the morning and evening, with more trees, hedges and lighter trackside by evening](../media/realism/laps-over-the-day.jpg)

*Two of the fixed views that improved most. Beside OCBC Centre the score rose from 3.75 to about 4.6, and on Cross Street from 4 to 4.75.*

The same lesson came back all day. A change moves the score roughly in proportion to how much of the player's view it fills. Detail on one distant tower disappears in a full frame, while trees and trackside along the kerb show up in almost every one.

Each prompt is a **template**, rewritten in general form from the work our agents did. Pictures come from development builds.

## The first plateau

**Goal.** Find out why approved improvements had stopped moving the overall score.

On the evening of 29 December, Marina Bay stalled near 4.2. An independent reviewer compared rounds blind and went through the latest verdicts.

**Prompt template**

```text
Our quality score has stalled near <score> although individual changes keep
passing review. Compare <earlier round> and <latest round> blind. From the
recent verdicts, report where winning scores end up and whether gains are
shrinking. Compare how much work went into each system with how much of the
player's view that system fills. Check that captures show what players see
and that no large gain is waiting unmerged. Rank the changes most likely to
add a point.
```

**What we found.** Approved changes lifted single objects from 3.9 to 4.7 on average, and each covered a small part of the frame. Between the oldest and newest 30 verdicts the average gain halved, from 1.0 to 0.47, while the winning score stayed flat. Of 168,000 changed lines of code, 48% went to buildings and landmarks and under 3% to trackside and vehicles. Better lighting alone didn't break through either. Path tracing the game's own content stayed near 4.

Single agents took over whole stretches of route and rebuilt them as real streets. Geometry over full laps rose from 4.29 to 4.46 in the first hours, and realism hardly moved.

Overnight a trial generated photographic images from the game's own geometry and baked them back onto roads, barriers, trees and facades. It ran on three 300 m stretches and needed +0.75 from both critics to spread.

**Result.** None of 64 tests reached +0.75 from both critics, and the best repeatable gain was about 0.5. Twenty-six tests, mostly bakes of chains of generated views, averaged +0.06, with smeared asphalt and ghosted facades between the source views. One stretch, on Maxwell Road, was kept.

**Takeaway.** Measure the ceiling of a new method before building its pipeline. On the night track, freely regenerated frames gained 2.75. On one view, an image held to the game's geometry gained 0.50 to 1.75, and building it in the engine left 0.25 to 0.46.

## Close-ups flatter

**Goal.** Make the buildings seen from the race camera accurate, above all the skyline.

After the [night pass on Marina Bay](night.md), about 500 agents worked in roughly 100 teams, mostly on buildings and the skyline. Their reviews looked good. Two hours in, the lap score had risen only 0.09. Trackside ramps and barriers gave half of that and buildings about a third.

![Refitted towers enlarged from a race frame, and the same full frame with that area outlined](../media/realism/closeup-vs-full-frame.jpg)

*Refitted towers on Robinson Road. This was the view where the refits changed the most, about 11% of the frame. One critic preferred the new towers and the other called a tie.*

| Work | In review | In full frames |
|---|--:|--:|
| Sixteen rebuilt sites | +0.44 in close-ups | +0.08 |
| Fourteen downtown tower refits, checked one by one | +0.51 in close-ups | +0.19 |
| The same team's refits together | +0.49 in close-ups | +0.08 |
| Fourteen landmark changes | +0.17 to +0.50 each | +0.03 together over the laps |

A single tower usually fills only a few percent of the view. Averaged over all five laps, even Marina Bay Sands covers about 3% of the frame. The landmark changes in the last row had already been reviewed on full frames, but each on views its builder chose.

**Prompt template**

```text
Measure what <set of changes> adds to the whole game. Build a baseline that
reverts only those changes. Capture both on the same machine from <fixed
views> spread along every route, in the same order. Give two critics full
frames only, with no crops and no hint about what changed.

Count unchanged views as zero and report the mean over all views.
```

**Result.** From then on new work needed a gain in full frames, and teams moved to the buildings that filled the most of them. Later the review tool enforced it. It dropped crops, hid the target building and refused views less than 30 m apart.

**Takeaway.** Rank targets by their share of the player's view before assigning anyone. Then measure a batch of wins together on fixed views, because gains measured on hand-picked views don't add up.

## Whole-view passes

**Goal.** Gain half a point with changes that act on every building in view.

Before noon, small fixes to single buildings stopped. Nine critics listed the biggest gaps in full race frames, led by shallow ground floors, coarse night windows and flat glass. Each team took one broad approach and was judged on evenly spaced views it hadn't tuned on.

| Approach | Result |
|---|---|
| City-wide facade materials and depth | +0.06 on average over the first 16 trials |
| Ground floors and cleanup | +0.04 on average over 34 rounds |
| Sun and shade across the skyline | About +0.12 confirmed |
| Shading, bounce light and haze on facades | Up to +0.21 with one critic |
| Taller, airier tree canopies across a track | None of 13 approaches confirmed |
| Sun and shade, brightness and shading combined | +0.12, with 17 wins and no losses |

The combination did no better than one of its parts. At full strength it darkened facades twice, so it had to run at milder settings. None of these passes was adopted. The first six facade trials had touched only 1–8% of the frame.

### Rebuild a whole street together

Rebuilding the frontages along a whole street did a little better. Across 27 confirmations it averaged +0.19, with 261 wins and 22 losses.

![Cross Street before and after, with the rebuilt frontage on the left and the hotel tower ahead outlined](../media/realism/cross-street-frontage.jpg)

**Prompt template**

```text
Replace the generic buildings along <300–450 m stretch>, on both sides.
Estimate each building's share of the forward view every 25 m and work in
that order. Use current photos taken in the direction of travel. Get the
silhouette, storey count and the one or two features people recognise right
first, then recess the ground floor. Share one kit of shopfronts and
canopies along the stretch and keep models lean. Leave an existing model
alone unless yours is clearly closer to the photos.

Before tuning, set aside eight evenly spaced views for confirmation.
```

**How it works.** On Cross Street five builders each tried a different method, and none was confirmed. In the second round one builder took the best version of each building from across the team. The three new models total 33,000 triangles, and the result drew 49,000 fewer triangles per frame than before.

**Result.** Cross Street scored +0.31 in review and +0.19 in the independent check, with 13 wins and no losses. Frames where at least a quarter of the image changed gained 0.33, and the others 0.10. Three replacements on Merchant Road passed at +0.18. Three scattered towers on Cecil Street changed under 10% of each frame. They reached only +0.10 and were left out, since they also added up to 44 MB of graphics memory.

**Takeaway.** The large gains, 0.4 to 0.7 in single views, came from replacing a generic building with a recognisable one. Streets that already had hand-built models stayed near +0.1. Pick places where several replacements together fill about a quarter of the frame.

## One mismatch at a time

**Goal.** With a smaller team, fix the clearest differences from reality that fill a good part of the frame.

By mid-afternoon the gains that still showed up in lap scores were specific: an invented upper block removed, missing awnings added, trackside cleared from a view. A team of about 30 took over to hunt for more of those.

**Prompt template**

```text
Survey <route> for places where the game clearly differs from reality in
something that fills at least 5% of the frame for 100 m or more. Capture a
view every 100–150 m and compare each with photos taken from the same spot
and direction. Check the camera position first. Look for wrong massing,
missing signature features, blocked views and missing or excessive planting.
Skip <out of scope>. List your best findings with what the game shows, what
is really there, the share of the frame and your confidence. Build nothing
yet.
```

**How it works.** The first survey ranked 24 mismatches. Most were trees that were too dense or too sparse, and race dressing that hid the real view. Each fix had one owner, an off switch and a budget of about 0.5 ms and 20 MB. Before tuning, the builder split the views into a few to work on and more to confirm on. Confirmed fixes went to an independent check in batches, which passed above +0.1. The [mismatch survey template](../prompts/mismatch-survey.md) has a fuller version of this prompt.

### Open up what hides the city

![A solid wall ride on Straits View replaced by glass in a slim steel frame](../media/realism/glass-wall-ride.jpg)

A solid 7 m wall ride closed off one side of Straits View. Karts drive on it, so it had to stay. It became clear glass in a slim steel frame, modelled on a pavilion at that corner, with frosted chevrons to mark the riding surface. The same idea opened two more wall rides at night, one of which had hidden the Fullerton Hotel.

![Raffles Quay before and after its steel arches were removed, and a rebuilt shophouse row on South Bridge Road](../media/mismatch-fixes-2.jpg)

| Fix | Frames checked | Gain in the independent check |
|---|--:|--:|
| Glass wall ride on Straits View | 1 | +0.38 |
| Five steel arches removed before the Raffles Quay finish | 2 | +0.25 |
| Glass wall ride in front of the Fullerton Hotel | 2 | +0.25 |
| Rows of tall trees and shrubs on Bayfront Avenue | 2 | +0.25 |
| Real layout on the Marina Bay Sands roof deck | 3 | +0.25 |
| Taller canopy on the approach to Supertree Grove | 3 | +0.21 |
| Elgin Bridge given its real low, heavy white arch | 3 | +0.17, and +0.50 up close |

With so few frames, the figure for any one fix is rough. Half of all 34 fixes came from the track team and opened up trackside. None of those 17 lost a judgement.

### Expect half the gain to survive

| Batch | Fixes | In review | Independent check | Wins–losses |
|---|--:|--:|--:|--:|
| 1 | 6 | +0.28 | +0.19 | 22–0 |
| 2 | 6 | +0.21 | +0.04, failed | 12–12 |
| 3 | 8 | +0.26 | +0.14 | 30–0 |
| 4 | 6 | +0.33 | +0.17 | 30–0 |
| 5 | 10 | +0.31 | +0.15 | 36–2 |
| 6 | 4 | +0.34 | +0.102 | 20–0 |

**Result.** Five of six batches passed and 34 fixes went into the game. Two fixes from the failed batch passed when checked again in the fifth. Among the four dropped was a white truss canopy on Smith Street that competed with the lit signs at dusk.

**Takeaway.** Winning nearly every comparison says little about size, so ask critics for a score as well as a preference. Read their instructions too. The third batch first scored +0.04 because the critics' brief rewarded any more open view, which punished newly planted trees. After new critics re-judged the tree fixes with a brief that followed the photos, it reached +0.14.

Removing things can also cost time. Taking away the arches added about 0.2 ms, because the city behind them now had to be drawn.

## Stopping

**Goal.** Stop when the remaining fixes are too small to matter.

Every team had orders to stop once its area had nothing promising left. The building and landmark teams ran out within about an hour and a half. Second surveys of every track found only short or weakly supported fixes, and the last batch, mostly slimmer railings and kerbs, barely passed.

**Result.** The afternoon's fixes moved the lap score from 4.46 to 4.50, measured before the last batch. Most covered about 100 m of road, and only 12 of the first 30 lay near one of the 33 fixed views, so that figure understates their local effect.

| Track | Morning | Evening | Geometry |
|---|--:|--:|--:|
| Skyline Leap | 4.3 | 4.8 | 5.4 |
| Five-Foot Dash | 4.2 | 4.7 | 5.2 |
| Bumboat Bend | 4.1 | 4.5 | 5.1 |
| Under the Lights | 4.0 | 4.4 | 5.1 |
| Canopy Afterglow | 3.5 | 4.0 | 4.7 |

Over the whole day, changes to trees and trackside contributed at least as much as buildings. The critics' remaining complaints were wide roads, plain asphalt and flat road lighting. Road width, road surface and track lighting were out of scope, though the reviewer behind [the first plateau](#the-first-plateau) had already named the wide, plain road as the top limit.

## What held up

- **Spend effort on what fills the frame.** Removing trackside that hid the city paid better than adding detail to single towers.
- **Judge full frames from the player's camera,** spread out and without telling critics what changed.
- **Fix one concrete mismatch per task.** Broad shader and lighting passes over the city stayed near +0.1 to +0.2.
- **Budget for half.** Gains in independent checks were usually about half those in review.
- **Compare against photos from the same spot.** Most apparent holes in the skyline turned out to be reference photos taken somewhere else.

---

← [Marina Bay at night](night.md) · [Back to the overview](../../README.md) · [Menus and race feel](presentation.md) →

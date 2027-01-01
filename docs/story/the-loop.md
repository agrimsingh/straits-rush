# The loop

[Back to the overview](../../README.md)

Changes to how Straits Rush looks and feels usually had to beat the current game in a blind review before they were merged. This page shows the loop as it ran during the day on 30 December, how it got that strict, and [prompt templates](../prompts/README.md) for running it yourself.

```mermaid
flowchart TD
    B["Three or more builders try different approaches"] --> S{"First blind review<br/>1 critic, 4 views"}
    S -- "fails" --> R["Change approach, or stop after two flat rounds"]
    R --> B
    S -- "passes" --> C{"Confirmation<br/>2 critics, 6 to 8 views"}
    C -- "fails" --> R
    C -- "local change passes" --> M["Measure cost and merge"]
    C -- "broad change passes" --> U{"Check on unseen views<br/>separate team, 2 critics"}
    U -- "fails" --> R
    U -- "passes" --> M
    M --> L["Rescore 33 fixed lap views every 90 minutes"]
    L --> B
```

## Pass rules

Critics scored realism from 1 to 10 in quarter points. On that scale 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph. A gain is the average difference between the new and old frames.

| Stage | Critics | Views | To pass |
|---|---|---|---|
| First review | 1 | 4 | Gain of at least +0.25 and wins in three quarters of the views |
| Confirmation | 2 | 6 to 8, at least half not used for tuning | The same bar, met by each critic |
| Check on unseen views | 2 | About 8 to 10, chosen by a separate team | Mean gain above +0.1, and at least two thirds of the judgements that weren't ties |
| Cost check (added later) | None | 3 or more positions | At most 0.5 ms of added GPU time and 20 MB of memory |

- A tie counts against the new version in the first two stages.
- One rejection fails a review. Critics rejected lost track edges, thinned crowds, hidden landmarks, invented layouts and broken rendering.
- The lower bar on unseen views is why gains such as +0.17 and +0.19 passed on other pages. Single buildings skipped that check. Light, water, sky, whole areas and batches of fixes needed it.
- Some work got its own bar. Shadow fixes needed +0.5 on a separate shadow score, wins in most views and no loss in realism. Later, passes across whole views were checked on 8 to 15 evenly spaced frames.

## One team, one folder

Before building started, a short contract fixed the stack, the coordinate system and who owned which folder. Handling lived in `src/sim/kart/`, each track in `src/tracks/<id>/` and each landmark in `src/world/landmarks/<id>/`. Twenty minutes in, a shared scaffold was ready.

- **Discovery by file name.** The engine finds tracks, landmarks and systems on its own, so adding one needs no edit to a shared list. See [Discovery](../ARCHITECTURE.md#discovery).
- **Placeholders.** The engine shipped stand-ins for missing parts. A team's real module replaced its stand-in, so nobody waited.
- **Ship a base early.** A critic could accept a first version that others depended on, with follow-ups listed.
- **One way in.** Normally only team leads merged, after type checks, tests and a smoke render. A landing script retried when another team got there first.
- **A switch on each change.** Later changes could be turned off with a URL flag. That made matched captures, cost checks and rollbacks cheap.

Agents shared a folder for everything outside the code:

```text
shared/
  handbook.md                    goals, rules, how to merge
  contract.md                    stack, coordinates, folder owners
  requests/<to>--<from>--<topic>.md
  guides/<topic>.md              how to use another team's code
  reviews/<team>-<topic>-r<N>/   captures and references
  verdicts/<team>-<topic>-r<N>.md
  status/<team>.md               four lines, updated every ten minutes
  inbox/<team>-<time>-<topic>.md milestones and blockers for the coordinator
media/<team>-<topic>-<time>.jpg
```

An agent that needed a change in someone else's folder wrote a request. More than 1,000 were filed. A shortened one from handling to tracks:

```text
Boost strips fire when driven backwards (low priority)
Ordinary boost pads now ignore a kart crossing against their direction.
Boost strips still boost a kart driving the wrong way. A similar heading
check there would make them consistent.
```

The simulation runs at a fixed 120 steps a second and is deterministic. It runs without graphics, so hundreds of races could be tested quickly and the same moment could be filmed again from another camera. One retune of AI and items was judged over 192 races and cut the winning gap on the night track from 2.0 to 0.5 seconds.

## Build from photos

Almost any place in Singapore has been photographed. Builders looked for photos of the exact building or street first and took shapes, colours and layout from them.

A shared library held about 2,900 photos within the first 90 minutes, half of them with a camera position and viewing direction. Another 178 were held back for final testing. Builders added what they found and could ask the library team to fill gaps.

Each round used fixed cameras matched to those photos: render beside the photo, list the biggest differences, fix them, compare again. Critics rejected reviews without photos and invented features that a photo contradicted.

- **Use several ordinary photos.** A night look fitted to one dramatic long exposure scored up to +0.67 in review and +0.21 on unseen views.
- **Check the camera position.** Some towers reported missing turned out to be photos placed in the wrong spot.
- **Prefer recent photos.** Later checks of dusk and night scenes used photos from 2023 onward.

Late in the build this became a survey of whole tracks. The [mismatch survey template](../prompts/mismatch-survey.md) finds the differences worth fixing.

## Blind review

1. The builder captured the current game and the candidate from the same cameras.
2. The team lead, and later a script, shuffled the labels and kept the key.
3. A critic agent that hadn't built the piece picked a winner, scored both sides and listed fixes.
4. Apart from first versions and shared interfaces, only improvements were merged.

![Two unlabelled race frames marked A and B, one with an open fence and one with a tall hoarding](../media/history/blind-pair.jpg)

*The kind of pair a critic sees, taken from the last lap rescore. A is the newer frame. Both critics scored it 0.25 higher for opening up the view that the hoarding in B hides.*

A first-version verdict on the Marina Bay track shows what made critiques useful. This is a shortened version:

```text
Approve as a base: yes. Layout 7, feel 7, fun 5.

Full-width boost strips cover 43% of the lap. Drifting and tricks save
only 2.2 s. The four left turns all bend about 90 degrees on a similar radius.

1. Shorten the strips and make some half width, so there is a choice.
2. Extend one corner into a 170 to 200 degree arc.
3. Make the shortcut worth 1.5 to 2.5 s. It saves 0.5 s now.
```

About 860 blind reviews ran in the first twelve hours. For gameplay clips, use the [clip critic template](../prompts/clip-critic.md). The capture, comparison and batch race tools are in `tools/eval/`.

## Stricter reviews

Early gains were inflated. Team reviews reported +0.5 to +1 while the score over full laps moved from 3.89 to 3.98. A fresh critic then judged the same frames from three rebuilt night stretches.

| Stretch, three views each | Original review | Same frames, fresh critic |
|---|--:|--:|
| Esplanade Bridge and Fullerton Road | +1.17 | +0.08 |
| Bayfront Avenue | +1.00 | +0.33 |
| Near the Singapore Flyer | +0.92 | +0.25 |
| **All nine views** | **+1.03** | **+0.22** |

![Fullerton Road at night before and after a lighting and trackside rebuild](../media/history/recheck.jpg)

*One of those pairs. The first critic gave it +1.25 and the second +0.25.*

Those reviews had kept the candidate on the same side in every pair and asked for approval against a stated pass mark. The critic who approved them later estimated that they gave about twice the gain of lap scoring. After that:

- Sides were shuffled separately for every pair, and one or two identical pairs were mixed in as controls.
- Critics scored the whole frame from the race camera and were never told the pass mark. A script applied the rule.
- Critics got 18 example frames with agreed scores to anchor the scale.
- In ordinary reviews a change needed at least +0.25 and wins in three quarters of its views. Later, two critics had to confirm it.
- Broad changes also had to pass [a check on unseen views](../prompts/unseen-check.md). That check passed at just over +0.1 when two thirds of decided judgements preferred the change.

A daytime stretch checked the same night held up, at +0.35 when it was switched on and off in the same build.

## Competing approaches

For about seven hours on 30 December, after the night pass, each task had three or more agents, usually up to five, trying different approaches at once. Use the [builder round template](../prompts/builder-round.md) and the [frame critic template](../prompts/frame-critic.md).

- **First verdict in about 25 minutes,** before any optimisation. The change had to be obvious at a glance.
- **Several variants in one review.** Up to three went into the same pack against the same baseline.
- **Stop after two rounds without a clear gain.**
- **A shared pool of critics.** Builders submitted directly to a queue, which handled about 3,000 reviews that day.
- **Claim a target** in a shared folder so two teams didn't rebuild the same thing.
- **Merge within about 15 minutes** of confirmation. Promising gains below the bar could be offered to the art direction team to combine.
- **Measure cost yourself** with a live switch. See the [cost check template](../prompts/cost-check.md).

Most attempts were thrown away. In the first half hour of the [night pass](night.md), nine of more than 120 trial rounds cleared its higher bar of +0.5. One team's best results all relit the same waterfront building, which the combined candidate already covered.

About every 90 minutes the 33 fixed lap views were compared blind with the previous round, and the changes were added up. That number helped decide where agents went next.

## Where critics went wrong

| Problem | What happened | Remedy |
|---|---|---|
| Leaky blinding | Gains of +1.03 rechecked at +0.22 | Shuffle each pair, hide the bar, let a script decide |
| Close-ups | Sixteen sites gained 0.44 in crops and 0.08 in full frames | [Full frames only](realism.md#close-ups-flatter), with the changed building unnamed |
| Critics disagree | A trial scored +1.56 with one critic and +0.44 with another | Require two critics |
| Lucky winners | The two early leaders of the night pass fell from +0.75 to +0.4 or less | Confirm on more views |
| Tuned views | Three of the first five broad lighting changes failed on unseen views | A separate team picks the views |
| Stale baseline | A combination gained 0.62 on an old baseline and 0.04 on the current game | Capture the baseline from the current build |
| Copied notes | One critic reused earlier notes word for word | Score each pack fresh and add critics for a surprising result |
| Overshooting | Fixing overlit towers made some too dark | Name both ways to fail |
| Wrong goal | Three critics chose the same promo story, and the owner rejected it | [Settle direction with a rough preview](videos.md#the-turn) |

In the shared pool, about 2,200 candidates were judged by more than one critic. In a quarter of those, the critics split on whether the candidate passed.

## Limits

- Critics judged from frames and measurements. There was no structured playtest with human players.
- The scale was tightened during the build, so early and late scores are only roughly comparable. The critics who calibrated the scale placed the same frames about half a point above the lap scores. Compare gains within one review.
- On short stretches there was often no unseen photo of the right spot, so many checks used public photos the builders could also see.
- Adding up small steps can overstate progress. One direct comparison across two rounds gave +0.14 where the steps summed to +0.21.
- Fixed views miss local fixes. Only 12 of 30 late mismatch fixes lay within 20 m of one of the 33 scored views.

---

← [How we got here](how-we-got-here.md) · [Back to the overview](../../README.md) · [Building the city](city.md) →

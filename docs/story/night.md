# Marina Bay at night

[Back to the overview](../../README.md)

When the game was first frozen on the morning of 30 December, the night view of Marina Bay Sands looked far from its reference photo. The towers were overlit white, the waterfront was cold and the reflections were choppy and colourless. The freeze was lifted for one focused pass. Two hours later a new night look was in the game, with the largest gain in any independent check.

The pass worked because many agents tried different looks at once, every part had its own switch, and views the builders never saw caught a look that had been fitted too closely to one photo. The rest of this page covers that pass and the fixes to night lighting that followed.

Critic agents scored realism out of 10, where 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph. Each prompt is a **template**, rewritten in general form from the work our agents did. Pictures come from development builds.

## Many trials, one result

**Goal.** Make Marina Bay at night look like its photos, and put one combined result into the game.

**Prompt template**

```text
<scene> at night looks far from <reference photos>. The gaps are <list>.
You own one approach: <direction>. Commit to it fully, because other agents
cover the other directions. You may change <layers>. The result must look
clearly different at a glance.

Limit the change to <hours> and <area>, and leave daytime untouched. Put
two or three variants behind one switch and give each layer its own switch
and its own file, so winners can be merged.

Get a first verdict on four shared views within 25 minutes. Stop after two
rounds without a clear gain. Hand over the commit, the scores and what
worked in each layer.
```

**How it works.** About 100 agents were assigned. Thirty went to the lead team, mostly for looks that changed every layer of the frame. The others took water and grading, landmark lighting, skyline windows, the promenade and performance.

Within minutes the lead team published one capture tool, a shared set of views, a map of where each night light lived in the code, and a pool of critics. A trial was first screened by one critic on four views. Winners went to two critics on nine views, including two from the race camera. Six more views guarded daytime and other parts of the city.

**Result.** More than 120 trial rounds were reviewed in the first half hour, and nine cleared the bar of +0.5. The two early leaders scored +0.75 with one critic and fell to +0.4 or less when two critics checked them on more views.

A change to a single layer rarely reached +0.5, so steady gains from +0.25 were accepted as parts for the combination. Critics marked down broad smeared reflections, one amber cast over the whole skyline, heavy glow and haze, and a brighter, flatter road.

One trial shows how a second round could turn things around. Its first attempt pulled all light toward warm tungsten, and its three variants lost between 0.12 and 0.44. The second warmed only emitted light and kept the blue roofs. It won all four views at +0.44, then settled at +0.22 with two critics.

![The amber variant of the first round beside a second attempt that keeps the blue roofs and mixed colours](../media/realism/early-trial.jpg)

**Takeaway.** Make every layer switchable from the start. Five agents then built competing combinations from the same parts. Builders were told to hook a new function into one call site per layer and leave shared lines alone.

## Three candidates

**Goal.** Find a combination that holds up on views the builders never tuned on.

![Marina Bay Sands and Jubilee Bridge before and after the night pass](../media/bay-night.jpg)

| Candidate | In review | On unseen views | What changed |
|---|--:|--:|---|
| First | +0.67, +0.44 | +0.21 | Darker towers and long, smooth reflections |
| Second | +0.48, +0.52 | +0.40 | Rippled reflections, a lit ArtScience Museum, softer blue and gold |
| Third | +0.57, +0.38 | +0.50 | Calmer water and adjusted museum lighting |

Review scores are from two critics. The first candidate was checked on six unseen views and the other two on ten. On the six they share, they gained 0.21, 0.38 and 0.50.

### Match several kinds of photo

The first candidate gained about a point on the main view across the bay. On unseen views it added 0.50 for the skyline and the Esplanade and lost 0.08 for Marina Bay Sands. Critics described smeared vertical curtains of light over near-black water, a dim museum, flat blue roofs and heavy orange light. The look had been fitted to one long-exposure photo.

![The first candidate's smeared gold reflections and dim museum beside the third candidate's rippled water and lit museum](../media/realism/bay-candidates.jpg)

**Prompt template**

```text
Our look for <scene> won in review and failed on unseen views. It copies
<one reference photo> too closely. Add <n> views matched to ordinary
handheld photos and judge against those from now on.

Fix one fault only: <fault>. Build on top of the current candidate, compare
with its frames captured on the same machine, and hand over a single commit
that needs no new assets.
```

Six new views of Marina Bay Sands were matched to handheld night photos. Judged that way, the first candidate scored +0.08 and −0.12. Agents fixed one fault each on top of it. Rippled water was the strongest fix, worth about 0.4 to 0.5. In a head-to-head of water fixes, ripples beat glints. Stronger glow looked like haze, and two bundles that stacked separate fixes averaged under +0.2.

### How the final look works

The shipped look joins parts from several teams. The towers were relit again later that morning.

- **Water.** Two blur passes stretch the reflection of the city into long, gapless streaks. The swell bends them, and the faces of the waves brighten or dim them. Bright light carries through while dim sky stays deep, and a faint fill keeps the ripple visible between reflections. The code is in `src/render/longexp/`.
- **Towers.** A step at the end of the landmark shader replaced the light on Marina Bay Sands with a palette matched to night photos. Glass went dark, each lit room got its own strength, and a soft limit on brightness kept the hue.
- **Waterfront.** Seen from across the bay, the base of the complex turns into storeys of golden rooms in brighter and quieter runs. Each panel of the blue roofs glows over its own fitting and darkens toward the seams.
- **Museum.** Each petal of the ArtScience Museum has its own floodlight from below. All of them lean the same way, so a lit edge meets a shaded edge. Between 200 and 550 m the light grows up to 35% stronger, which keeps the museum readable across the bay. On its own this fix gained 0.25 from both critics.
- **Skyline.** Individual towers get their own share, colour and pattern of lit windows from a table in the building shader.

The third candidate changed only the water and the museum light of the second, after critics called its foreground waves large and glossy.

![Large glossy waves in the second candidate beside calmer water in the third](../media/realism/calmer-water.jpg)

**Result.** Head to head with the second candidate, the third won 28 judgements from three critics and lost none. Under stricter handheld criteria it tied. A stronger alternative did slightly better in the first comparison and lost in the second, so the milder one went forward. On ten unseen views both critics preferred the third candidate in every view, and medium and high quality scored the same. It was in the game less than two hours after the pass began.

**Takeaway.** Choose reference photos from several photographers and exposures before tuning starts. A long exposure and a phone snapshot of the same place disagree about water, glow and colour, and agents will faithfully copy whichever one they are given.

## Too many windows, then too few

**Goal.** Light each tower the way recent photos of that tower show it.

Later that morning many new towers were modelled. An early attempt at calmer skyline lighting had gone too dark, so builders were told to keep facades readable and windows fairly dense. They overshot. In a check on unseen views the daytime skyline gained 0.29 and the night skyline failed at +0.06.

An audit of 13 newly built groups of towers found 12 of them overlit. Most spread lit windows evenly over every floor. Real photos show a few lit runs between long dark stretches.

![South Beach enlarged from two race frames, with dense lit windows before and fewer after](../media/realism/window-refit.jpg)

*South Beach, enlarged from two race frames. The hotel and homes tower had about three times too many lit windows. The office tower beside it keeps the white light lines that identify it.*

**Prompt template**

```text
Check the night lighting of <buildings>. Gather at least four recent night
photos of each main building and skip marketing renders. For each one,
estimate the share of lit windows, their pattern and colour, any wash on
the facade and the brightness of the crown. Compare brightness with the
neighbouring towers in the same photo.

Write down photo values against rendered values and say whether the
building is overlit, about right or underlit. If it is off, change only its
night lighting. Keep the lit features that identify it and keep the facade
readable. Add no lit windows the photos don't show.
```

**How it works.** One builder refitted each group. Automatic measurement proved unreliable across exposures, so the shares are estimates by eye, checked against the values in the code. Many phone photos were dark, which is why brightness was judged against neighbours in the same frame. Afterward every night change to a landmark had to record its lit share and brightness against recent photos.

| Building | Lit windows before | After |
|---|--:|--:|
| The Arcade | 56% | 15% |
| 6 Raffles Quay | 76% | 40% |
| Parkroyal Collection Marina Bay | 65% | 28% |
| South Beach hotel and homes | 36–42% | 17% |
| Pan Pacific | 35% | 16% |
| Suntec City | 34% | 23% |

**Result.** Critics preferred the South Beach refit in all 16 close-up judgements. Across the skyline, the views that had guided the fixes now scored +0.56. On 14 fresh views the score was +0.17, with 16 wins and 7 losses. The bar was just over +0.1, so that was a narrow pass, and the fresh figure is the one that counted. [The loop](the-loop.md#pass-rules) explains how these checks worked.

A few towers went too dark in the process. On one tower at Collyer Quay, grouped rows of lit windows came back and raised the lit share of its visible face from 20% to 57%. Corrections like this barely moved full race frames, scoring under +0.1 on average.

**Takeaway.** Check the date of every night photo. Some apparent losses rested on photos from 2016 to 2018, so night checks moved to photos from 2023 on. Even then, two losses came from photos taken while a nearby hotel was closed. One general rule about density can't fit a whole skyline, where photos showed anything from about a tenth of the windows lit to more than half.

### Hold landmark light steady as exposure changes

**Goal.** Marina Bay Sands should look the same from the dark waterfront as from the floodlit track.

![Overlit Marina Bay Sands towers beside the same view with their light held back](../media/realism/mbs-exposure.jpg)

**Prompt template**

```text
The light on <landmark> was tuned in <bright views> and washes out in
<dark views>, where auto exposure opens up. Record the exposure in both
kinds of view. Above <threshold>, take back part of each extra stop, with
a separate share for lit windows, unlit walls and floodlit surfaces. Leave
the output untouched below the threshold. Reuse the existing shaders and
include <bright views> in the review to confirm they don't change.
```

**How it works.** Just before delivery, the towers looked far too bright from across the water. They had been relit that morning and tuned on race views, where the floodlit road holds exposure between −0.9 and −0.7 stops. Over dark water the camera opens toward +0.9. Above −0.5 stops, `src/world/landmarks/marina-bay-sands/mbs-ev.ts` now takes back about one stop of window light for each stop the camera opens, and a little more on walls and the roof deck.

**Result.** Brightness on the affected part of the towers fell from 124 to 67 on a 0–255 scale, in the main view, back near the approved level of 68. Two critics preferred the fix in all eight comparisons, by 0.31 and 0.38. Four race views stayed unchanged and tied every time. The fix costs about 0.05 ms.

**Takeaway.** Tune emissive light at both ends of the exposure range. A landmark that ignores auto exposure will look right only where it was tuned.

## Limits

Most of the gain from the night pass is in views across the bay. Over full laps of all five tracks the score moved only from 4.04 to 4.06. The night race itself rose from 3.97 to 4.06, with four views better and one worse. Critics still saw some overly bright reflections, blocky hotel windows and a flat Esplanade.

The look applies in full on the night race around Marina Bay. Water and grading fade in during the evening and only near the bay. The relit landmarks show from other tracks too.

When it went in, the look added roughly 10–20% to graphics time in the night race. Within the hour nearly all of that was traced to one search loop in the tower lighting shader, whose length varied from pixel to pixel and slowed buildings even by day. Giving the loop a single bound per draw call cut graphics time in the night race on medium from 15.1 to 13.5 ms, with the picture unchanged. [Performance](performance.md#look-for-costly-loops-in-shared-shaders) covers more of this work.

## What held up

- **Give each layer its own switch.** Competing trials could then be merged into one look.
- **Match several kinds of photo.** A look fitted to one long exposure lost ground on unseen views of Marina Bay Sands.
- **Recheck on fresh views.** The window refits scored +0.56 on the views that guided them and +0.17 on new ones.
- **Fit night light building by building.** Count lit windows in recent photos and keep the features that identify each tower.
- **Check a look from every camera that shows it.** Marina Bay Sands was tuned on race views and came out too bright from the waterfront.

---

← [Landmarks and accuracy](landmarks.md) · [Back to the overview](../../README.md) · [Chasing realism](realism.md) →

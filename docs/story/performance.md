# Performance

[Back to the overview](../../README.md)

Straits Rush was meant to hold a steady 60 frames per second on a typical laptop. No track reaches it. On the afternoon of 29 December, before roads and trees were in, the night race at Marina Bay had room to spare. By the next morning every benchmark route was over budget. Most of what the performance team did after that removed crashes, stalls and waste while keeping the picture the same.

Each prompt is a **template**, rewritten in general form from the work our agents did.

These figures come from live races on cloud Macs at medium quality and 1080p, shortly before the final fixes.

| Track | Average fps | Slow fps |
|---|--:|--:|
| Canopy Afterglow | 47 | 28 |
| Skyline Leap | 30 | 16 |
| Under the Lights | 30 | 19 |
| Bumboat Bend | 30 | 14 |
| Five-Foot Dash | 32 | 13 |

Each row averages the first 40 seconds of two races started from the menu, stalls included. Slow is the 95th percentile frame: one frame in twenty is slower than that. Single frames lasted up to half a second.

Nobody ran the game on a physical laptop. Laptop estimates come from a separate benchmark that samples several stretches of each track and multiplies GPU time by 2 and CPU time by 1.4, to approximate a laptop such as a base M2 MacBook. It estimated 29–48 fps for a typical frame in races and 43–59 fps in free roam.

## If it runs slowly

Open Settings, go to Graphics and set Quality to Low. Do this before you start a race. Once the city has loaded, changing quality reloads the page and ends the race in progress. You can also add `?quality=low` to the address. The backtick key (`` ` ``) shows a performance overlay while you drive.

The figures on this page are for medium quality. Low draws less detail and switches to simpler models sooner.

## The crash on quitting

**Goal.** Make sure a player can leave a race as safely as they start one.

In final testing, 190 simulated races and 84 visual checks found nothing serious. Then quitting a race that had run for about 30 seconds ended in a graphics error, in both runs on one machine and again on a second. Restarting did the same. Short test drives passed.

**Prompt template**

```text
Play <level> in the real game for at least <time>, long enough for any
automatic quality change to be queued. Then quit, restart and change the
quality setting by hand. Record the longest pause and any graphics error.
Move any change that rebuilds many shaders to the next page load, and
repeat every case.
```

**What we found.** When a race ran slowly, the game waited until it ended to lower the graphics quality. That recompiled about 60 shaders at once and overwhelmed the graphics card. The wait itself was an earlier fix: the day before, lowering quality in the middle of a race had frozen the game for 27 seconds.

**Result.** Quality no longer changes while the city is loaded:

- An automatic step down applies on the next visit. Three quits and two restarts with a step down pending all survived.
- Picking another quality level in Settings reloads the page and ends the current race. Before that, switching to low by hand froze the game for 23 seconds and then crashed.

The cost is that a slow machine keeps its starting quality for the whole first visit.

**Takeaway.** In testing, quit and restart after at least 30 seconds of slow play in the real game.

## Loading

A first visit takes 85–94 seconds before a race can be driven, and about a minute of that goes on preparing shaders. Later races in the same session load in about 10 seconds.

### Prepare the opening behind the loading screen

**Goal.** The first seconds of a race should be playable, even on a first visit.

**Prompt template**

```text
Start <level> through the menu with an empty shader cache. List every
shader first drawn after the loading screen goes away, including those
needed by the opening camera move. Draw them during loading, a few at a
time, with a cap of <seconds>. Report loading time, time until the player
has control, and frame rate and worst frame over the first 15 seconds.
```

**What we found.** Races started from the menu open with a 155° camera sweep, and loading had prepared only its first view. About 30–45 shaders were then built as the camera turned. Later, about 20 shaders for detailed buildings were still being compiled during the countdown. Preparing those buildings and their reflections during loading, in small steps capped at 15 seconds, changed the opening in an early test at 720p across four tracks:

| First visit, average of four tracks | Before | After |
|---|--:|--:|
| Frame rate, first 15 seconds | 6.8 fps | 33.4 fps |
| Worst frame | 2.6 s | 0.3 s |
| Countdown | 15.6 s | 4.5 s |
| Loading screen | 48 s | 61 s |

The loading screen grew by 13 seconds, yet players could drive only 2 seconds later, because the countdown no longer stalled. This preparation covers races started from the menu. Free roam can still pause for around a second.

**Takeaway.** Measure loading until the player has control. A shorter loading screen often just moved the wait into the countdown.

### Count shaders as loading time

Each lit shader cost about half a second to prepare. Merging near-duplicates for racers, items and landmark glass helped early on. Over the morning of 30 December each race then gained about 28 lit shaders, nearly all from landmarks and skyline groups. About half of the landmark growth came from edits that quietly broke the sharing. In one test the wait went from 64 to 101 seconds, and new content was required to reuse existing shaders.

Three attempts to trim other loading work didn't get players driving sooner. Time saved early in loading reappeared later, when the same shaders had to be compiled anyway.

## Look for costly loops in shared shaders

**Goal.** Find code that makes every surface more expensive, even where its effect is off.

**Prompt template**

```text
GPU time rose after <change>, and hiding the new content doesn't bring it
back. Find shader code that <change> added to shared lighting. Compile it
out to measure the full cost. Then try rewrites one at a time in the same
session: replace break and continue with guarded blocks, and give loops
one bound for the whole draw. Keep the smallest rewrite that recovers the
cost, count the pixels that differ, and add a test that guards the fix.
```

**What we found.** Four times in seven hours, the shape of a single loop in shared shader code slowed whole scenes. Each fix left the image unchanged. The two middle results are estimated laptop frame times on Five-Foot Dash, and the last is measured GPU time.

| Where | Cause | Fix | Result |
|---|---|---|---|
| Kart shadows | One `continue` | Plain `if` | 15–22% less GPU time |
| Shop interiors | Loop counting down | Count up | 45.9 to 33.4 ms |
| Tree shadows | `break` mixed with `continue` | Guarded block | 62.3 to 37.8 ms |
| Night lighting on towers | Loop length varying per pixel | One bound per draw | 15.1 to 13.5 ms |

The tree shadows covered a single street, but every lit pixel paid for them. The tower lighting was meant for [Marina Bay at night](night.md) and added 2–3 ms to a daytime track. With one bound per draw, it cost no more than having the effect off. Builders were told afterwards to keep new shader code local and avoid loops of varying length.

## Stop waiting on the GPU

**Goal.** Even out frame times in live play.

![Frame times on three tracks before and after blocking reads from the GPU were removed](../media/perf/frame-times.jpg)

*An earlier test on shorter stretches than the full laps in the table below.*

**Prompt template**

```text
Record frame times over a live run of <level> and group the frames over
<ms> by cause. List every read from the GPU back to the CPU and how long
each waits. Where the value is known, compute it on the CPU. Fetch the
rest without blocking. Compare 95th percentile frame time and slow frames
over a full run, and check that the values still match.
```

**What we found.** The game read one pixel of exposure data back from the GPU about four times a second, and each read waited 60–75 ms. The Three.js call used was named `readRenderTargetPixelsAsync`, but its last step still waited for all queued GPU work. On Five-Foot Dash the value was fixed anyway.

**How it works.** Fixed values are now computed on the CPU. The others travel as 16 bits through occlusion queries, which don't block.

**Result.** Over full laps, with one lap per side:

| Track | 95th percentile, before | After | Frames over 60 ms per 10 s |
|---|--:|--:|--:|
| Canopy Afterglow | 57 ms | 34 ms | 20 to 5 |
| Bumboat Bend | 84 ms | 55 ms | 44 to 15 |
| Skyline Leap | 91 ms | 62 ms | 44 to 18 |
| Under the Lights | 71 ms | 50 ms | 30 to 14 |
| Five-Foot Dash | 106 ms | 89 ms | 54 to 35 |

Average frame rate stayed about the same.

## Other fixes and costs

### Make builders measure cost

**Goal.** Know what a change costs before it goes in.

At one point five of six proposed changes went over the limit of 0.5 ms of GPU time or 20 MB of memory, and several had been reported as free. Builders got a three-minute check, and its one-line result had to accompany every change that went in.

**Prompt template**

```text
Give your change one switch that turns it on and off in the running game
and restores anything it replaces. Measure GPU time at three places: the
two where it fills the most screen and one typical one. Sample off, on,
on, off, and time off against off as a control. Report mean and worst
added time and added memory. Trim or drop the change if it exceeds <ms>
or <MB>.
```

The switch matters. Comparing two separately loaded pages once put a 0.6 ms change at 2.4 ms. The [cost check template](../prompts/cost-check.md) has the full procedure.

### Release the last race

Finished races kept staying in memory. Callbacks wrapped around shared objects held on to about 300 MB per restart, and two reflection caches held the whole first race, about 500 MB. In final testing the same wrapping pattern turned up again: each restart of Five-Foot Dash kept about 200 MB. Eight places installed that callback, so the fix clears it centrally after every race. Growth over two restarts fell from 434 to 199 MB. In testing, one old race of about 155 MB was still held once, for a reason nobody traced.

**Takeaway.** When many teams hook into one shared object, let its owner clear those hooks.

### Smaller savings

- Cutting trackside geometry searched the whole route for every point. An indexed lookup cut the slowest update from about 300 ms to 14 ms.
- Drawing depth first for buildings, landmarks and track, so hidden surfaces are skipped, saved about 6% of GPU time on average.

### Check time as well as counts

Staying under draw call and triangle limits doesn't guarantee the frame rate. Every race stays inside the overall limits for draw calls and triangles. The cost is spread across many systems, each well past its own share of GPU time. Buildings, for example, take about 9 estimated ms against a budget of 1.6. Four of the five races also use more graphics memory than the 1.6 GB budget, up to about 1.9 GB.

## What held up

- **Check live play.** A feature that paused water reflections while no water was visible cost about 3 fps in live races and was switched off.
- **Alternate old and new on one machine.** About half of one early regression turned out to be a busy host.
- **Distrust a sudden speedup.** A lost graphics context read as 57–59 fps on a build that normally ran at 30–40.
- **Learn the quirks of the test hardware.** On the cloud Macs, frames stalled once they used more than 95 distinct shader states. The cost check keeps timed frames below that.
- **Keep the picture.** Speedups were compared with the old output, and the shader rewrites above matched it exactly.

---

← [Hits and shoves](gameplay-feel.md) · [Back to the overview](../../README.md) · [Gameplay videos](videos.md) →

# Performance

The target was a steady 60 frames per second on a typical laptop, and no track reaches it. The game was measured on cloud Macs at medium quality and 1080p. The laptop figures are estimates scaled from those measurements.

| Track | Measured fps | Estimated on a laptop |
|---|--:|--:|
| Canopy Afterglow | 47 | about 48 |
| Skyline Leap | 30 | about 47 |
| Under the Lights | 30 | about 36 |
| Bumboat Bend | 30 | about 32 |
| Five-Foot Dash | 32 | about 29 |

In the slowest moments every track drops to roughly 20–35 fps. Free roam is lighter, at an estimated 43–59.

## The crash on quitting

In final testing, 190 simulated races and 84 visual checks found nothing serious. Then quitting a race that had run for about 30 seconds ended in a graphics error.

When a race ran slowly, the game waited until it ended to lower the graphics quality. That recompiled about 60 shaders at once and overwhelmed the graphics card. Short test drives never triggered it.

Quality no longer changes while the city is loaded:

- An automatic step down applies on the next visit.
- Picking another quality level in settings reloads the page and ends the current race.

## Loading

A first visit takes 85–94 seconds before a race can be driven, and about a minute of that goes on preparing shaders. Later races in the same session load in about 10 seconds.

Part of the wait was a trade. Preparing detailed buildings behind the loading screen raised the opening 15 seconds of a race from about 7 to 33 fps in an early test, and cut the longest pause from 2.6 to 0.3 seconds. Another part crept in: extra landmark and skyline shaders added about 35 seconds during 30 December, after which new content had to reuse existing shaders.

## Other fixes and costs

- A shared tree shadow lookup made every benchmark route 22–64% slower until it was fixed.
- Five of six proposed changes at one point went over the budget for frame time or memory, several of them reported as free. Builders got a three-minute cost check to run themselves.
- Each restart of the Chinatown race held on to about 200 MB. A late fix cut the growth over two restarts from 434 to 199 MB.
- Four of the five races use more graphics memory than the 1.6 GB budget, up to about 1.9 GB.

The frame rates above were measured before the final fixes.

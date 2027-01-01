# Straits Rush

Straits Rush is an arcade kart racer set in a 3D recreation of central Singapore. It runs in the browser, and teams of AI agents built it in under two days.

## [▶ Play Straits Rush in your browser](https://straits-rush.agrim-singh.workers.dev)

[![Two karts race along the Supertree skyway at dusk, with Marina Bay Sands lit up behind them](docs/media/hero.jpg)](https://straits-rush.agrim-singh.workers.dev)

You drift under the lanterns of Chinatown, race down the Singapore River and glide off the roof of Marina Bay Sands. Karts grind rails, ride walls and drive on water, and the items include kopi boosts and durian traps. Between races you can explore 22 km² of the city by kart or on foot, walk into six buildings and ride the MRT, a river boat or the Singapore Flyer.

All five tracks were playable about three hours after work began on 29 December 2026. Most of the next day went into making the city look real. At the peak, about 500 agents were working at once. Each team owned one part of the game, and changes to its look and feel usually had to win a blind review by an independent critic.

This repository holds the full game, along with what worked, what failed and where the result falls short.

## Play

**[Play now at straits-rush.agrim-singh.workers.dev](https://straits-rush.agrim-singh.workers.dev)** in a desktop browser such as Chrome. The first race takes about 90 seconds to load and later ones in the same session about 10.

![A kart drifts under the lanterns of Chinatown, boosts and overtakes a rival](docs/media/gameplay.gif)

![One view of each track: Marina Bay at night, the Supertrees, the Singapore River, Chinatown lanterns and the leap off Marina Bay Sands](docs/media/track-strip.jpg)

| Track | Where | Format | Highlight |
|---|---|---|---|
| Under the Lights | Marina Bay at night | 1 lap, 4.6 km | Glide down onto the bay |
| Canopy Afterglow | Gardens by the Bay | 3 laps of 1.7 km | Grind the Supertree skyway |
| Bumboat Bend | Boat Quay to Clarke Quay | 2 laps of 2.1 km | Race the river under its bridges |
| Five-Foot Dash | Chinatown and Telok Ayer | 2 laps of 2.3 km | Cut through Lau Pa Sat |
| Skyline Leap | Raffles Place to Marina Bay | 4.5 km sprint | Leap off Marina Bay Sands |

Choose from 10 drivers and 6 karts. An Open Heat puts you against eleven rivals for about two and a half minutes, with 10 kinds of item in play. The other modes are Island Series (cup championship), Clock Run (time trial), Last Train (elimination) and Lepak Cruise (free roam).

Drive with W A S D or the arrow keys, hold Space through a corner to drift and charge a boost, and press E to use an item. In free roam, M opens the map and V gets you out of the kart. Gamepads work too. The [full list of controls](docs/RUNNING.md#controls) is also in the game under Settings.

Races averaged roughly 30 to 50 fps on the test machines. If yours is slower, add `?quality=low` to the address. [Performance](docs/story/performance.md#if-it-runs-slowly) has more.

### Build and host

To run your own copy you need Node.js 22.12 or later and about 3 GB of free disk. The clone includes about 1 GB of assets.

```sh
git clone https://github.com/agrimsingh/straits-rush.git
cd straits-rush
npm install
npm run dev
```

Then open <http://127.0.0.1:5173>. `npm run build` writes a static site to `dist/`, to be served from the root of a domain. The [deploy workflow](.github/workflows/deploy.yml) publishes it to Cloudflare Workers on every push to `main` and needs one secret, `CLOUDFLARE_API_TOKEN`. For your own copy, also put your account ID in `CLOUDFLARE_ACCOUNT_ID` in that file. See [Running Straits Rush](docs/RUNNING.md#hosting) for details.

## Start here

| If you want to | Read |
|---|---|
| See how the project unfolded | [How we got here](docs/story/how-we-got-here.md) |
| Run many agents and review their work | [The loop](docs/story/the-loop.md) |
| Copy a prompt and go | [Prompt templates](docs/prompts/README.md) |
| Learn why realism gains stalled | [Chasing realism](docs/story/realism.md) |
| Know how close the city is to the real one | [Landmarks and accuracy](docs/story/landmarks.md) |
| Check frame rates and loading times | [Performance](docs/story/performance.md) |
| Find your way around the code | [Architecture](docs/ARCHITECTURE.md) |

## The loop in brief

1. Split the game into systems and give each team its own folder.
2. Find photos of the exact place and fix cameras that match them.
3. Capture the old and new versions from those cameras.
4. Let a critic who doesn't know which is which decide. As a rule, keep only clear wins.
5. Confirm broad changes on views the builders never tuned on, and rescore whole laps.

[How the loop worked](docs/story/the-loop.md)

## How it was made

Each page covers one part of the build: the goal, what was tried and how it scored. Each includes prompt templates you can adapt.

**Reading the scores.** Critic agents scored realism out of 10, where 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph. The target was 7.5. From 30 December, an ordinary review asked for a gain of at least 0.25, and the separate check on untuned views for just over 0.1.

<table>
<tr>
<td width="50%"><a href="docs/story/city.md"><img src="docs/media/thumbs/city.jpg" alt="A kart races down the Singapore River toward Elgin Bridge"></a><br><a href="docs/story/city.md"><b>Building the city</b></a><br>4,600 buildings and 26,000 trees from open data, and where racing bends the map.</td>
<td width="50%"><a href="docs/story/landmarks.md"><img src="docs/media/thumbs/landmarks.jpg" alt="The Helix Bridge in front of Marina Bay Sands"></a><br><a href="docs/story/landmarks.md"><b>Landmarks and accuracy</b></a><br>34 landmarks, and a test of the city against photos the builders never saw.</td>
</tr>
<tr>
<td><a href="docs/story/night.md"><img src="docs/media/thumbs/night.jpg" alt="Karts cross Marina Bay on the water at night"></a><br><a href="docs/story/night.md"><b>Marina Bay at night</b></a><br>Over 120 trials and two hours for the biggest gain in any independent check.</td>
<td><a href="docs/story/realism.md"><img src="docs/media/thumbs/realism.jpg" alt="A kart on a city street beside downtown towers and a shophouse"></a><br><a href="docs/story/realism.md"><b>Chasing realism</b></a><br>A day with up to 500 agents took realism from 4.04 to 4.50.</td>
</tr>
<tr>
<td><a href="docs/story/presentation.md"><img src="docs/media/thumbs/presentation.jpg" alt="The race HUD over a boost beside the Cloud Forest, with a green position number"></a><br><a href="docs/story/presentation.md"><b>Menus and race feel</b></a><br>A street-racing style for the menus, camera and HUD that keeps the road clear.</td>
<td><a href="docs/story/gameplay-feel.md"><img src="docs/media/thumbs/feel.jpg" alt="A hornbill driver glances at a rival alongside"></a><br><a href="docs/story/gameplay-feel.md"><b>Hits and shoves</b></a><br>Hits that show direction and force. The first round won 34 to 0.</td>
</tr>
<tr>
<td><a href="docs/story/performance.md"><img src="docs/media/thumbs/performance.jpg" alt="A night straight toward the Singapore Flyer"></a><br><a href="docs/story/performance.md"><b>Performance</b></a><br>A crash that 190 test races missed, and a 60 fps target still out of reach.</td>
<td><a href="docs/story/videos.md"><img src="docs/media/thumbs/videos.jpg" alt="Karts glide over Marina Bay after leaping off Marina Bay Sands"></a><br><a href="docs/story/videos.md"><b>Gameplay videos</b></a><br>Critics backed a story-driven promo. It was remade as pure racing.</td>
</tr>
</table>

## Five things worth knowing first

- **Judge from the player's camera.** Sixteen rebuilt sites gained 0.44 points in close-ups and 0.08 in full race frames. [Why close-ups flatter](docs/story/realism.md#close-ups-flatter)
- **Recheck early winners.** Rebuilt night stretches scored +1.03 in review and +0.22 when the same frames were judged again. [How reviews got stricter](docs/story/the-loop.md#stricter-reviews)
- **Make builders measure cost.** Five of six proposed changes went over the budget for frame time or memory, and several had been reported as free. [The cost check](docs/story/performance.md#make-builders-measure-cost)
- **Test the way players leave.** 190 simulated races ran clean, yet quitting a race in the browser recompiled about 60 shaders at once and crashed the graphics. [The fix](docs/story/performance.md#the-crash-on-quitting)
- **Settle direction with a rough cut.** Three blind critics picked the same story for the promo, and the owner rejected the finished video. On the redo, a 26-second preview got the new direction approved within 20 minutes. [What happened](docs/story/videos.md#the-turn)

## A few examples

**Relight a waterfront at night.** Darker towers, rippled reflections and a lit museum gained 0.50 and won in all ten unseen views. [More](docs/story/night.md#three-candidates)

![Marina Bay Sands and Jubilee Bridge at night, before and after relighting](docs/media/bay-night.jpg)

**Spend effort where a landmark fills the frame.** A new floor, deeper stalls and diners inside Lau Pa Sat gained 0.75 in an early review. [More](docs/story/landmarks.md#spend-effort-where-a-landmark-fills-the-frame)

![The inside of Lau Pa Sat before and after, with a timber floor, deeper stalls and diners](docs/media/city/lau-pa-sat.jpg)

**Keep the struck kart visible.** On medium and low quality each hit gets its own brief effect. Critics chose the first version 10 to 0. [More](docs/story/gameplay-feel.md#clearer-hit-effects)

![Spin, crash and slam effects before and after, with the struck kart left visible](docs/media/hit-effects.gif)

**Check a change in the full frame.** Refitted towers that look clearly better up close barely register from the race camera. In this view one critic preferred them and the other called a tie. [More](docs/story/realism.md#close-ups-flatter)

![Refitted towers enlarged from a race frame, and the same full frame with that area outlined](docs/media/realism/closeup-vs-full-frame.jpg)

**Build menus from the game's own shots.** Full-screen race stills and heavy italic type lifted the score for fit with the world from 5 to 9. [More](docs/story/presentation.md#menus)

![The home menu before, with dark cards, and after, with a full-screen race shot and heavy italic type](docs/media/gameplay/menu-home.jpg)

## Work on the code

The game is written in TypeScript with Three.js. The engine finds tracks, landmarks and systems by file name, so a new one needs no entry in a shared list.

```text
src/sim/       Handling, AI drivers, items and race rules
src/tracks/    One folder per track
src/world/     City data, buildings, landmarks, roads, trees and traffic
src/render/    Sky, lighting, water and effects
src/ui/        Menus, HUD and map
```

```sh
npm run check                        # type check and tests
npm run sim -- river-run 10 60       # ten 60-second races without graphics
```

Add `?track=river-run&autoplay=1` to the address to watch the AI drive. Handling values live in `src/sim/kart/tuning.json`. [Architecture](docs/ARCHITECTURE.md) covers the rest, including [how tracks are defined](docs/ARCHITECTURE.md#tracks) and [URL parameters](docs/ARCHITECTURE.md#url-parameters).

## About this repository

- Prompts on these pages are **templates**, rewritten in general form from the tasks the agents ran. Replace the `<placeholders>`.
- Scores and votes come from critic agents during development. The scale was tightened along the way, so early and late scores are only roughly comparable. The final realism score adds up the small changes critics saw from one round to the next.
- Nearly all testing was automated. The game was tried by hand, but there was no structured playtest with human players.
- Pictures come from development and final builds, and some are cropped. Clips were captured frame by frame, so they don't show real-time speed. The Chinatown clip comes from the promo, where races were lightly staged. Hit effects were filmed with scripted driving and a custom camera angle.
- Sources and licences for data and assets are in [ATTRIBUTION.md](ATTRIBUTION.md).

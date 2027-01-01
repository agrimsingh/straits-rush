# Straits Rush

Straits Rush is an arcade kart racer set in a 3D recreation of central Singapore. It runs in the browser and is built with Three.js. Teams of AI agents made it between 29 and 31 December 2026.

**[Play Straits Rush in your browser](https://straits-rush.agrim-singh.workers.dev)**

![Two karts race along the Supertree skyway at dusk, with Marina Bay Sands lit up behind them](docs/media/hero.jpg)

You race through Marina Bay, the business district, Chinatown, Gardens by the Bay and along the Singapore River. Karts drift, boost, glide, ride walls and drive on water. Outside races you can explore 22 km² of the city by kart or on foot, walk into a few buildings and ride the MRT.

Each team of agents owned one part of the code, such as handling, landmarks or lighting. Independent critic agents compared old and new versions without knowing which was which, and changes had to win to go in. At the peak on 30 December, about 500 agents were working in roughly 100 teams. The pages below cover how that worked, what failed and where the game falls short.

## Play

Open <https://straits-rush.agrim-singh.workers.dev> in a desktop browser with WebGL 2, such as Chrome.

To run it locally, you need Node.js 22.12 or later and about 3 GB of free disk space. Clone the repository and run:

```sh
npm install
npm run dev
```

Then open <http://127.0.0.1:5173>. The game assets, roughly 1 GB, come with the clone. On a first visit, loading took about a minute and a half on our test machines.

| Track | Where | Format |
|---|---|---|
| Under the Lights | Marina Bay at night | 1 lap |
| Canopy Afterglow | Gardens by the Bay | 3 laps |
| Bumboat Bend | Boat Quay to Clarke Quay | 2 laps |
| Five-Foot Dash | Chinatown and Telok Ayer | 2 laps |
| Skyline Leap | Raffles Place to Marina Bay | Point to point |

There are five modes: single race, grand prix, time trial, knockout and free roam. Drive with W A S D or the arrow keys, hold Space to drift and press E to use an item.

<details>
<summary>All controls</summary>

Gamepad names follow the Xbox layout. PlayStation and other standard controllers work too. The same list is in the game under Settings, Controls.

**Driving**

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate | W or ↑ | A |
| Brake and reverse | S or ↓ | B |
| Steer | A / D or ← / → | Left stick or D-pad |
| Hop, drift and trick | Space or Shift | RB or RT |
| Use item | E or X | LB or LT |
| Glide pitch and item aim | W / S or ↑ / ↓ | Left stick or D-pad |
| Look back | C | X |
| Gentle steering | Hold Q | |
| Recover to the road | Hold R or Backspace | Hold Y |
| Steering assist on or off | T | R3 |
| Cruise throttle on or off | F | View (in races) |
| Pause | Esc or P | Menu |
| Mute | 0 | |

Hold drift through a corner to charge a boost. Press accelerate at the right moment in the countdown for a jump start. Add `?padpreset=triggers` to the address to drive with the triggers.

**Free roam**

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| City map | M | View |
| Get out of the kart | V | Hold L3 |
| Interact from the kart | E or N | Tap L3 |
| Walk | W A S D or arrows | Left stick |
| Look around | Mouse (click to capture, or drag) or I J K L | Right stick |
| Run | Hold Shift | Hold RT or RB, or press B |
| Jump | Space | X |
| Interact | E or Enter | A |
| Return to the kart or leave a ride | V | L3 |
| First or third person | T | LB |
| Recentre view | C | R3 |
| Get unstuck | Hold R | Hold Y |
| Zoom | Mouse wheel | Hold D-pad ↑ |

**Aerial camera**

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Switch aerial camera on or off | O | D-pad ↓ |
| Fly | W A S D or arrows | Left stick |
| Rise | Space or E | RT |
| Descend | Q or C | LT |
| Fly faster | Hold Shift | Hold RB |
| Land on foot | Enter | A |

**Menus**

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Move | Arrows or W A S D | Left stick or D-pad |
| Select | Enter or Space | A |
| Back | Esc or Backspace | B |
| Switch tab | Q / E | LB / RB |

Menus also work with the mouse. Graphics quality is under Settings.

**Debug**

Press `` ` `` (backtick) for the performance overlay, or add `?debug=stats,collision` to the address.

</details>

### Build and host

`npm run build` writes a complete static site to `dist/`. Serve it from the root of a domain. It suits Cloudflare Workers static assets. The [deploy workflow](.github/workflows/deploy.yml) publishes it there on every push to `main`, or when started by hand, and needs a `CLOUDFLARE_API_TOKEN` secret in GitHub Actions.

[Running Straits Rush](docs/RUNNING.md) has the details on running, assets and deployment.

## Start here

| If you want to | Read |
|---|---|
| Run or host the game | [Running Straits Rush](docs/RUNNING.md) |
| See how the project unfolded | [How we got here](docs/story/how-we-got-here.md) |
| Learn how the agents worked and reviewed | [The loop](docs/story/the-loop.md) |
| Know how close the city is to the real one | [Landmarks and accuracy](docs/story/landmarks.md) |
| Check frame rates and loading | [Performance](docs/story/performance.md) |
| Find your way around the code | [Architecture](docs/ARCHITECTURE.md) |

## The loop in brief

1. Split the game into systems and give each team its own folder.
2. Find real photos of the exact place before building it.
3. Capture the old and new versions from the same cameras.
4. Let a critic who doesn't know which is which decide. Keep only clear wins.
5. Check broad changes again on views the builders never saw, and rescore whole laps.

[More on the loop](docs/story/the-loop.md)

## How it was made

<table>
<tr>
<td width="50%"><a href="docs/story/city.md"><img src="docs/media/thumbs/city.jpg" alt="A kart races down the Singapore River toward Elgin Bridge"></a><br><a href="docs/story/city.md"><b>Building the city</b></a><br>Open map and survey data turned into streets, 4,600 buildings and 26,000 trees.</td>
<td width="50%"><a href="docs/story/landmarks.md"><img src="docs/media/thumbs/landmarks.jpg" alt="The Helix Bridge in front of Marina Bay Sands"></a><br><a href="docs/story/landmarks.md"><b>Landmarks and accuracy</b></a><br>34 landmarks beside real photos, and a test on views the builders never saw.</td>
</tr>
<tr>
<td><a href="docs/story/night.md"><img src="docs/media/thumbs/night.jpg" alt="Karts cross Marina Bay on the water at night"></a><br><a href="docs/story/night.md"><b>Marina Bay at night</b></a><br>Two hours and more than 120 trials for the largest single gain.</td>
<td><a href="docs/story/realism.md"><img src="docs/media/thumbs/realism.jpg" alt="A kart glides toward the downtown skyline"></a><br><a href="docs/story/realism.md"><b>Chasing realism</b></a><br>How a day with up to 500 agents moved the score from 4.04 to 4.50.</td>
</tr>
<tr>
<td><a href="docs/story/presentation.md"><img src="docs/media/thumbs/presentation.jpg" alt="The race HUD over a jump on the river"></a><br><a href="docs/story/presentation.md"><b>Menus and race feel</b></a><br>A street-racing look for the menus, camera, effects and HUD.</td>
<td><a href="docs/story/gameplay-feel.md"><img src="docs/media/thumbs/feel.jpg" alt="A hornbill driver glances at a rival alongside"></a><br><a href="docs/story/gameplay-feel.md"><b>Hits and shoves</b></a><br>Collisions that show where a hit came from and how hard it was.</td>
</tr>
<tr>
<td><a href="docs/story/performance.md"><img src="docs/media/thumbs/performance.jpg" alt="A night straight toward the Singapore Flyer"></a><br><a href="docs/story/performance.md"><b>Performance</b></a><br>A crash on quitting, slow first loads and a missed 60 fps target.</td>
<td><a href="docs/story/videos.md"><img src="docs/media/thumbs/videos.jpg" alt="Karts leap off the roof of Marina Bay Sands"></a><br><a href="docs/story/videos.md"><b>Gameplay videos</b></a><br>Critics liked the story-driven cut. It was replaced with pure racing.</td>
</tr>
</table>

## A few examples

**Relight Marina Bay at night.** Darker towers, warm windows and longer coloured reflections gained 0.50 points on ten unseen views. [More](docs/story/night.md)

![Marina Bay at night before and after the relighting](docs/media/bay-night.jpg)

**Give each hit its own effect.** Smoke used to cover the struck kart. Now a spin, a crash and a slam each look different and clear quickly. [More](docs/story/gameplay-feel.md#clearer-hit-effects)

![Hit effects before and after](docs/media/hit-effects.gif)

**Scale shoves with impact.** A hard collision now moves a kart 1.44 m and a light one 0.30 m. Both used to move it about 0.7 m. [More](docs/story/gameplay-feel.md#shoves-that-scale-with-speed)

![Light and hard collisions before and after](docs/media/shoves.gif)

**Redesign the menus.** Full-screen race shots and heavy italic type replaced dark cards. A critic scored their fit with the world 9 out of 10, up from 5. [More](docs/story/presentation.md#menus)

![The home menu before and after the redesign](docs/media/menu-home.jpg)

**Fix one clear mismatch at a time.** A glazed wall ride opens the view on Straits View, and Elgin Bridge gets its real white arch. [More](docs/story/realism.md#one-mismatch-at-a-time)

![A wall ride and Elgin Bridge before and after](docs/media/mismatch-fixes.jpg)

## Five things worth knowing first

- **Judge the whole frame.** Sixteen rebuilt sites gained 0.44 points in close-ups and 0.08 in full race frames. [Why reviews moved to full frames](docs/story/realism.md#close-ups-flatter)
- **Small gains don't add up.** Combining three lighting and shading passes for buildings gave +0.12, no better than a single pass.
- **Recheck the winners.** A set of rebuilt night stretches scored +1.03 in review and +0.22 when the same frames were checked again. [How reviews got stricter](docs/story/the-loop.md#stricter-reviews)
- **Passing tests misses real crashes.** 190 simulated races ran clean, yet quitting a race crashed the graphics by recompiling about 60 shaders at once. [The fix](docs/story/performance.md#the-crash-on-quitting)
- **Critics can't choose the goal.** Three blind critics picked the same story for the promo, and it was dropped in favour of pure gameplay. [What happened](docs/story/videos.md)

## About this repository

- This repository holds the game's source code and assets. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the layout, and `npm run check` runs the type check and tests.
- Scores and votes come from critic agents during development. Realism is out of 10, where 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph.
- Nearly all testing was automated. No structured playtest with human players was run.
- Pictures are from development and final builds. Some are cropped. Footage was captured frame by frame, so it doesn't show real-time speed.
- Sources and licences for data and assets are in [ATTRIBUTION.md](ATTRIBUTION.md).

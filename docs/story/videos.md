# Gameplay videos

[Back to the overview](../../README.md)

After the game was delivered, two teams of agents each made a video of it: a playthrough and a promo. Their first versions told stories and scored well with critic agents. The owner turned both down. The teams remade them in under two hours as pure racing, using a rough preview to settle the direction early. All the critics, editors and test viewers below were AI agents.

Each prompt is a **template**, rewritten in general form from the work our agents did.

## The story versions

**Goal.** Replace an earlier trailer that jumped between racers, places and times of day. Both teams were asked for one story with a beginning, a build and a payoff, and the playthrough brief also asked for menus and free roam.

Each team developed seven concepts and had three critics rank them blind.

- **The playthrough**, 3 minutes 29 seconds, followed a sore loser who quits one race and later stays in another. Its races were picked from about 13,000 simulations.
- **The promo**, 78 seconds, was a rivalry in which one driver copies the other's moves until a fake on the final lap. All three critics ranked it first.

To test whether the story came across, the team showed cuts to fresh agents that knew nothing about it. Without text, those agents missed the copying, so the promo added eleven short callouts. After that, three more fresh agents understood the story on their first viewing, and critics scored the promo about 80 out of 100. The earlier trailer had scored 41.

![Callouts tested for the story-driven promo](../media/story-callouts.jpg)

## The turn

The owner rejected both videos, objected to the added captions and the trips out to the menu, and asked for pure gameplay in the style of a sports game trailer. The critics had judged the videos against the brief they were given. They couldn't tell that the brief was wrong.

**Goal.** Confirm the new direction before paying for full production.

**Prompt template**

```text
Make a rough 20–30 second cut of <video> from footage you already have,
as early as you can. Follow the new direction: <direction>. Leave out
<what was rejected>. Say which flaws come only from reusing old footage.
Keep capturing while it is reviewed.
```

**Result.** A 26-second preview cut from existing footage was ready about 15 minutes into the redo. Within 20 minutes the owner had approved the direction and pointed out that the Supertrees were missing. The final cut gives them nearly 13 seconds.

![Karts grind a rail past the Supertrees in the promo](../media/supertrees.jpg)

## The gameplay versions

The new brief dropped stories, captions and menus. The only text allowed was the game's own HUD and a brief logo at the end of the promo. Cohesion had to come from the racing itself.

| | Promo | Playthrough |
|---|---|---|
| Length | 58 s | 2 min 36 s |
| Shape | 25 shots, 2.2 s on average | 7 long takes |
| Camera | 71% chase, the rest replays | Chase only |
| Driving | Game AI, lightly staged | AI pilot, nothing staged |
| Finish | Win by 0.10 s | Win by 0.11 s |
| Music | New 150 bpm breakbeat | The game's night race score |

### Make five tracks play as one race

**Goal.** Make a montage that builds like a single race.

**Prompt template**

```text
Plan a <length> gameplay trailer that plays as one race, from the back of
the pack to a close win. Give each track one block, in an order where the
time of day moves one way. Build each block from a single race and keep
the player's position climbing across blocks. Cut on the beat, change
tracks on a downbeat and match the direction of motion across cuts.
```

| Time | Track | Light | Position shown |
|---|---|---|---|
| 0–10 s | Bumboat Bend | Morning | 10th to 8th |
| 10–19 s | Skyline Leap | Afternoon | 8th to 7th |
| 19–27 s | Five-Foot Dash | Dusk | 8th to 6th |
| 27–40 s | Canopy Afterglow | Late dusk | 6th to 5th |
| 40–56 s | Under the Lights | Night | 4th to 1st |

**How it works.** Four music tracks, three edit plans and two editors competed. Planners and editors worked on one shared timing grid at 150 beats per minute, which fixed the drop, the finish and the logo before the footage was in. The drop lands on the move to Marina Bay at night.

![A kart drifts under the lanterns of Chinatown, boosts and overtakes a rival](../media/gameplay.gif)

*A chase shot from the Chinatown block of the promo.*

### Film each moment twice

**Goal.** Cut from the player's view into a replay of the same overtake or jump.

![Three moments from the promo, each seen from the chase camera and then from a replay camera](../media/perf/chase-to-replay.jpg)

**Prompt template**

```text
Record one race on <track> with the deterministic simulation. Film four
to six chase takes with the HUD on. For the three best moments, film two
replay angles over the same stretch of race time, HUD off, low and close,
with a landmark in frame. Capture slow motion at double the frame rate.
For each take, note race time, the peak of the action, screen direction
and position at the start and end.
```

**How it works.** Because the simulation is deterministic, a race could be replayed exactly and filmed again from another angle, even on another machine. The promo uses seven replays and two slow-motion shots. Critics capped the cohesion score of any cut where a replay showed a different kart or moment.

In the promo, the game's AI drove every kart and every race was lightly staged. To keep the climb steady, a script slowed rivals, mostly by 8–12% and by up to 16%, kept them from hitting the player, and arranged some routes, a few drifts and one item.

### Search for good driving

**Goal.** Fill the playthrough with long, unstaged takes in which something keeps happening.

**Prompt template**

```text
Simulate thousands of races on <track> with an AI pilot that uses only
player controls and drives to win. Score windows of 18–40 seconds. Reward
overtakes that stick, especially after a drift, trick, slipstream or item
hit, and rivals in view ahead. Penalise hits taken, places lost, wall
hits and more than 4 seconds of empty road. Return the best six windows
with their seeds.
```

**Result.** The playthrough's footage was picked from about 4,000 newly searched races. Four editors built competing cuts of nearly three minutes. The chosen one was then trimmed to 2 minutes 36 seconds, where the clean, busy footage ran out, and both critics approved the shorter version. Every cut lands on a downbeat.

### Give critics hard limits

Critics rejected a promo cut outright for added text, menus, plot, a fade in from black or a shuffle of unrelated clips. The rest was scored out of 100, with excitement, real gameplay and cohesion worth about half.

**Result.** The two full cuts scored 82 and 81. The final version borrowed the finish angle from the runner-up, hid a sudden lighting change on a cut and scored 84. That rubric differs from the one used for the story promo, so the two scores can't be compared.

## Limits

- Keeping the position climbing cost the promo some action in the middle. The first clear item hit comes at 44 seconds.
- In the playthrough, the player takes the lead twice before the finale, and the chase before the winning pass is fairly flat.
- The agents judged both mixes from measurements alone, since they couldn't listen.
- Frames were captured one at a time, so the videos don't show [real-time frame rate](performance.md).

The full videos are not part of this repository.

## What held up

- **Show a rough cut first.** Competing concepts and blind critics refine a direction. Confirming it takes the person who asked for the video.
- **Write down what is banned.** Turning each complaint into an automatic rejection kept the old habits out.
- **Hand over one clip that worked.** Critics studied a favourite shot of two karts on the Supertree skyway and looked for its qualities elsewhere: a whole landmark, racing in the same frame and a moving camera.
- **Fix the music grid before filming.** Planning, capture and editing can then overlap.
- **Keep the capture tools.** The redo reused the rigs and race searches built for the story versions.

---

← [Performance](performance.md) · [Back to the overview](../../README.md) · [Prompt templates](../prompts/README.md) →

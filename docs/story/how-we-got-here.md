# How we got here

[Back to the overview](../../README.md)

All five tracks of Straits Rush were playable about three hours after work began on 29 December 2026. The agents then spent most of the next day making the city look real, which raised the realism score from 4.04 to 4.50. This page follows the points where the way of working changed.

![Placeholder karts on the first Marina Bay track beside the finished night race](../media/history/first-hour-and-final.jpg)

*The Marina Bay night race 50 minutes in, and again in the final build. The layout was redesigned in between.*

Critic agents scored realism out of 10, where 4 is a decent indie scene, 5 a mid-range commercial game and 10 a photograph. The target was 7.5.

<a id="29-december-the-game-takes-shape"></a>

## 1. Five tracks in three hours

The brief set four goals in order: handling, tracks, a faithful city, then size. Where accuracy and fun conflicted, the skyline, landmarks and street layout stayed true and the driving surface bent toward fun. The look was to be photoreal.

One coordinating agent fixed the stack, the coordinates and who owned which folder, and gave each part of the game to its own lead. [The loop](the-loop.md#one-team-one-folder) describes that setup.

| Time since the start | What existed |
|---|---|
| 20 minutes | A shared scaffold that every team could build on |
| 50 minutes | The first drivable track around Marina Bay |
| About 1 hour | A playable build with handling, AI drivers, items and audio |
| About 1.5 hours | Menus, kart models, roads and buildings, ready to publish |
| 2 hours 20 minutes | Handling finished, with 9 out of 10 for feel |
| 3 hours | All five tracks playable |

![Early karts on a grey test track](../media/greybox.jpg)

*Handling was tuned on a plain test track while other teams gathered map data and photos.*

Tools for judging came in the first 80 minutes: capture, photo matching, blind comparison, batch races and replays. They changed the first track. A critic gave it 5 out of 10 for fun because 43% of the lap was full-width boost and skilled driving saved under 3%. The redesign added a hairpin, a glide and a long water section, and fun rose to 7.5.

## 2. Flat buildings

The first scored views of Marina Bay got 3.0 for realism. The owner saw flat extruded towers, windows that existed only in textures and empty ground. About two hours in, real geometric depth became the top visual priority.

The original plan was to finish Marina Bay before expanding, and expansion was waiting on a realism score of 6. Half an hour later the owner dropped that gate. About 100 agents built out the whole centre and refined it at the same time.

![Esplanade Drive and Bayfront Avenue about 1.5 hours in and three hours later](../media/history/early-fidelity.jpg)

*Esplanade Drive and Bayfront Avenue on the first day. The first trees went in just after the left-hand frames were taken.*

The score reached 4.05 within three hours of the start. Throughout the build the owner reviewed frequent screenshots, and several changes of direction began with one of them.

| What was on screen | Direction given |
|---|---|
| Flat towers and texture-only windows | Real depth in facades and detail at street level |
| Glossy, clean surfaces, including in train stations | A photographed, lived-in look |
| Menus that looked like a template | A street-racing style with some kart-racer snap |
| Jagged tree shadows and no shadow from the kart | Fix shadows on every track |
| A night view of Marina Bay beside its reference photo | One focused pass before delivery |
| Skyline towers that had gone too dark | Tone down the earlier, brighter look and keep facades readable |
| Story-driven videos with captions and trips to the menu | Pure gameplay |

Critics had given the first menus 8 or 9 out of 10. The owner still found them generic, rejected the toy-like concepts that followed, and asked for the [street-racing style](presentation.md#menus) that shipped that evening.

## 3. The first plateau

About four and a half hours in, Marina Bay stood at 4.20. Teams kept winning reviews, and the overall score barely moved.

An independent reviewer found that approved changes lifted single objects from about 3.9 to 4.7, and each object covered a small part of the frame. Of the code changed in that period, 48% went to buildings and landmarks, 2.3% to trackside and 0.4% to vehicles. The road and the kart fill the lower half of every race view.

Three things changed that evening:

- Nine agents each took over about 300 m of route and could edit every layer there.
- About 7 km of race corridor got real lanes, kerbs and paint inside the same collision width. Critics preferred it in 15 of 21 views.
- Scoring moved to 33 fixed views spread over all five laps.

Chasing accuracy had a side effect. One pass stripped the lanterns from Smith Street to match recent photos, and another stretch had to have its crowds put back. A new rule told critics to reject changes that removed crowds, atmosphere or clear race cues. The lanterns returned.

<a id="30-december-a-long-push-on-realism"></a>

## 4. A night of bigger bets

The street rebuilds improved layout. Later that evening the Marina Bay score had moved only from 4.20 to 4.40 in over an hour, and the owner asked for larger steps. Trials that changed how a whole frame was made began reporting gains of a full point or more.

Those gains didn't show up in the lap score. That score covers all five tracks from the race camera, so it is separate from the Marina Bay figure. Over three hours that evening it went only from 3.82 to 3.89. When a fresh critic judged the same frames again, three rebuilt night stretches fell from +1.03 to +0.22. [Stricter reviews](the-loop.md#stricter-reviews) followed within minutes.

Around then the owner flagged the shadows. An hour of tuning the same setup did little, so each team involved ran at least two different approaches. Karts got real cast shadows, and objects now darken when they stand in shade. A new dappled tree shadow went in on one street. Most other roads kept the old, somewhat blobby shape.

![A soft blob under the kart replaced by a cast shadow in the shape of the kart and driver](../media/history/shadows.jpg)

*Kart and road shadows on Bumboat Bend before and after the fix.*

Later that night new buildings and shader tuning paused for one bet: generate photographic images from the game's own geometry and bake them onto it. Fully regenerated still frames had scored about 8.3. The bar for spreading the method was +0.75 from both critics on unseen views. An hour in, a decision was set for 45 minutes later. None of 64 attempts cleared the bar. The best repeatable gain was about +0.5, and one 300 m stretch was kept.

After the trial the owner chose to finish with central Singapore and skip the outer districts, and the game was frozen.

## 5. Reopened for one night pass

In the final comparisons, the night view of Marina Bay Sands looked far from its reference photo. The owner approved one focused pass. The freeze was lifted soon after for about 100 agents.

Each tried a different approach, and only one combined result would ship. The first combined candidate gained 0.21 on unseen views. The third gained 0.50 and was in the game two hours after the pass began. [Marina Bay at night](night.md) has the details.

## 6. Five hundred agents

After that result the owner held delivery and asked for more iteration. Every realism task got its own team of three or more competing builders, usually up to five. Accurate buildings, especially in the background, came first. At the peak about 500 agents were running in roughly 100 teams.

![Line chart of realism rising from 4.04 to 4.50 over about 13 hours](../media/history/realism-chart.jpg)

*The total adds up the small changes critics saw from one round to the next.*

The lesson of the first plateau came back. Sixteen rebuilt sites gained 0.44 in close-ups and 0.08 in full race frames. Small fixes to single buildings stopped before noon, and teams moved to changes across whole views and whole streets. Gains shrank after midday. As approaches stopped paying off, the count fell to about 270 three hours after the peak and about 40 a few hours later. [Chasing realism](realism.md) covers what was tried.

## 7. Thirty agents, one mismatch at a time

The owner then kept a team of about 30 going. It surveyed every track against photos and fixed clear mismatches that filled a good part of the frame, such as a wall ride hiding the street behind it. It landed [34 fixes](realism.md#one-mismatch-at-a-time). A second survey of each track found only short or weakly supported fixes. After about four hours the owner chose to deliver, and the game was frozen again.

![Upper Hokien Street and Neil Road late on 29 December and in the final build](../media/history/lap-progress.jpg)

*Two of the fixed lap views, Upper Hokien Street and Neil Road. They gained about a point each, more than the 0.6 average.*

Final testing then found [a crash on quitting](performance.md#the-crash-on-quitting), which was fixed that evening. It also found a memory leak of about 200 MB per restart of the Chinatown race. A fix removed most of it, but one finished race of about 155 MB was still held once in testing.

<a id="31-december-videos-and-game-feel"></a>

## 8. Videos and game feel

Two story-driven videos were finished after delivery and passed their critics. The owner rejected both and asked for pure gameplay, and the [remade videos](videos.md) were done within two hours.

Next, six agents spent about two hours on [hits, shoves and driver reactions](gameplay-feel.md). In the first blind round, critics preferred the new version in all 34 comparisons.

## Where it ended up

The layout of the centre is right, and all eight main landmarks tested were recognised in a [test on unseen photos](landmarks.md#test-on-unseen-photos). Away from the race routes, only one street in eight was clearly recognisable. Realism ended three points below the 7.5 target, and no track holds [60 frames per second](performance.md).

![A kart drifts under the lanterns in Chinatown](../media/chinatown.jpg)

## What held up

- **Build the judging tools in the first hour.** Batch races and blind reviews shaped the tracks and handling from the start.
- **Score the whole game from the player's camera.** Winning reviews on single objects twice hid a flat overall score.
- **Give a big bet a bar and a deadline.** The photographic surfaces trial got a bar at the start, a deadline an hour in and a clear answer after about 90 minutes.
- **Point many agents at one visible gap.** A hundred agents relit the night bay in two hours. When each team polished its own building, gains that looked clear in close-ups nearly vanished in full frames.
- **Write down what must survive.** Left to chase realism alone, agents removed crowds and atmosphere.
- **Look at the work yourself.** Critics had approved the first menus and the story videos.

---

[Back to the overview](../../README.md) · [The loop](the-loop.md) →

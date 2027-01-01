# The loop

## One team, one folder

Before building started, a short contract fixed the stack, the coordinate system and who owned which folder. Handling lived in `src/sim/kart/`, each track in `src/tracks/<id>/` and each landmark in `src/world/landmarks/<id>/`.

The engine finds tracks, landmarks and systems by file name, so adding one needs no edit to a shared list. An agent that needed a change in someone else's folder wrote a request to that team. Shared interfaces could still be extended in small, backward-compatible ways.

The simulation runs at a fixed 120 steps a second and is deterministic. It runs without graphics, so hundreds of races could be tested quickly and the same moment could be filmed again from another camera.

## Build from photos

Almost any place in Singapore has been photographed. Builders looked for photos of the exact building or street first and took shapes, colours and layout from them. A shared library indexed the photos by position and viewing direction, with a separate set held back for final testing.

Each round used fixed cameras matched to those photos: render beside the photo, list the biggest differences, fix them, compare again.

## Blind review

1. The builder captured the current game and the candidate from the same cameras.
2. The team lead shuffled the labels and kept the key.
3. A critic agent that hadn't built the piece picked a winner, gave scores and listed fixes.
4. Only improvements were merged, after type checks, tests and a smoke render.

About 860 blind reviews had run by early on 30 December.

## Stricter reviews

Early gains were inflated. An independent recheck of the same frames put a set of rebuilt night stretches at +0.22, where their reviews had given +1.03. After that:

- Sides were shuffled separately for every pair, and one or two identical pairs were mixed in as controls.
- Critics scored the whole frame and were never told the pass mark.
- A change needed at least +0.25 and wins in three quarters of its views. Later, two critics had to confirm it.
- Broad changes to light, water, sky or a whole area also had to pass a separate check on views the builders hadn't tuned on.

## Competing approaches

From the morning of 30 December, each task had three to five agents trying different approaches at once. The first verdict was due in about 25 minutes, and an approach stopped after two rounds without a clear gain. Confirmed gains were merged promptly, and 33 fixed views across all five laps were rescored about every 90 minutes.

## Limits

Critics judged from frames and measurements. The scale was tightened during the build, so early and late scores are only roughly comparable. On short stretches there was often no unseen photo of the right spot, so many checks used public photos the builders could also see.

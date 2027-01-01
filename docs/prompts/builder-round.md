# Builder round

[Back to all templates](README.md)

Give this to each of three to five agents working on the same task, with a different approach for each. See [Competing approaches](../story/the-loop.md#competing-approaches).

```text
You are improving <task> in <game>. Other agents are trying different
approaches to the same task. Yours is: <approach>.

Work on branch <branch> in <folder>. Read <shared rules> first.

Before you build
- Check <claims folder> and record what you are changing and where.
- Look at the current frames and at several ordinary reference photos.
- Split your views now: about four to tune on and six to eight to confirm
  on. Keep them at least <30 m> apart.

Build
- Change what fills the frame from the player's camera. The difference
  must be obvious at a glance.
- Give the change an off switch and a switch for each variant.
- Keep <things that must survive, such as clear track edges, crowds and
  visible landmarks>. Leave <settled areas> alone.
- Reuse existing shaders and materials.

Loop
1. Get a first verdict within about <25> minutes, before optimising.
   Capture four views of the current game and of two or three clearly
   different variants, and send them to one blind critic.
2. Record each round in a new file: variants, gains, wins and losses,
   commit, and what worked.
3. Below <+0.25>, change the approach substantially. After two rounds
   without a clear gain, record that and stop.
4. On a pass, confirm with two critics on six to eight views, at least
   half of them unused for tuning. Capture the baseline yourself from the
   current build. Add a short clip in motion and two views outside the
   area if anything global changed.
5. Check the edges of the changed area for seams. Measure cost with
   <cost check>. Run the tests.

Report the commit, the base commit, both critics' scores, the cost, where
the change applies and any edits in other teams' files. Do not merge.
```

---

[Back to all templates](README.md) · [Back to the overview](../../README.md)

# Check on unseen views

[Back to all templates](README.md)

For an agent outside the building team. Use it for changes to light, water, sky or a whole area, and for batches of about five fixes. See [Pass rules](../story/the-loop.md#pass-rules).

```text
Run an independent check of a change to <game>.

Candidate: <pinned commit>. Base: <commit>.
Where and when it applies: <area, route range, hours>.
Positions the builders tuned on: <list>.
Their own scores: <scores>.

1. Choose <8 to 10> views inside that scope, spread evenly, from the
   player's camera at the default hour. Leave out the tuned positions and
   the views used for regular scoring. For a batch, take about three views
   per fix. Draw from <private pool of reference photos>.
2. Capture both builds on the same machine with the same settings.
3. Shuffle sides per pair, hide view names and add an identical pair.
4. Have two fresh critics score every pair with <frame critic prompt>.
   Do not tell them what changed.
5. Decode the scores. Frames with no visible change count as ties with
   zero gain. The change passes when the mean gain is above <+0.1> and at
   least two thirds of the non-tied judgements prefer it.

Report the mean gain, wins, losses and ties, the gain per area or per fix,
and general weaknesses. Keep the photos and camera positions private.
If the builders fix something and ask again, use fresh views only.
```

---

[Back to all templates](README.md) · [Back to the overview](../../README.md)

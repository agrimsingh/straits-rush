# Cost check

[Back to all templates](README.md)

For each builder before a visual change is merged. See [Make builders measure cost](../story/performance.md#make-builders-measure-cost).

```text
Measure what <change> costs in GPU time and memory at <resolution> and
<quality>. The limits are <0.5 ms> at any position and <20 MB>.

1. Add one function that switches the whole change on and off in the
   running game. Off must look like the game without it, including
   anything the change hides or replaces. Comparing two separate page
   loads is too noisy at this scale.
2. Pick at least three positions: the two where the change covers the
   most screen and one typical one. For a change across a whole level,
   spread four or more along it.
3. At each position, time frames in the order off, on, on, off. Also time
   off against off as a control, which should come out near zero. Check
   how many pixels changed, to be sure the switch worked.
4. Rerun noisy positions with more rounds.
5. Count memory for geometry and textures only the new side draws. Add
   render targets yourself, and check that large textures really are
   compressed.
6. Count new materials or shader programs. Reuse existing ones where you
   can.

Report one line:
Cost: mean <+x ms>, worst <+y ms> at <position>, <+z MB>, <+n> materials.

Do not call a change free on the strength of one run per side. If it
exceeds either limit, trim it or drop it.
```

---

[Back to all templates](README.md) · [Back to the overview](../../README.md)

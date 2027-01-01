# ab: blind A/B packages for reviews

`node tools/eval/cli.mjs ab pack` turns two folders of candidate outputs into an anonymous review package and a private key. `ab reveal` maps the critic's A/B choices back to the candidates.

## Examples
```sh
node tools/eval/cli.mjs ab pack --one out/old --two out/new --out out/review --key out/keys/k1.json --dry-run
node tools/eval/cli.mjs ab pack --one out/old --two out/new --out out/review --key out/keys/k1.json --names main,wip --sheet
node tools/eval/cli.mjs ab pack --one out/a/renders --two out/b/renders --ref out/a/refs --out out/review2 --key out/keys/k2.json --per-pair
node tools/eval/cli.mjs ab reveal --key out/keys/k1.json --verdict 1=A,2=B,3=tie
node tools/eval/cli.mjs ab reveal --key out/keys/k2.json --verdict out/review2/review.md --out out/result.json
```

## Packing
- Files pair by relative path. Images and clips also pair across extensions (`a.png` with `a.jpg`). Unpaired files are reported and left out. Narrow with `--include` / `--exclude` globs.
- A/B sides come from `crypto` randomness, once for the package by default, so one `winner: A|B` line is enough. `--per-pair` flips for each pair and needs a choice per pair. Pair order is shuffled unless `--keep-order`. Files become `pair-01/A.*` and `pair-01/B.*`; `--keep-names` puts the original name in the manifest.
- `--ref DIR` adds a neutral `ref` file with the same name.
- `--key` must be outside `--out` (symlinks are checked). `--out` must be empty unless `--force` replaces an earlier package.
- Images are decoded and re-encoded, which drops EXIF and PNG text. Both sides are written in one format (`--format`) at one size: the smaller input, or `--size WxH`, capped by `--max-px`. `--fit pad|crop|stretch` handles differing aspects.
- Video is re-encoded to H.264 MP4 (`--crf 18`) at a shared size and frame rate, without metadata, chapters, subtitles or encoder info. Audio survives only when both clips have it (`--mute` removes it). `--trim` cuts both to the shorter. Audio files become WAV.
- Only images, video and audio are packed by default, because sidecars and reports often reveal the source. With `--include-other`, text files are copied with the two input paths and any `--redact` words removed. Unknown formats are copied unchanged with a warning. `--skip-other` keeps media only.
- `--sheet` adds a labelled A|B (or REF|A|B) sheet, including for video. `--vertical` stacks it and `--sheet-only` ships just the sheet.

`--dry-run` prints pairs and warnings (unpaired files, size, aspect, duration, frame-rate or format mismatches, identical files, text mentioning a side) without writing. `--strict` turns warnings into errors.

Outputs: `pair-NN/`, `manifest.json` and `review.md`, a form the critic fills in. `--title` sets its heading.

## Reveal
`--verdict` accepts:
- `A`, `B` or `tie` for a single pair or a `--consistent` package
- `1=A,2=B,3=tie`, or a bare list in pair order `A,B,tie`
- the filled `review.md`, a Markdown verdict with `winner: B` or `pair 2: A` lines
- JSON: `{"1":"A"}`, `{"choices":{...},"overall":"B"}` or `[{"id":"01","choice":"A"}]`

A `pack:` id in the verdict must match the key. The result is the overall verdict when usable, otherwise the majority. `--out FILE` saves JSON and `--json` prints it.

## Limits
- Anything visible in the content (burned-in labels, debug text, plot titles, different JPEG history) can still give a side away.
- Combined video sheets are silent.
- JPEG, WebP, video and audio need ffmpeg. PNG works without it.

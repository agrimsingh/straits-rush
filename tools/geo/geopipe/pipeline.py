"""Run the whole v1 pipeline for one area: base layers, topic stages, assembly and bake."""
import shutil, subprocess, sys, tarfile, time
from pathlib import Path

from .assemble import assemble
from .bake import baker
from .build import build_base

PKG = Path(__file__).resolve().parent

# topic -> (module, flag for the OSM extract, {flag: dependency as "topic[/file]"}, lta flag)
STAGES = {
    "buildings": ("buildings_v1", "--osm", {}, None),
    "streets": ("streets", "--pbf", {}, "--lta-api"),
    "terrain": ("terrain", "--osm", {}, None),
    "places": ("places", "--osm", {"--buildings": "buildings/buildings.json"}, None),
    "greenery": ("greenery", "--pbf", {"--streets": "streets"}, None),
    "transit": ("transit", None, {"--terrain": "terrain"}, "--lta-cache"),
    "landmarks": ("landmarks", "--osm", {"--ground": "terrain"}, None),
    "onemap": ("onemap", None, {}, None),
}
UNPACK = ("cache.tar.gz", "data-gov-sg.tar.gz")


def seed_cache(src: Path, dst: Path):
    if dst.exists() or not src.is_dir():
        return
    shutil.copytree(src, dst)
    for name in UNPACK:
        if (dst / name).exists():
            with tarfile.open(dst / name) as t:
                t.extractall(dst, filter="data")
            (dst / name).unlink()


def run_all(area, work, pbf, caches=None, stages=None, fresh=False, release="v1"):
    work = Path(work).resolve()
    root = work / "v1" / area.name
    base, topics, raw = root / "base", root / "topics", work / "caches"
    caches = Path(caches) if caches else None
    raw.mkdir(parents=True, exist_ok=True)
    if caches:
        seed_cache(caches / "lta-api", raw / "lta-api")
    pbf = str(Path(pbf).resolve())
    if fresh or not (base / "manifest.json").exists():
        build_base(pbf, area, str(base), 200, "v0")
    failed = []
    for topic, (mod, osm_flag, deps, lta_flag) in STAGES.items():
        out = topics / topic
        done = out / ".done"
        if stages and topic not in stages:
            continue
        if done.exists() and not fresh and not stages:
            continue
        shutil.rmtree(out, ignore_errors=True)
        out.mkdir(parents=True)
        cache = raw / topic
        if caches:
            seed_cache(caches / topic, cache)
        cache.mkdir(exist_ok=True)
        cmd = [sys.executable, "-m", f"geopipe.{mod}", f"--area={area_arg(area)}", "--base", str(base), "--out", str(out), "--cache", str(cache)]
        if osm_flag:
            cmd += [osm_flag, pbf]
        for flag, dep in deps.items():
            if (topics / dep).exists():
                cmd += [flag, str(topics / dep)]
        if lta_flag and (raw / "lta-api").exists():
            cmd += [lta_flag, str(raw / "lta-api")]
        if topic == "onemap":
            cmd += ["--raw", str(raw)]
        t0 = time.time()
        print(f"== {topic}", flush=True)
        log = root / f"{topic}.log"
        with open(log, "w") as f:
            rc = subprocess.run(cmd, stdout=f, stderr=subprocess.STDOUT, cwd=PKG.parent).returncode
        if rc:
            print(f"!! {topic} failed, see {log}", flush=True)
            failed.append(topic)
            continue
        for doc in ("SCHEMA.md", "ATTRIBUTION.md"):
            if not (out / doc).exists() and (PKG / mod / doc).exists():
                shutil.copy(PKG / mod / doc, out / doc)
        done.touch()
        print(f"   done in {time.time() - t0:.0f}s", flush=True)
    ready = [topics / t for t in STAGES if (topics / t / ".done").exists()]
    rel = root / "release"
    assemble(base, ready, rel, release, PKG.parent / "SCHEMA.md")
    (root / "baked").mkdir(exist_ok=True)
    for f in (root / "baked").iterdir():
        f.unlink()
    baker.bake([str(rel)], str(root / "baked"), None, {}, True, strict=False)
    print(f"layers: {rel}\nbaked: {root / 'baked'}")
    if failed:
        raise SystemExit(f"failed stages: {', '.join(failed)}")


def area_arg(area):
    return "{:g},{:g},{:g},{:g}".format(*area.bounds) if area.name.startswith("custom_") else area.name

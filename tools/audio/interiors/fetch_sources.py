"""Rebuild missing trimmed source excerpts (flac) from sources.json, for when the cache is absent."""
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import SOURCES  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
UA = 'StraitsRushAudioResearch/1.1 (open-licensed ambience sourcing)'


def cut(raw, e, dst):
    cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', str(e['start']), '-t', str(e['dur']), '-i', raw,
           '-ac', str(e['ch']), '-ar', str(e.get('sr', 48000)), '-sample_fmt', 's16', '-map_metadata', '-1', dst]
    subprocess.run(cmd, check=True)


def main():
    os.makedirs(SOURCES, exist_ok=True)
    for e in json.load(open(os.path.join(HERE, 'sources.json'))):
        dst = os.path.join(SOURCES, e['file'])
        if os.path.exists(dst):
            continue
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'src')
            subprocess.run(['curl', '-sL', '--fail', '-A', UA, '-o', p, e['download']], check=True)
            cut(p, e, dst)


if __name__ == '__main__':
    main()

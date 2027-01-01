"""Botanical name -> catalog id."""
import json
import os
import re

from common import HOME


class SpeciesMap:
    def __init__(self, cat, path=os.path.join(HOME, 'species-map.json')):
        self.m = json.load(open(path, encoding='utf-8'))
        self.cat = cat

    def lookup(self, name=None, common=None, leaf=None, height=None, hero=False):
        """Returns (id or None, how)."""
        hit, how = None, 'none'
        text = (name or '').lower().replace('×', 'x')
        words = re.findall(r'[a-z-]+', text)
        for i in range(len(words) - 1):
            for cand in (' '.join(words[i:i + 2]), ' '.join(words[i:i + 3])):
                if cand in self.m['species']:
                    hit, how = self.m['species'][cand], 'species'; break
            if hit:
                break
        if not hit:
            for w in words[:3]:
                if w in self.m['genus']:
                    hit, how = self.m['genus'][w], 'genus'; break
        if not hit:
            c = f' {(common or "").lower()} {text} '
            for k, v in self.m['common'].items():
                if k in c:
                    hit, how = v, 'common'; break
        if not hit and leaf in self.m['leafType']:
            hit, how = self.m['leafType'][leaf], 'leaf'
        if hit in self.m['mature'] and (hero or (height or 0) > self.m['matureAbove']):
            hit = self.m['mature'][hit]
        return (hit, how) if hit in self.cat else (None, 'none')

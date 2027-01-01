"""The cast of bay promenade visitors at night.

python3 tools/characters/it/promenade/visitors.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather adds relaxed standing people from the earlier generated libraries, with their recorded prompts.
"""
import argparse, json, os, shutil

STORE = '.cache/studio'

PROMPT = ('Raw candid street photograph arranged as a turnaround sheet: ONE single invented adult tourist shown four times side by side in one row, '
          'in exactly the same frozen pose. The person is {who}. Pose: standing upright and relaxed with weight slightly on one leg, feet a little apart, '
          'both arms hanging straight down slightly away from the body with a clear gap between arms and torso, empty hands, {face}. '
          'Views from left to right: 1 straight front view facing the camera; 2 three-quarter front view with the body turned 45 degrees toward the right side of the image; '
          '3 exact side profile facing the right side of the image; 4 back view seen from behind and slightly to the side, about 160 degrees. '
          'Identical face, clothes, pose, scale and foot level in all four views. Full body from head to shoes, wide empty gaps between the four figures, nothing cropped. '
          'Shot at chest height with a long lens, an ordinary unretouched person, sharp detailed face, natural skin texture, worn creased fabric. '
          'Soft even diffuse lighting with only gentle shading in the folds, no harsh shadows, neutral white balance, true muted colours of skin and fabric, '
          'the same lighting in every view. Background is a perfectly flat uniform chroma-key green, no floor, no ground shadow. '
          'Adults only. No text, no logos, no brands, no green clothing, no bags.')

# sex, age, height, description, expression
WHO = [
    ('f', 27, 1.62, 'a Chinese woman about 27, slim, oval face, long straight black hair tied in a low ponytail, wearing a fitted dusty pink short-sleeved top, wide-leg mid-blue jeans and beige sandals', 'smiling warmly'),
    ('m', 34, 1.75, 'an Indian man about 34, average build, short black hair and a trimmed beard, wearing a plain faded red t-shirt, black knee-length shorts and grey sneakers', 'a broad friendly smile'),
    ('f', 31, 1.60, 'a Malay woman about 31, average build, round face, wearing a beige tudung, a loose long-sleeved navy blouse, black loose trousers and white sneakers', 'laughing gently'),
    ('m', 29, 1.78, 'a Korean man about 29, slim, medium black hair parted in the middle, wearing an oversized off-white t-shirt, loose light grey trousers and white sneakers', 'a calm curious expression'),
    ('f', 45, 1.66, 'a European woman about 45, sturdy, shoulder-length light brown hair, wearing a loose white linen short-sleeved blouse, beige cropped trousers and brown sandals', 'talking with the mouth slightly open'),
    ('m', 52, 1.80, 'a European man about 52, heavyset, short grey hair, wearing a plain black t-shirt, khaki shorts and dark walking shoes', 'a relaxed smile'),
    ('f', 24, 1.64, 'an Indian woman about 24, slim, long wavy black hair in a braid, wearing a short-sleeved mustard cotton kurta top, dark blue jeans and tan flat sandals', 'smiling with teeth showing'),
    ('m', 38, 1.72, 'a Singaporean Chinese man about 38, average build, short black hair, glasses, wearing a short-sleeved slate blue polo shirt, dark chinos and black sneakers', 'mid-sentence with the mouth slightly open'),
    ('f', 36, 1.58, 'a Filipino woman about 36, average build, dark brown hair in a bun, wearing a black short-sleeved blouse with a small white floral print, charcoal trousers and black flats', 'a soft smile'),
    ('m', 26, 1.74, 'a Malay man about 26, athletic, short wavy black hair, wearing a plain heather grey t-shirt, navy shorts and white sneakers', 'grinning'),
    ('f', 60, 1.56, 'a Japanese woman about 60, slim, short grey bob, wearing a loose lavender short-sleeved blouse, dark navy trousers and white walking shoes', 'a gentle smile'),
    ('m', 43, 1.76, 'an African man about 43, sturdy, close-cropped hair, wearing a short-sleeved tan linen shirt, dark brown trousers and brown loafers', 'talking with the mouth slightly open'),
    ('f', 29, 1.70, 'an Australian woman about 29, athletic, blonde hair in a ponytail, wearing a fitted black t-shirt, light denim shorts and white sneakers', 'laughing'),
    ('m', 63, 1.67, 'a Singaporean Chinese man about 63, slim, thinning white hair, wearing a short-sleeved pale blue checked shirt, grey trousers and black shoes', 'a calm attentive expression'),
]


def people():
    return [dict(id=f'prom{i:02d}', file=f'prom{i:02d}.jpg', sex=s, age=a, senior=a >= 58, h=h, pose='watch', act='watch', light='night',
                 encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(who=w, face=f), inputs=[]) for i, (s, a, h, w, f) in enumerate(WHO)]


def gather(d, chars):
    P = json.load(open(os.path.join(d, 'people.json')))
    seen = {p['id'] for p in P}
    for sub in ('sources/lap-fit/supertree', 'sources/photo-day/night', 'staging/photo-lib/night', 'staging/photo-lib/dusk', 'staging/photo-lib/day'):
        src = os.path.join(chars, sub)
        if not os.path.exists(os.path.join(src, 'people.json')): continue
        for p in json.load(open(os.path.join(src, 'people.json'))):
            if p['pose'] != 'watch' or p['id'] in seen or not p.get('prompt') or not os.path.exists(os.path.join(src, p['file'])): continue
            seen.add(p['id']); shutil.copyfile(os.path.join(src, p['file']), os.path.join(d, p['file']))
            q = {k: v for k, v in p.items() if k not in ('seatOnly', 'grade')}
            q.update(light='night', encoding='albedo', act='watch', reused=sub)
            P.append(q)
    json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
    return P


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--gather', action='store_true')
    a = ap.parse_args(); d = a.dir
    os.makedirs(os.path.join(d, 'prompts'), exist_ok=True)
    if not os.path.exists(os.path.join(d, 'people.json')):
        P = people()
        json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
        for p in P: open(os.path.join(d, 'prompts', p['id'] + '.txt'), 'w').write(p['prompt'])
    if a.gather: print(len(gather(d, os.environ.get('CHARACTERS') or os.path.join(STORE, 'internal', 'characters'))), 'people')

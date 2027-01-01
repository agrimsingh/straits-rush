"""The cast for evenings outside Marina Bay, dressed for each place.

python3 tools/characters/it/nightwalk/visitors.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg,
then each head prompt with that sheet as its reference to <dir>/heads/head-<id>.jpg.
--gather adds people from earlier generated libraries, with their recorded prompts.
"""
import argparse, json, os, shutil, tarfile, tempfile, zipfile

STORE = '.cache/studio'

PROMPT = ('Raw candid street photograph arranged as a turnaround sheet: ONE single invented adult shown four times side by side in one row, '
          'in exactly the same frozen pose. The person is {who}. Pose: standing upright and relaxed with weight slightly on one leg, feet a little apart, '
          'both arms hanging straight down slightly away from the body with a clear gap between arms and torso, empty hands, {face}. '
          'Views from left to right: 1 straight front view facing the camera; 2 three-quarter front view with the body turned 45 degrees toward the right side of the image; '
          '3 exact side profile facing the right side of the image; 4 back view seen from behind and slightly to the side, about 160 degrees. '
          'Identical face, clothes, pose, scale and foot level in all four views. Full body from head to shoes, wide empty gaps between the four figures, nothing cropped. '
          'Shot at chest height with a long lens, an ordinary unretouched person, sharp detailed face, natural skin texture, worn creased fabric. '
          'Soft even diffuse lighting with only gentle shading in the folds, no harsh shadows, neutral white balance, true muted colours of skin and fabric, '
          'the same lighting in every view. Background is a perfectly flat uniform chroma-key green, no floor, no ground shadow. '
          'Adults only. No text, no logos, no brands, no green clothing, no bags.')

# Close-up of the same person, generated with their turnaround sheet as the only reference.
HEAD = 'Close-up head-and-shoulders portrait sheet of exactly the same invented adult shown in the reference image ({who}), with the identical face, age, hairstyle and clothing, {face}. Three views side by side in one row with wide gaps: 1 straight front view facing the camera; 2 exact side profile facing the right side of the image; 3 straight back view of the head. Each head is large, sharp and fully in frame from the top of the hair to the upper chest, at the same scale and height. Raw unretouched photograph, crisp eyes, eyebrows, lips and hair strands, natural skin texture. Soft even diffuse lighting, neutral white balance. Background is a perfectly flat uniform chroma-key green. No text.'

# dress, sex, age, height, description, expression
WHO = [
    # Clarke Quay: a night out.
    ('night', 'f', 26, 1.63, 'a Singaporean Chinese woman about 26 dressed for a night out, slim, long straight black hair tied in a high ponytail, wearing a fitted black short-sleeved top, high-waisted charcoal wide-leg trousers and black ankle boots', 'laughing'),
    ('night', 'm', 28, 1.76, 'a Singaporean Chinese man about 28 dressed for a night out, slim, short textured black hair, wearing a fitted black short-sleeved knit polo shirt, slim beige trousers and white leather sneakers', 'a relaxed grin'),
    ('night', 'f', 29, 1.65, 'an Indian woman about 29 dressed for a night out, slim, long wavy black hair in a low ponytail, wearing a fitted burgundy short-sleeved top, black slim trousers and gold flat sandals', 'smiling with teeth showing'),
    ('night', 'm', 31, 1.79, 'an Indian man about 31 dressed for a night out, athletic, short black hair and a trimmed beard, wearing a fitted navy long-sleeved shirt with rolled sleeves, slim black chinos and brown loafers', 'mid-sentence with the mouth slightly open'),
    ('night', 'f', 27, 1.71, 'a European woman about 27 dressed for a night out, slim, blonde hair in a sleek ponytail, wearing a cream short-sleeved satin blouse, high-waisted dark blue straight jeans and tan heeled sandals', 'laughing softly'),
    ('night', 'm', 33, 1.82, 'a European man about 33 dressed for a night out, athletic, short brown hair and stubble, wearing a short-sleeved dark navy camp-collar shirt with a small cream print, slim stone chinos and white sneakers', 'smiling'),
    ('night', 'f', 25, 1.60, 'a Filipino woman about 25 dressed for a night out, average build, dark brown hair in a bun, wearing a fitted dusty rose short-sleeved top, black wide-leg trousers and black flat shoes', 'talking with the mouth slightly open'),
    ('night', 'm', 27, 1.75, 'a Malay man about 27 dressed for a night out, slim, short wavy black hair, wearing an oversized charcoal short-sleeved shirt over a white t-shirt, loose black trousers and black sneakers', 'grinning'),
    ('night', 'f', 32, 1.66, 'a Korean woman about 32 dressed for a night out, slim, chin-length black bob, wearing a fitted deep plum short-sleeved knit top, slim black trousers and black low heels', 'a warm smile'),
    ('night', 'm', 30, 1.80, 'an African man about 30 dressed for a night out, athletic, close-cropped hair, wearing a fitted white short-sleeved shirt, slim dark grey trousers and black loafers', 'laughing'),
    # Boat Quay: drinks after work.
    ('office', 'm', 30, 1.74, 'a Singaporean Chinese man about 30 having drinks after work, average build, short neat black hair, wearing a white long-sleeved business shirt with the sleeves rolled to the elbows and the collar open, tucked into navy suit trousers, and black leather shoes', 'laughing'),
    ('office', 'f', 33, 1.62, 'a Singaporean Chinese woman about 33 having drinks after work, slim, black hair in a low ponytail, wearing a cream short-sleeved silk blouse tucked into high-waisted black tailored trousers and black low heels', 'talking with the mouth slightly open'),
    ('office', 'm', 44, 1.81, 'a European man about 44 having drinks after work, sturdy, short greying brown hair, wearing a light blue long-sleeved business shirt with rolled sleeves, tucked into charcoal suit trousers, and brown leather shoes', 'a broad smile'),
    ('office', 'f', 28, 1.64, 'an Indian woman about 28 having drinks after work, average build, long black hair in a braid, wearing a navy short-sleeved blouse, tailored grey trousers and tan flat shoes', 'smiling'),
    ('office', 'm', 37, 1.76, 'an Indian man about 37 having drinks after work, average build, short black hair, glasses, wearing a pale pink long-sleeved business shirt with rolled sleeves, tucked into dark navy trousers, and black leather shoes', 'mid-sentence with the mouth slightly open'),
    ('office', 'f', 39, 1.70, 'an Australian woman about 39 having drinks after work, average build, shoulder-length dark blonde hair tied back, wearing a black short-sleeved blouse, tailored camel trousers and black flat shoes', 'laughing gently'),
    # Chinatown: locals and shoppers at the night market.
    ('market', 'm', 66, 1.66, 'a Singaporean Chinese man about 66 out for an evening stroll, slim, thinning white hair, wearing a loose faded white short-sleeved cotton shirt, loose dark grey trousers and black slip-on sandals', 'a calm expression'),
    ('market', 'f', 62, 1.55, 'a Singaporean Chinese woman about 62 out shopping, sturdy, short permed greying hair, wearing a loose short-sleeved maroon cotton blouse with a small floral print, loose black cropped trousers and grey walking shoes', 'a gentle smile'),
    ('market', 'm', 35, 1.72, 'a Singaporean Chinese man about 35 out for supper, average build, short black hair, wearing a plain faded heather grey t-shirt, black knee-length shorts and dark rubber slides', 'talking with the mouth slightly open'),
    ('market', 'f', 27, 1.60, 'a Singaporean Chinese woman about 27 out shopping, slim, black hair in a bun, wearing a loose pale yellow short-sleeved t-shirt, light blue denim shorts and white sneakers', 'smiling'),
    ('market', 'm', 48, 1.70, 'a Singaporean Chinese man about 48 out for supper, stocky, round face, short black hair, wearing a plain dark red polo shirt, khaki shorts and black sandals', 'a friendly smile'),
    ('market', 'f', 34, 1.61, 'a Chinese woman about 34 visiting the market, average build, shoulder-length black hair tied back, wearing a loose white short-sleeved linen top with a mandarin collar, navy wide-leg cropped trousers and beige sandals', 'a calm curious expression'),
    # Gardens by the Bay: visitors at the evening light show.
    ('garden', 'f', 30, 1.64, 'a Japanese woman about 30 on holiday, slim, black hair in a low ponytail, wearing a loose light blue short-sleeved blouse, cream wide-leg cropped trousers and white sneakers', 'a delighted smile'),
    ('garden', 'm', 41, 1.78, 'a European man about 41 on holiday, average build, short light brown hair, wearing a short-sleeved rust-coloured linen shirt, beige chino shorts and grey sneakers', 'a relaxed smile'),
    ('garden', 'f', 36, 1.60, 'a Malay woman about 36 on an evening outing, average build, wearing a dusty blue tudung, a loose long-sleeved cream tunic, dark brown trousers and white sneakers', 'smiling warmly'),
    ('garden', 'm', 26, 1.73, 'a Chinese man about 26 on holiday, slim, medium black hair, wearing a plain slate blue t-shirt, loose black shorts and white sneakers', 'a calm curious expression'),
]

# People from earlier libraries: archive under sources/, dress, ids.
REUSE = [
    ('it-tracknight/street.zip', 'office', 'street00 street02 street05 street07 street26 street27 street29 street31'),
    ('it-tracknight/street.zip', 'market', 'street08 street10 street11 street13 street21 street23 street33 street34'),
    ('it-tracknight/street.zip', 'night', 'street24'),
    ('it-tracknight/garden.zip', 'garden', 'garden07 garden09 garden10 garden12 garden17 garden21 garden22 garden23'),
    ('it-promenade2/sheets.zip', 'garden', 'prom00 prom01 prom06 prom09 prom12 prom14 prom15 prom18'),
    ('it-promenade2/sheets.zip', 'night', 'prom03 prom19'),
    ('it-promenade2/sheets.zip', 'market', 'prom07 prom17 prom22'),
]


def people():
    out, n = [], {}
    for dress, s, a, h, w, f in WHO:
        i = f"{'park' if dress == 'garden' else dress}{n.get(dress, 0):02d}"; n[dress] = n.get(dress, 0) + 1
        out.append(dict(id=i, file=f'{i}.jpg', dress=dress, sex=s, age=a, senior=a >= 58, h=h, pose='watch', act='watch', light='night',
                        encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(who=w, face=f), inputs=[],
                        head=dict(file=f'heads/head-{i}.jpg', prompt=HEAD.format(who=w, face=f), inputs=[f'{i}.jpg'])))
    return out


def find(root, name):
    for d, _, fs in os.walk(root):
        if name in fs: return os.path.join(d, name)


def gather(d, chars):
    P = json.load(open(os.path.join(d, 'people.json')))
    seen = {p['id'] for p in P}
    os.makedirs(os.path.join(d, 'heads'), exist_ok=True)
    for arc in dict.fromkeys(r[0] for r in REUSE):
        src = os.path.join(chars, 'sources', arc)
        if not os.path.exists(src): continue
        with tempfile.TemporaryDirectory() as t:
            zipfile.ZipFile(src).extractall(t)
            meta = find(t, 'people.json') or os.path.join(os.path.dirname(src), 'people.json')
            old = {p['id']: p for p in json.load(open(meta))}
            for a, dress, ids in REUSE:
                if a != arc: continue
                for i in ids.split():
                    if i in seen or i not in old or not old[i].get('prompt'): continue
                    f = find(t, i + '.jpg')
                    if not f: continue
                    seen.add(i); shutil.copyfile(f, os.path.join(d, i + '.jpg'))
                    h = find(t, f'head-{i}.jpg')
                    if h: shutil.copyfile(h, os.path.join(d, 'heads', f'head-{i}.jpg'))
                    q = {k: v for k, v in old[i].items() if k not in ('seatOnly', 'grade', 'zone')}
                    q.update(file=i + '.jpg', dress=dress, light='night', encoding='albedo', act='watch', reused='sources/' + arc)
                    P.append(q)
    json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
    return P


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--gather', action='store_true')
    a = ap.parse_args(); d = a.dir
    os.makedirs(os.path.join(d, 'prompts'), exist_ok=True); os.makedirs(os.path.join(d, 'heads'), exist_ok=True)
    if not os.path.exists(os.path.join(d, 'people.json')):
        P = people()
        json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
        for p in P:
            open(os.path.join(d, 'prompts', p['id'] + '.txt'), 'w').write(p['prompt'])
            open(os.path.join(d, 'prompts', 'head-' + p['id'] + '.txt'), 'w').write(p['head']['prompt'])
    if a.gather: print(len(gather(d, os.environ.get('CHARACTERS') or os.path.join(STORE, 'internal', 'characters'))), 'people')

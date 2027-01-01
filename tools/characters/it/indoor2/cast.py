"""The second cast for indoor venues: hawkers and customers of the hawker halls, and visitors dressed for the evening.

python3 tools/characters/it/indoor2/cast.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather adds people from earlier generated libraries, with their recorded prompts.
Bake with ../pedfit/bake.py into a pack of its own. `extras` name where each person belongs.
"""
import argparse, json, os, shutil, tarfile, tempfile, zipfile

STORE = os.environ.get('CHARACTERS', '.cache/studio/internal/characters')

PROMPT = ('Unretouched full-length photograph arranged as a turnaround sheet: ONE single invented adult shown exactly four times side by side in one row, '
          'in exactly the same frozen pose. The person is {who}. Pose: standing upright and relaxed in a narrow A-pose, both arms hanging straight down and angled slightly outward '
          'so there is a clear gap between each arm and the torso, hands empty and relaxed, feet hip-width apart with a small gap between the legs, {face}. '
          'Views from left to right: 1 straight front view facing the camera; 2 three-quarter front view with the body turned 45 degrees toward the right side of the image; '
          '3 exact side profile facing the right side of the image; 4 back view seen from behind and slightly to the side, about 160 degrees. '
          'Identical face, clothes, pose, scale and foot level in all four views. The figures fill most of the image height from hair to shoes, with clear empty gaps between them and nothing cropped. '
          'Shot at waist height with a long lens. An ordinary everyday person in Singapore, natural skin texture, real fabric with soft laundering creases, lightly worn shoes. '
          'Completely flat, even, shadowless diffuse lighting for an albedo texture: no sunlight, no directional light, no highlights, no cast shadows, neutral white balance, '
          'true muted natural colours, the same flat lighting in every view. Background is a perfectly flat uniform chroma-key green, no floor, no ground shadow. '
          'Adults only. No text, no logos, no brands, no green clothing, no bags, nothing held in the hands.')

APRON = 'cotton bib apron tied at the waist and reaching mid-thigh'
# id prefix, tags, sex, age, height, group, kind, description, expression
WHO = [
    ('hawk', 'hall cook', 'f', 60, 1.55, 'cn', 'staff', f'a Chinese Singaporean hawker woman about 60, sturdy, short curly greying hair, wearing a faded dusty blue short-sleeved t-shirt under a worn dark brown {APRON}, black cropped trousers and black rubber clogs', 'a calm busy expression'),
    ('hawk', 'hall cook', 'm', 52, 1.69, 'cn', 'staff', f'a Chinese Singaporean hawker cook about 52, average build, short black hair and glasses, wearing a plain dark red short-sleeved polo shirt under a worn black {APRON}, dark grey trousers and black shoes', 'a calm expression'),
    ('hawk', 'hall cook', 'm', 36, 1.74, 'my', 'staff', f'a Malay Singaporean hawker cook about 36, average build, short black hair, wearing a plain white short-sleeved t-shirt under a worn dark navy {APRON}, black trousers and black shoes', 'a friendly expression'),
    ('hawk', 'hall cook', 'f', 44, 1.6, 'cn', 'staff', f'a Chinese hawker stall assistant about 44, slim, black hair tied back in a bun, wearing a plain mustard yellow short-sleeved t-shirt under a worn charcoal {APRON}, dark jeans and black shoes', 'a calm expression'),
    ('hawk', 'hall cook', 'f', 50, 1.58, 'in', 'staff', f'an Indian Singaporean hawker woman about 50, average build, black hair in a low bun, wearing a short-sleeved deep purple cotton top under a worn off-white {APRON}, dark brown trousers and black flat shoes', 'a gentle expression'),
    ('hawk', 'hall cook', 'm', 61, 1.66, 'cn', 'staff', f'a Chinese Singaporean drinks stall hawker about 61, stocky, receding grey hair, wearing a faded pale blue short-sleeved shirt under a worn dark red {APRON}, khaki trousers and black sandals', 'a calm expression'),
    ('hawk', 'hall cook', 'f', 35, 1.6, 'my', 'staff', f'a Malay Singaporean hawker woman about 35, average build, wearing a plain navy tudung, a long-sleeved grey top under a worn black {APRON}, black loose trousers and black shoes', 'a friendly expression'),
    ('clean', 'hall clean', 'm', 66, 1.65, 'cn', 'staff', f'an older Chinese Singaporean hawker centre cleaner about 66, thin, short grey hair, wearing a plain muted orange short-sleeved uniform polo shirt under a worn dark blue {APRON}, dark grey trousers and black shoes', 'a calm expression'),
    ('eat', 'hall', 'm', 55, 1.68, 'cn', 'casual', 'a Chinese Singaporean man about 55 buying dinner at a hawker centre, average build, short greying hair, wearing a faded slate blue short-sleeved polo shirt, dark grey knee-length shorts and black rubber sandals', 'a relaxed expression'),
    ('eat', 'hall', 'f', 64, 1.54, 'cn', 'senior', 'a Chinese Singaporean woman about 64 at a hawker centre, average build, short permed dark grey hair, wearing a loose short-sleeved muted plum cotton blouse, beige cropped trousers and brown flat sandals', 'a calm expression'),
    ('eat', 'hall', 'f', 31, 1.62, 'cn', 'casual', 'a Chinese Singaporean woman about 31 at a hawker centre, slim, black hair in a low ponytail, wearing a loose short-sleeved terracotta cotton top, dark navy cropped trousers and white sneakers', 'a relaxed expression'),
    ('eat', 'hall', 'm', 42, 1.72, 'in', 'casual', 'an Indian Singaporean man about 42 at a hawker centre, sturdy, short black hair, wearing a plain dark teal-blue short-sleeved t-shirt, beige chino shorts and brown sandals', 'a relaxed expression'),
    ('eve', 'mall museum eve', 'f', 30, 1.64, 'cn', 'casual', 'a Chinese Singaporean woman about 30 out for the evening in a mall, slim, shoulder-length dark hair tucked behind her ears, wearing a fitted deep burgundy short-sleeved knit top, high-waisted black wide-leg trousers and black low heels', 'a relaxed smile'),
    ('eve', 'mall museum eve', 'm', 34, 1.76, 'cn', 'casual', 'a Chinese Singaporean man about 34 out for the evening in a mall, average build, short neat black hair, wearing a dark charcoal long-sleeved shirt with sleeves rolled to the forearm, slim stone chinos and brown loafers', 'a relaxed expression'),
    ('eve', 'mall eve', 'f', 42, 1.61, 'my', 'casual', 'a Malay Singaporean woman about 42 out for the evening in a mall, average build, wearing a deep navy tudung, a loose long-sleeved dusty blue blouse, dark grey straight trousers and tan flat shoes', 'a warm natural smile'),
    ('eve', 'mall museum eve', 'm', 48, 1.74, 'in', 'casual', 'an Indian Singaporean man about 48 out for the evening, sturdy, short greying hair and glasses, wearing a deep maroon short-sleeved linen shirt, dark navy trousers and brown leather shoes', 'a calm expression'),
    ('eve', 'museum mall eve', 'f', 55, 1.6, 'cn', 'casual', 'a Chinese Singaporean woman about 55 visiting a museum in the evening, average build, chin-length black bob, wearing a loose short-sleeved indigo blouse with a small pale print, black straight trousers and black flat shoes', 'a thoughtful expression'),
    ('eve', 'mall eve', 'f', 26, 1.66, 'visit', 'casual', 'a Japanese woman about 26 out for the evening in a mall, slim, black hair in a low bun, wearing a loose short-sleeved black satin blouse tucked into cream wide-leg trousers and black flat sandals', 'a relaxed smile'),
    ('chant', 'temple devotee', 'm', 45, 1.7, 'cn', 'casual', 'a Chinese Singaporean man about 45 attending an evening chanting service at a Buddhist temple, average build, short black hair, wearing a loose dark brown long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose dark brown trousers and black cloth slip-on shoes', 'a calm serene expression'),
    ('chant', 'temple devotee', 'f', 52, 1.57, 'cn', 'casual', 'a Chinese Singaporean woman about 52 attending an evening chanting service at a Buddhist temple, average build, short black hair, wearing a loose charcoal grey long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose charcoal grey trousers and black cloth shoes', 'a calm serene expression'),
]

# People from earlier libraries: archive under sources/, tags, ids.
REUSE = [
    ('it-diners/hawkers.tar', 'hall cook', 'hawk00 hawk01 hawk02 hawk03 hawk04 hawk05 hawk06 hawk07'),
    ('it-diners/hawkers.tar', 'hall clean', 'hawk08'),
    ('it-pedfit/sheets.tar', 'hall', 'ped01 ped02 ped11 ped14 ped16 ped17 ped19 ped23 ped24 ped25 ped26 ped27 ped37 ped40 ped41'),
    ('it-pedfit/sheets.tar', 'hall work', 'ped00 ped04 ped07 ped08 ped09 ped10'),
    ('it-pedfit2/sheets.tar', 'hall work', 'busy00 busy01 busy04'),
    ('it-pedfit2/sheets.tar', 'hall', 'busy13 prom02 prom08'),
    ('it-nightwalk/sheets.zip', 'hall', 'market05 night06'),
    ('it-nightwalk/sheets.zip', 'hall work', 'office00 office01 office03'),
    ('it-nightwalk/sheets.zip', 'mall museum eve', 'night00 night01 night02 night03 night07'),
    ('it-commuters/sheets.zip', 'hall', 'com12 com15 com16 com17 com18 com19 com20'),
]


# Sheets whose back view came out wrong.
DROP = {'in2-hawk04'}


def group_of(text):
    for g, k in (('my', 'Malay'), ('in', 'Indian'), ('cn', 'Chinese')):
        if k in text: return g
    return 'visit'


def people():
    out, n = [], {}
    for pre, tags, s, a, h, g, kind, w, f in WHO:
        i = f"in2-{pre}{n.get(pre, 0):02d}"; n[pre] = n.get(pre, 0) + 1
        ex = tags.split() + (['scarf'] if 'tudung' in w else [])
        out.append(dict(id=i, file=f'{i}.jpg', sex=s, age=a, senior=kind == 'senior', h=h, group=g, kind=kind, extras=ex,
                        pose='watch', light='day', encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(who=w + (', the apron covering only the front of the body so the back view shows the shirt and thin crossed apron straps' if 'apron' in w and w.startswith(('an Indian', 'a Chinese Singaporean drinks')) else ''), face=f), inputs=[]))
    return [p for p in out if p['id'] not in DROP]


def find(root, name):
    for d, _, fs in os.walk(root):
        if name in fs: return os.path.join(d, name)


def gather(d):
    P = json.load(open(os.path.join(d, 'people.json')))
    seen = {p['id'] for p in P}
    for arc in dict.fromkeys(r[0] for r in REUSE):
        src = os.path.join(STORE, 'sources', arc)
        if not os.path.exists(src): print('missing', src); continue
        with tempfile.TemporaryDirectory() as t:
            if src.endswith('.tar'): tarfile.open(src).extractall(t, filter='data')
            else: zipfile.ZipFile(src).extractall(t)
            old = {p['id']: p for p in json.load(open(find(t, 'people.json') or os.path.join(os.path.dirname(src), 'people.json')))}
            for a, tags, ids in REUSE:
                if a != arc: continue
                for i in ids.split():
                    f = find(t, i + '.jpg')
                    if i in seen or i not in old or not old[i].get('prompt') or not f: print('missing', i); continue
                    seen.add(i); shutil.copyfile(f, os.path.join(d, i + '.jpg'))
                    o = old[i]; who = o['prompt'].split('person is ')[-1].split('. Pose')[0]
                    ex = tags.split()
                    kind = 'staff' if 'cook' in ex or 'clean' in ex else 'senior' if o['age'] >= 58 else 'office' if 'work' in ex else 'casual'
                    ex += [e for e in o.get('extras', []) if e in ('pack', 'skirt', 'scarf', 'long')] or (['scarf'] if 'tudung' in who else [])
                    P.append(dict(id=i, file=i + '.jpg', sex=o['sex'], age=o['age'], senior=kind == 'senior', h=o['h'], group=o.get('group') or group_of(who), kind=kind,
                                  extras=ex, pose='watch', light='day', encoding='albedo', yaws=o.get('yaws', [0, 45, 90, 135]),
                                  prompt=o['prompt'], inputs=o.get('inputs', []), reused='sources/' + arc))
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
    if a.gather: print(len(gather(d)), 'people')

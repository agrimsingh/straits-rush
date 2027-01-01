"""The cast for people inside walkable venues, dressed for each kind of place.

python3 tools/characters/it/indoor/cast.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather adds people from earlier generated libraries, with their recorded prompts.
Bake with ../pedfit/bake.py; each person's `extras` name the venues they suit.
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

# id prefix, venues, sex, age, height, group, kind, extras, description, expression
WHO = [
    ('temple', 'temple', 'f', 58, 1.56, 'cn', 'senior', 'devotee', 'a Chinese Singaporean woman about 58 visiting a Buddhist temple, average build, short greying black hair, wearing a loose dark brown long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose dark brown trousers and black cloth slip-on shoes', 'a calm serene expression'),
    ('temple', 'temple', 'm', 64, 1.66, 'cn', 'senior', 'devotee', 'a Chinese Singaporean man about 64 visiting a Buddhist temple, slim, very short grey hair, wearing a loose charcoal black long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose charcoal black trousers and black cloth slip-on shoes', 'a calm serene expression'),
    ('temple', 'temple', 'f', 46, 1.60, 'cn', 'casual', 'devotee', 'a Chinese Singaporean woman about 46 visiting a Buddhist temple, slim, black hair in a low bun, wearing a loose black long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose black trousers and dark grey slip-on shoes', 'a calm expression with eyes slightly lowered'),
    ('temple', 'temple', 'f', 70, 1.53, 'cn', 'senior', 'devotee', 'a Chinese Singaporean woman about 70 visiting a Buddhist temple, sturdy, short permed white hair, wearing a loose taupe-brown long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose taupe-brown trousers and black cloth shoes', 'a gentle calm expression'),
    ('temple', 'temple', 'm', 50, 1.71, 'cn', 'casual', '', 'a Chinese Singaporean man about 50 visiting a Buddhist temple, stocky, short black hair, glasses, wearing a short-sleeved polo shirt with thin blue, white and muted orange horizontal stripes, dark grey trousers and black shoes', 'a calm expression'),
    ('temple', 'temple', 'f', 52, 1.58, 'cn', 'casual', '', 'a Chinese Singaporean woman about 52 visiting a Buddhist temple, average build, short black hair, wearing a loose short-sleeved deep blue cotton blouse with a cream floral print, loose khaki trousers and brown flat shoes', 'a calm expression'),
    ('temple', 'temple', 'm', 38, 1.73, 'cn', 'casual', '', 'a Chinese Singaporean man about 38 visiting a Buddhist temple, average build, short black hair, wearing a plain off-white short-sleeved cotton shirt with a mandarin collar, loose dark navy trousers and grey slip-on shoes', 'a calm expression'),
    ('museum', 'museum', 'f', 27, 1.63, 'cn', 'casual', '', 'a Chinese Singaporean woman about 27 visiting an art museum, slim, shoulder-length black hair, round glasses, wearing a loose cream short-sleeved blouse, high-waisted wide-leg dark brown trousers and black loafers', 'a thoughtful expression'),
    ('museum', 'museum', 'm', 34, 1.75, 'cn', 'casual', '', 'a Chinese Singaporean man about 34 visiting an art museum, slim, short black hair, glasses, wearing an open navy long-sleeved overshirt over a white t-shirt, loose beige trousers and white sneakers', 'a thoughtful expression'),
    ('museum', 'museum', 'm', 66, 1.78, 'visit', 'senior', '', 'a European man about 66 visiting an art museum, sturdy, short grey hair and glasses, wearing a loose pale blue short-sleeved shirt, grey trousers and brown walking shoes', 'an attentive expression'),
    ('museum', 'museum', 'f', 41, 1.62, 'in', 'casual', '', 'an Indian Singaporean woman about 41 visiting an art museum, average build, black hair tied back, wearing a thin rust-coloured long-sleeved cardigan over a cream top, dark straight jeans and tan flat shoes', 'a calm attentive expression'),
    ('mall', 'mall', 'f', 30, 1.64, 'cn', 'casual', '', 'a Chinese Singaporean woman about 30 out shopping in an upmarket mall, slim, long dark brown hair in a low ponytail, wearing a fitted ivory short-sleeved knit top tucked into tailored camel wide-leg trousers and tan loafers', 'a relaxed smile'),
    ('mall', 'mall', 'm', 36, 1.77, 'cn', 'casual', '', 'a Chinese Singaporean man about 36 out shopping in an upmarket mall, average build, short neat black hair, wearing a navy short-sleeved knit polo shirt tucked into stone chinos with a brown belt and brown loafers', 'a relaxed expression'),
    ('mall', 'mall', 'f', 45, 1.60, 'cn', 'casual', '', 'a Chinese Singaporean woman about 45 out shopping in an upmarket mall, average build, chin-length dark bob, wearing a loose dusty blue short-sleeved silk blouse, white straight trousers and beige flat shoes', 'a gentle smile'),
    ('dome', 'dome', 'f', 33, 1.61, 'cn', 'casual', '', 'a Chinese woman about 33 on holiday visiting a cool glass conservatory, average build, black hair in a ponytail, wearing a thin open light grey long-sleeved cardigan over a pale pink t-shirt, light blue jeans and white sneakers', 'a delighted smile'),
    ('dome', 'dome', 'm', 45, 1.72, 'in', 'casual', '', 'an Indian man about 45 on holiday visiting a cool glass conservatory, sturdy, short black hair, wearing a thin navy zip-up jacket open over a white t-shirt, khaki trousers and grey sneakers', 'a relaxed smile'),
    ('staff', 'museum mall', 'm', 42, 1.72, 'my', 'staff', '', 'a Malay Singaporean man about 42 working as a museum attendant, average build, short black hair, wearing a plain dark charcoal short-sleeved uniform shirt with no badges, a plain dark lanyard with a blank white card, black trousers and black shoes', 'a neutral attentive expression'),
    ('staff', 'museum mall', 'f', 35, 1.61, 'cn', 'staff', '', 'a Chinese Singaporean woman about 35 working as a museum attendant, average build, black hair in a bun, wearing a plain dark charcoal short-sleeved uniform blouse with no badges, a plain dark lanyard with a blank white card, black trousers and black flat shoes', 'a neutral polite expression'),
    ('temple', 'temple', 'm', 72, 1.64, 'cn', 'senior', 'devotee', 'a Chinese Singaporean man about 72 visiting a Buddhist temple, thin, balding with short white hair, wearing a loose dark brown long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose dark brown trousers and black cloth slip-on shoes', 'a calm serene expression'),
    ('temple', 'temple', 'f', 40, 1.62, 'cn', 'casual', 'devotee', 'a Chinese Singaporean woman about 40 visiting a Buddhist temple, average build, short black hair, wearing a loose dark charcoal long-sleeved cotton practice jacket with a crossed wrap collar reaching the hips, matching loose dark charcoal trousers and black slip-on shoes', 'a calm expression'),
    ('temple', 'temple', 'f', 33, 1.6, 'cn', 'casual', '', 'a Chinese Singaporean woman about 33 visiting a Buddhist temple, slim, black hair in a low ponytail, wearing a loose white short-sleeved cotton blouse, loose beige linen trousers and brown flat sandals', 'a calm expression'),
    ('museum', 'museum', 'f', 23, 1.62, 'cn', 'casual', 'long', 'a Chinese Singaporean woman about 23 visiting an art museum, slim, long straight black hair behind her shoulders, wearing a fitted black short-sleeved top, loose light grey wide-leg trousers and white sneakers', 'a thoughtful expression'),
    ('museum', 'museum', 'm', 52, 1.72, 'cn', 'casual', '', 'a Chinese Singaporean man about 52 visiting an art museum, average build, short greying hair, glasses, wearing a short-sleeved indigo batik-print shirt, dark grey trousers and black loafers', 'an attentive expression'),
    ('museum', 'museum', 'f', 29, 1.7, 'visit', 'casual', 'skirt', 'a European woman about 29 visiting an art museum, slim, brown hair in a bun, wearing a loose short-sleeved knee-length ochre linen dress and white sneakers', 'a curious expression'),
    ('museum', 'museum mall', 'm', 26, 1.76, 'in', 'casual', '', 'an Indian Singaporean man about 26 visiting an art museum, slim, short wavy black hair, wearing a loose off-white short-sleeved camp-collar shirt, dark brown trousers and white sneakers', 'a relaxed expression'),
    ('mall', 'mall', 'f', 26, 1.65, 'visit', 'casual', 'skirt long', 'a Korean woman about 26 out shopping in an upmarket mall, slim, long dark brown hair behind her shoulders, wearing a short-sleeved knee-length pale blue shirt dress with a thin belt and white sneakers', 'a warm natural smile'),
    ('mall', 'mall', 'm', 29, 1.78, 'visit', 'casual', '', 'a Middle Eastern man about 29 out shopping in an upmarket mall, athletic, short dark hair and a trimmed beard, wearing a white short-sleeved polo shirt, slim navy chinos and white leather sneakers', 'a relaxed smile'),
    ('mall', 'mall', 'f', 38, 1.62, 'my', 'casual', 'scarf', 'a Malay woman about 38 out shopping in an upmarket mall, average build, wearing a soft mauve tudung, a loose long-sleeved cream blouse, tailored taupe trousers and beige flat shoes', 'a warm natural smile'),
    ('mall', 'mall', 'm', 55, 1.7, 'cn', 'casual', '', 'a Chinese Singaporean man about 55 out shopping in an upmarket mall, sturdy, short greying hair, wearing a burgundy short-sleeved polo shirt tucked into beige chinos and dark brown loafers', 'a relaxed expression'),
    ('mall', 'mall', 'f', 34, 1.63, 'in', 'casual', 'long', 'an Indian woman about 34 out shopping in an upmarket mall, average build, long wavy black hair behind her shoulders, wearing a short-sleeved deep teal blouse, white wide-leg trousers and tan heeled sandals', 'a warm natural smile'),
    ('dome', 'dome', 'm', 60, 1.68, 'cn', 'senior', '', 'a Chinese man about 60 on holiday visiting a glass conservatory, average build, short grey hair, wearing a light beige short-sleeved shirt under a thin khaki utility vest, dark grey trousers and walking shoes', 'a warm natural smile'),
    ('dome', 'dome', 'f', 28, 1.69, 'visit', 'casual', 'pack', 'an Australian woman about 28 on holiday visiting a glass conservatory, athletic, blonde hair in a ponytail, wearing a plain terracotta t-shirt, khaki shorts, grey sneakers and a small navy backpack on both shoulders', 'a delighted smile'),
    ('dome', 'dome', 'f', 55, 1.57, 'cn', 'casual', '', 'a Chinese woman about 55 on holiday visiting a cool glass conservatory, sturdy, short permed dark hair, wearing a thin coral long-sleeved cardigan over a white top, black cropped trousers and grey walking shoes', 'a warm natural smile'),
    ('dome', 'dome', 'm', 30, 1.75, 'visit', 'casual', 'pack', 'a Japanese man about 30 on holiday visiting a glass conservatory, slim, short black hair, wearing a loose pale blue short-sleeved shirt, beige chino shorts, white sneakers and a black backpack on both shoulders', 'a curious expression'),
]

# People from earlier libraries: archive under sources/, venues, ids.
REUSE = [
    ('it-promenade2/sheets.zip', 'temple', 'prom13 prom22'),
    ('it-promenade2/sheets.zip', 'museum', 'prom10 prom11 prom18 prom24'),
    ('it-promenade2/sheets.zip', 'mall', 'prom14 prom19 prom20 prom23'),
    ('it-promenade2/sheets.zip', 'dome', 'prom12 prom15 prom16 prom21'),
    ('it-commuters/sheets.zip', 'mall', 'com03 com10 com14 com15'),
    ('it-commuters/sheets.zip', 'museum', 'com07 com11 com12 com16 com21'),
    ('it-commuters/sheets.zip', 'temple', 'com20'),
    ('it-commuters/sheets.zip', 'museum mall', 'com19'),
    ('it-nightwalk/sheets.zip', 'temple', 'market00 market01'),
    ('it-nightwalk/sheets.zip', 'mall', 'night01 night06'),
    ('it-nightwalk/sheets.zip', 'dome', 'park00 park01 park02'),
    ('it-pedfit/sheets.tar', 'temple', 'ped03 ped24 ped26'),
    ('it-pedfit/sheets.tar', 'dome', 'ped12 ped35 ped38 ped42'),
    ('it-pedfit/sheets.tar', 'mall museum', 'ped19 ped41'),
    ('it-pedfit2/sheets.tar', 'museum mall', 'busy08 busy11'),
]


def group_of(text):
    for g, k in (('my', 'Malay'), ('in', 'Indian'), ('cn', 'Chinese')):
        if k in text: return g
    return 'visit'


def people():
    out, n = [], {}
    for pre, venues, s, a, h, g, kind, ex, w, f in WHO:
        i = f"in-{pre}{n.get(pre, 0):02d}"; n[pre] = n.get(pre, 0) + 1
        out.append(dict(id=i, file=f'{i}.jpg', sex=s, age=a, senior=kind == 'senior', h=h, group=g, kind=kind, extras=(venues + ' ' + ex).split(),
                        pose='watch', light='day', encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(who=w, face=f), inputs=[]))
    return out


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
            for a, venues, ids in REUSE:
                if a != arc: continue
                for i in ids.split():
                    f = find(t, i + '.jpg')
                    if i in seen or i not in old or not old[i].get('prompt') or not f: continue
                    seen.add(i); shutil.copyfile(f, os.path.join(d, i + '.jpg'))
                    o = old[i]; who = o['prompt'].split('person is ')[-1].split('. Pose')[0]
                    kind = 'staff' if i in ('com19', 'busy08', 'busy11') else 'senior' if o['age'] >= 58 else 'casual'
                    ex = [e for e in o.get('extras', []) if e in ('pack', 'skirt', 'scarf', 'long')] or (['scarf'] if 'tudung' in who else [])
                    P.append(dict(id=i, file=i + '.jpg', sex=o['sex'], age=o['age'], senior=kind == 'senior', h=o['h'], group=o.get('group') or group_of(who), kind=kind,
                                  extras=venues.split() + ex, pose='watch', light='day', encoding='albedo', yaws=o.get('yaws', [0, 45, 90, 135]),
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

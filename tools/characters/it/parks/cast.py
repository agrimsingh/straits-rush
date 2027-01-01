"""The cast of people at leisure in parks by day.

python3 tools/characters/it/parks/cast.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather adds casually dressed people from earlier generated libraries, with their recorded prompts.
"""
import argparse, json, os, tarfile, zipfile

STORE = '.cache/studio'

PROMPT = ('Unretouched full-length photograph arranged as a turnaround sheet: ONE single invented adult shown exactly four times side by side in one row, '
          'in exactly the same frozen pose. The person is {who}. Pose: standing upright and relaxed in a narrow A-pose, both arms hanging straight down and '
          'angled slightly outward so there is a clear gap between each arm and the torso, hands empty and relaxed, feet hip-width apart with a small gap '
          'between the legs, {face}. Views from left to right: 1 straight front view facing the camera; 2 three-quarter front view with the body turned 45 degrees '
          'toward the right side of the image; 3 exact side profile facing the right side of the image; 4 back view seen from behind and slightly to the side, '
          'about 160 degrees. Identical face, clothes, pose, scale and foot level in all four views. The figures fill most of the image height from hair to shoes, '
          'with clear empty gaps between them and nothing cropped. Shot at waist height with a long lens. An ordinary everyday person from a Singapore park, '
          'natural skin texture, real fabric with soft laundering creases, lightly worn shoes. Completely flat, even, shadowless diffuse lighting as under heavy '
          'overcast, for an albedo texture: no sunlight, no directional light, no highlights, no cast shadows, neutral white balance, true muted natural colours, '
          'the same flat lighting in every view. Background is a perfectly flat uniform chroma-key green, no floor, no ground shadow. Adults only. No text, no logos, '
          'no brands, no green clothing, no bags, nothing held in the hands.')

# role, sex, age, height, description, expression
WHO = [
    ('jog', 'm', 27, 1.76, 'a Malay Singaporean man about 27, lean runner build, short black hair, wearing a plain muted orange running singlet, black running shorts and white running shoes', 'a focused calm expression'),
    ('jog', 'f', 26, 1.63, 'a Chinese Singaporean woman about 26, slim athletic build, black hair in a high ponytail, wearing a fitted muted coral running t-shirt, black running shorts and pale grey running shoes', 'a light smile'),
    ('jog', 'm', 41, 1.78, 'a European man about 41, athletic, short brown hair, wearing a plain heather grey running t-shirt, navy running shorts and dark running shoes', 'a focused expression'),
    ('jog', 'f', 34, 1.60, 'a Malay Singaporean woman about 34, athletic, wearing a fitted black sports tudung, a long-sleeved dusty blue running top, loose black track pants and white running shoes', 'a calm expression'),
    ('jog', 'm', 35, 1.74, 'an Indian Singaporean man about 35, athletic, short black hair and stubble, wearing a plain black running t-shirt, mid-grey running shorts and blue running shoes', 'a focused expression'),
    ('jog', 'f', 45, 1.61, 'a Chinese Singaporean woman about 45, average athletic build, short black hair under a white sun visor, wearing a plain lavender running t-shirt, navy capri leggings and grey running shoes', 'a gentle smile'),
    ('jog', 'm', 55, 1.70, 'a Chinese Singaporean man about 55, lean, short greying hair, wearing a plain white running t-shirt, dark red running shorts and black running shoes', 'a calm expression'),
    ('jog', 'f', 29, 1.66, 'an Indian Singaporean woman about 29, slim athletic build, black hair in a braid, wearing a fitted charcoal running tank top, plum running leggings and white running shoes', 'a relaxed expression'),
    ('chi', 'm', 70, 1.68, 'a Chinese Singaporean man about 70, slim, short white hair, wearing a loose white cotton tai chi jacket with a mandarin collar and cloth frog buttons, loose white trousers and black cloth shoes', 'a serene expression'),
    ('chi', 'f', 66, 1.56, 'a Chinese Singaporean woman about 66, average build, short permed grey hair, wearing a loose short-sleeved pale yellow t-shirt, loose black trousers and white sneakers', 'a serene expression'),
    ('chi', 'm', 64, 1.70, 'a Chinese Singaporean man about 64, average build, short grey hair, wearing a loose navy cotton tai chi jacket with a mandarin collar and frog buttons, loose navy trousers and black cloth shoes', 'a calm attentive expression'),
    ('chi', 'f', 72, 1.54, 'a Chinese Singaporean woman about 72, slim, short white hair, wearing a loose muted red cotton tai chi jacket with frog buttons, loose black trousers and black cloth shoes', 'a serene expression'),
    ('chi', 'f', 61, 1.58, 'a Chinese Singaporean woman about 61, heavier build, short black hair, wearing a loose short-sleeved light blue t-shirt, loose grey track pants and dark sneakers', 'a gentle smile'),
    ('chi', 'm', 75, 1.65, 'a Chinese Singaporean man about 75, thin, balding with white hair at the sides, wearing a loose off-white short-sleeved polo shirt, loose charcoal trousers and grey walking shoes', 'a calm expression'),
    ('rest', 'f', 30, 1.62, 'a Chinese Singaporean woman about 30, slim, black hair in a low bun under a woven straw sun hat, wearing a loose short-sleeved white and blue striped linen shirt, beige cotton trousers and tan sandals', 'a warm natural smile'),
    ('rest', 'm', 31, 1.75, 'a Chinese Singaporean man about 31, average build, short black hair, wearing a short-sleeved camp-collar shirt with a muted navy and cream leaf print, beige shorts and white sneakers', 'laughing gently'),
    ('rest', 'f', 25, 1.60, 'an Indian Singaporean woman about 25, average build, black hair in a low ponytail, wearing a fitted rust orange short-sleeved top, light blue jeans and white sneakers', 'smiling'),
    ('rest', 'm', 38, 1.72, 'a Malay Singaporean man about 38, sturdy build, short black hair under a plain navy baseball cap, wearing a plain cream t-shirt, dark grey shorts and black sandals', 'a relaxed smile'),
]

PROPS = ('Overhead flat-lay photograph of picnic items for a texture atlas, arranged in a strict grid of 4 columns and 2 rows with wide empty gaps, each item seen '
         'straight from directly above and fully inside its own cell. Top row, four rectangular picnic blankets laid flat and filling most of their cells: a faded red and '
         'cream gingham cotton blanket; a navy and off-white tartan blanket; a mustard and cream striped woven mat; a dusty blue blanket with a small white floral print. '
         'Bottom row, four round overhead food arrangements: an open cardboard box of assorted buns and curry puffs; a round wooden board with cut watermelon, pineapple '
         'and grapes; a white plate of triangular sandwiches; a round takeaway container of fried noodles. Completely flat, even, shadowless diffuse lighting for an '
         'albedo texture, true muted natural colours. Background is a perfectly flat uniform chroma-key green. No text, no logos, no green items, no shadows.')

# Earlier sheets that suit a park, by role.
REUSE = {
    'sources/it-pedfit': {'jog': 'ped28 ped29', 'chi': 'ped24 ped25 ped26 ped03', 'rest': 'ped01 ped08 ped13 ped14 ped16 ped17 ped19 ped27 ped35 ped38 ped40'},
    'sources/it-pedfit2': {'rest': 'busy13'},
    'sources/it-promenade': {'rest': 'prom01 prom02 prom06 prom09'},
}


def people():
    return [dict(id=f'park{i:02d}', file=f'park{i:02d}.jpg', role=r, sex=s, age=a, senior=a >= 60, h=h, pose='watch', light='day',
                 encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(who=w, face=f), inputs=[]) for i, (r, s, a, h, w, f) in enumerate(WHO)]


def gather(d, chars):
    P = [p for p in json.load(open(os.path.join(d, 'people.json'))) if not p.get('reused')]
    for sub, roles in REUSE.items():
        src = os.path.join(chars, sub)
        want = {i: r for r, ids in roles.items() for i in ids.split()}
        tar = os.path.join(src, 'sheets.tar')
        arc = tarfile.open(tar) if os.path.exists(tar) else zipfile.ZipFile(os.path.join(src, 'sheets.zip'))
        names = {os.path.basename(n): n for n in (arc.getnames() if isinstance(arc, tarfile.TarFile) else arc.namelist())}
        for p in json.load(open(os.path.join(src, 'people.json'))):
            if p['id'] not in want or not p.get('prompt') or p['file'] not in names: continue
            n = names[p['file']]
            data = arc.extractfile(n).read() if isinstance(arc, tarfile.TarFile) else arc.read(n)
            open(os.path.join(d, p['file']), 'wb').write(data)
            P.append(dict(id=p['id'], file=p['file'], role=want[p['id']], sex=p['sex'], age=p['age'], senior=p['age'] >= 60, h=p['h'], pose='watch',
                          light='day', encoding='albedo', yaws=p.get('yaws', [0, 45, 90, 135]), prompt=p['prompt'], inputs=p.get('inputs', []), reused=sub))
    json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
    return P


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--gather', action='store_true')
    a = ap.parse_args(); d = a.dir
    os.makedirs(os.path.join(d, 'prompts'), exist_ok=True)
    P = people()
    json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
    for p in P: open(os.path.join(d, 'prompts', p['id'] + '.txt'), 'w').write(p['prompt'])
    open(os.path.join(d, 'prompts', 'picnic.txt'), 'w').write(PROPS)
    if a.gather: print(len(gather(d, os.environ.get('CHARACTERS') or os.path.join(STORE, 'internal', 'characters'))), 'people')

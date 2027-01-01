"""The daytime pedestrian cast of `pedfit`.

python3 tools/characters/it/pedfit/cast.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather copies the kept sheets from the shared store.
"""
import argparse, json, os, tarfile

STORE = os.environ.get('CHARACTERS', '.cache/studio/internal/characters')

PROMPT = ('Unretouched full-length photograph arranged as a turnaround sheet: ONE single invented adult shown exactly four times side by side in one row, '
          'in exactly the same frozen pose. The person is {person}. Pose: standing upright and relaxed in a narrow A-pose, both arms hanging straight down '
          'and angled slightly outward so there is a clear gap between each arm and the torso, hands empty and relaxed, feet hip-width apart with a small gap '
          'between the legs, neutral expression. Views from left to right: 1 straight front view facing the camera; 2 three-quarter front view with the body '
          'turned 45 degrees toward the right side of the image; 3 exact side profile facing the right side of the image; 4 back view seen from behind and '
          'slightly to the side, about 160 degrees. Identical face, clothes, pose, scale and foot level in all four views. The figures fill most of the image '
          'height from hair to shoes, with clear empty gaps between them and nothing cropped. Shot at waist height with a long lens. An ordinary everyday '
          'person from a Singapore street, natural skin texture, real fabric with soft laundering creases, lightly worn shoes. Completely flat, even, '
          'shadowless diffuse lighting as under heavy overcast, for an albedo texture: no sunlight, no directional light, no highlights, no cast shadows, '
          'neutral white balance, true muted natural colours, the same flat lighting in every view. Background is a perfectly flat uniform chroma-key green, '
          'no floor, no ground shadow. Adults only. No text, no logos, no brands, no green clothing, nothing held in the hands.')

# sex, age, height, group, kind, extras, description
CAST = [
    ('m', 30, 1.73, 'cn', 'office', '', 'a Chinese Singaporean man about 30, slim, short neat black hair, thin dark glasses, wearing a pale blue long-sleeved office shirt with sleeves rolled to the forearm, tucked into charcoal trousers with a black belt, a navy lanyard with a plain white card, black leather shoes'),
    ('f', 25, 1.61, 'in', 'casual', 'long', 'an Indian Singaporean woman about 25, average build, long black hair falling behind her shoulders, wearing a plain off-white cotton t-shirt, mid-blue straight jeans and white sneakers'),
    ('f', 40, 1.58, 'my', 'casual', 'scarf', 'a Malay Singaporean woman about 40, average build, wearing a dusty rose tudung draped over the chest, a loose long-sleeved navy cotton tunic to mid-thigh, black loose trousers and grey sneakers'),
    ('m', 68, 1.66, 'cn', 'senior', '', 'a Chinese Singaporean man about 68, heavier build, thinning grey hair, wearing a loose beige short-sleeved button shirt worn untucked, dark brown trousers and black walking shoes'),
    ('f', 29, 1.62, 'cn', 'office', '', 'a Chinese Singaporean woman about 29, slim, shoulder-length straight black hair, wearing a loose cream short-sleeved blouse tucked into black ankle trousers and black flat shoes'),
    ('m', 38, 1.71, 'cn', 'office', 'pack', 'a Chinese Singaporean man about 38, average build, short black hair, wearing a white long-sleeved office shirt tucked into navy trousers, black shoes, and a slim black backpack worn on both shoulders'),
    ('f', 34, 1.60, 'cn', 'office', 'skirt', 'a Chinese Singaporean woman about 34, average build, black hair in a low bun, wearing a fitted navy knee-length short-sleeved office dress and black low heels'),
    ('m', 45, 1.74, 'in', 'office', '', 'an Indian Singaporean man about 45, sturdy build, short greying black hair and a neat moustache, wearing a light grey long-sleeved office shirt tucked into dark charcoal trousers, brown belt and brown leather shoes'),
    ('f', 27, 1.59, 'my', 'office', 'scarf', 'a Malay Singaporean woman about 27, slim, wearing a taupe tudung, a long-sleeved slate blue blouse, straight black trousers and black flat shoes'),
    ('m', 33, 1.70, 'my', 'office', '', 'a Malay Singaporean man about 33, average build, short black hair and light stubble, wearing a pale grey-blue short-sleeved collared shirt tucked into khaki chinos and dark brown shoes'),
    ('f', 42, 1.58, 'cn', 'office', '', 'a Chinese Singaporean woman about 42, average build, chin-length black bob, glasses, wearing a muted dusty blue short-sleeved blouse, dark grey trousers and beige flat shoes'),
    ('m', 26, 1.76, 'cn', 'office', '', 'a Chinese Singaporean man about 26, slim, medium black hair with a side part, wearing a navy polo shirt tucked into light grey trousers and white leather sneakers'),
    ('m', 24, 1.72, 'cn', 'casual', 'pack', 'a Chinese Singaporean man about 24, slim, textured short black hair, wearing a plain faded black t-shirt, grey knee-length shorts, white sneakers and a charcoal backpack on both shoulders'),
    ('f', 23, 1.60, 'cn', 'casual', 'long', 'a Chinese Singaporean woman about 23, slim, long dark brown hair, wearing a loose white t-shirt, black shorts and black sandals'),
    ('m', 40, 1.70, 'cn', 'casual', '', 'a Chinese Singaporean man about 40, average build, short black hair, glasses, wearing a plain charcoal t-shirt, navy shorts and dark brown sandals'),
    ('f', 36, 1.59, 'cn', 'casual', 'skirt', 'a Chinese Singaporean woman about 36, average build, black hair in a ponytail, wearing a plain black sleeveless knee-length dress and flat tan sandals'),
    ('m', 29, 1.73, 'my', 'casual', '', 'a Malay Singaporean man about 29, athletic, short wavy black hair, wearing a plain heather grey t-shirt, black jogger trousers and black sneakers'),
    ('f', 48, 1.56, 'cn', 'casual', '', 'a Chinese Singaporean woman about 48, average build, short permed black hair, wearing a loose short-sleeved blouse with a small muted blue and white floral print, navy cropped trousers and dark flat shoes'),
    ('m', 52, 1.69, 'cn', 'casual', '', 'a Chinese Singaporean man about 52, stocky, receding short black hair, wearing a faded maroon polo shirt, khaki shorts and grey walking shoes'),
    ('f', 31, 1.63, 'cn', 'casual', '', 'a Chinese Singaporean woman about 31, slim, shoulder-length brown hair, wearing a fitted black t-shirt, loose beige wide-leg trousers and white sneakers'),
    ('m', 35, 1.82, 'visit', 'casual', 'pack', 'a European man about 35, average build, short brown hair and a short beard, wearing a plain slate blue t-shirt, beige shorts, grey sneakers and a dark navy backpack on both shoulders'),
    ('f', 28, 1.68, 'visit', 'casual', 'skirt', 'a European woman about 28, slim, light brown hair in a ponytail, wearing a loose terracotta short-sleeved knee-length linen dress and white sneakers'),
    ('m', 27, 1.77, 'visit', 'casual', '', 'a Korean man about 27, slim, medium black hair with a fringe, wearing an oversized off-white t-shirt, loose black trousers and black sneakers'),
    ('f', 38, 1.60, 'in', 'casual', '', 'an Indian Singaporean woman about 38, average build, black hair in a single braid, wearing a short-sleeved deep plum cotton kurta top with a small pale print reaching mid-thigh, black leggings and flat sandals'),
    ('f', 70, 1.53, 'cn', 'senior', '', 'a Chinese Singaporean woman about 70, slim, short curly grey hair, wearing a loose short-sleeved muted mauve blouse, dark grey loose trousers and black walking shoes'),
    ('m', 72, 1.64, 'cn', 'senior', '', 'a Chinese Singaporean man about 72, thin, short white hair, glasses, wearing a faded light blue short-sleeved shirt tucked into grey trousers and brown sandals'),
    ('f', 66, 1.55, 'cn', 'senior', '', 'a Chinese Singaporean woman about 66, heavier build, short black and grey hair, wearing a loose white t-shirt with thin navy stripes, black cropped trousers and grey sneakers'),
    ('m', 67, 1.66, 'in', 'senior', '', 'an Indian Singaporean man about 67, average build, short grey hair, wearing a cream short-sleeved shirt, dark navy trousers and black sandals'),
    ('m', 32, 1.74, 'cn', 'kit', '', 'a Chinese Singaporean man about 32, athletic, very short black hair, wearing a plain dark blue running t-shirt, black running shorts and grey running shoes'),
    ('f', 30, 1.62, 'cn', 'kit', '', 'a Chinese Singaporean woman about 30, athletic, black hair in a high ponytail, wearing a plain light grey running t-shirt, black running leggings and white running shoes'),
    ('m', 44, 1.68, 'my', 'casual', '', 'a Malay Singaporean man about 44, heavier build, short black hair, wearing a plain dark navy work polo shirt, dark grey work trousers and black work shoes'),
    ('f', 26, 1.61, 'cn', 'casual', 'pack', 'a Chinese Singaporean woman about 26, average build, shoulder-length black hair, wearing a plain muted dusty pink t-shirt, dark blue jeans, white sneakers and a small beige backpack on both shoulders'),
    ('f', 24, 1.62, 'cn', 'casual', 'skirt', 'a Chinese Singaporean woman about 24, slim, black hair in a low ponytail, wearing a plain white fitted t-shirt tucked into a knee-length muted coral A-line skirt and white sneakers'),
    ('f', 33, 1.60, 'cn', 'casual', 'skirt long', 'a Chinese Singaporean woman about 33, average build, long black hair, wearing a loose short-sleeved knee-length dress in muted dusty blue and flat black sandals'),
    ('f', 40, 1.70, 'visit', 'casual', 'skirt', 'a European woman about 40, average build, shoulder-length blonde hair, wearing a sleeveless knee-length navy and white striped cotton dress and tan sandals'),
    ('f', 27, 1.64, 'visit', 'casual', '', 'a Japanese woman about 27, slim, chin-length black bob, wearing a loose short-sleeved beige linen shirt, black wide shorts and black sandals'),
    ('f', 35, 1.66, 'in', 'casual', 'skirt', 'an Indian woman about 35, average build, black hair tied back, wearing a short-sleeved knee-length deep teal-blue cotton dress and flat brown sandals'),
    ('m', 30, 1.75, 'cn', 'casual', '', 'a Chinese Singaporean man about 30, average build, short black hair, wearing a plain white t-shirt, black knee-length shorts and grey sneakers'),
    ('m', 45, 1.80, 'visit', 'casual', '', 'an Australian man about 45, sturdy build, short sandy hair, wearing a short-sleeved oatmeal linen shirt worn untucked, navy shorts and brown leather sandals'),
    ('m', 26, 1.74, 'in', 'casual', 'pack', 'an Indian man about 26, slim, short wavy black hair and a trimmed beard, wearing a plain charcoal t-shirt, khaki chino shorts, white sneakers and a black backpack on both shoulders'),
    ('f', 22, 1.63, 'my', 'casual', 'scarf', 'a Malay Singaporean woman about 22, slim, wearing a cream tudung, an oversized long-sleeved charcoal top, loose mid-blue jeans and white sneakers'),
    ('m', 36, 1.71, 'cn', 'casual', '', 'a Chinese Singaporean man about 36, slim, short side-parted black hair, wearing a short-sleeved muted slate camp-collar shirt, beige chinos and white sneakers'),
    ('f', 29, 1.58, 'visit', 'casual', 'pack', 'a Filipino woman about 29, average build, dark brown hair in a bun, wearing a plain muted mustard t-shirt, dark denim shorts, white sneakers and a small black backpack on both shoulders'),
    ('m', 50, 1.76, 'cn', 'office', '', 'a Chinese Singaporean man about 50, heavier build, short greying hair, glasses, wearing a pale pink long-sleeved office shirt tucked into dark navy trousers and black shoes'),
]

def people():
    out = []
    for i, (sex, age, h, group, kind, ex, d) in enumerate(CAST):
        pid = f'ped{i:02d}'
        out.append(dict(id=pid, file=pid + '.jpg', sex=sex, age=age, senior=kind == 'senior', h=h, group=group, kind=kind, extras=ex.split(),
                        pose='watch', light='day', encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(person=d), inputs=[]))
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--gather', action='store_true'); a = ap.parse_args()
    os.makedirs(os.path.join(a.dir, 'prompts'), exist_ok=True)
    P = people()
    if a.gather:
        with tarfile.open(os.path.join(STORE, 'sources', 'it-pedfit', 'sheets.tar')) as t: t.extractall(a.dir, filter='data')
    for p in P: open(os.path.join(a.dir, 'prompts', p['id'] + '.txt'), 'w').write(p['prompt'])
    json.dump(P, open(os.path.join(a.dir, 'people.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()

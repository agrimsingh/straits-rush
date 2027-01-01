"""Hawkers in aprons for the food carts, the sheets first made for the hawker halls.

python3 tools/characters/it/market/cast.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather copies the kept sheets from the shared store. Shoppers and customers wear the daytime pedestrians' bodies.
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
          'person from a Singapore hawker centre, natural skin texture, real fabric with soft laundering creases, lightly worn shoes. Completely flat, even, '
          'shadowless diffuse lighting as under heavy overcast, for an albedo texture: no sunlight, no directional light, no highlights, no cast shadows, '
          'neutral white balance, true muted natural colours, the same flat lighting in every view. Background is a perfectly flat uniform chroma-key green, '
          'no floor, no ground shadow. Adults only. No text, no logos, no brands, no green clothing, nothing held in the hands.')

# sex, age, height, group, extras, description
HAWKERS = [
    ('m', 58, 1.68, 'cn', '', 'a Chinese Singaporean hawker cook about 58, stocky, short greying hair, wearing a faded white short-sleeved t-shirt under a worn dark navy cotton bib apron tied at the waist and reaching mid-thigh, dark grey trousers and black rubber shoes'),
    ('f', 55, 1.57, 'cn', '', 'a Chinese Singaporean hawker woman about 55, average build, short permed black hair, wearing a muted maroon short-sleeved t-shirt under a worn off-white cotton bib apron tied at the waist and reaching mid-thigh, black cropped trousers and dark flat shoes'),
    ('m', 45, 1.72, 'my', '', 'a Malay Singaporean hawker cook about 45, heavier build, short black hair, wearing a plain black short-sleeved polo shirt under a worn charcoal cotton bib apron tied at the waist and reaching mid-thigh, black trousers and black shoes'),
    ('f', 48, 1.58, 'my', 'scarf', 'a Malay Singaporean hawker woman about 48, average build, wearing a plain dark brown tudung, a long-sleeved beige top under a worn maroon cotton bib apron tied at the waist and reaching mid-thigh, black loose trousers and black shoes'),
    ('m', 40, 1.73, 'in', '', 'an Indian Singaporean hawker cook about 40, average build, short black hair and a moustache, wearing a plain white short-sleeved shirt under a worn mustard-brown cotton bib apron tied at the waist and reaching mid-thigh, dark brown trousers and black shoes'),
    ('m', 65, 1.65, 'cn', '', 'a thin Chinese Singaporean hawker uncle about 65, short white hair, wearing a faded grey short-sleeved t-shirt under a worn off-white cotton bib apron with faint stains, tied at the waist and reaching mid-thigh, dark navy trousers and black sandals'),
    ('f', 38, 1.60, 'cn', '', 'a Chinese hawker stall assistant about 38, slim, black hair in a tight bun, wearing a plain dark red short-sleeved polo shirt under a worn black cotton bib apron tied at the waist and reaching mid-thigh, black trousers and black sneakers'),
    ('m', 32, 1.72, 'cn', '', 'a Chinese Singaporean hawker cook about 32, average build, wearing a plain black cap, a plain heather grey short-sleeved t-shirt under a worn brown canvas bib apron tied at the waist and reaching mid-thigh, dark jeans and black shoes'),
]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--gather', action='store_true'); a = ap.parse_args()
    os.makedirs(os.path.join(a.dir, 'prompts'), exist_ok=True)
    P = []
    for i, (sex, age, h, group, ex, d) in enumerate(HAWKERS):
        pid = f'hawk{i:02d}'
        P.append(dict(id=pid, file=pid + '.jpg', sex=sex, age=age, senior=age >= 60, h=h, group=group, kind='hawker', extras=ex.split(),
                      pose='watch', light='day', encoding='albedo', yaws=[0, 45, 90, 135], prompt=PROMPT.format(person=d), inputs=[]))
        open(os.path.join(a.dir, 'prompts', pid + '.txt'), 'w').write(P[-1]['prompt'])
    if a.gather:
        with tarfile.open(os.path.join(STORE, 'sources', 'it-market', 'hawkers.tar')) as t: t.extractall(a.dir, filter='data')
    json.dump(P, open(os.path.join(a.dir, 'people.json'), 'w'), indent=1)


if __name__ == '__main__': main()

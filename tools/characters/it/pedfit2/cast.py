"""More people for busy places: office workers, staff and smiling visitors.

python3 tools/characters/it/pedfit2/cast.py <dir> [--gather]
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
--gather copies the kept sheets from the shared store. Bake beside the first cast with ../pedfit/bake.py A,B OUT.
"""
import argparse, json, os, sys, tarfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'pedfit'))
sys.dont_write_bytecode = True
import cast as base  # noqa: E402

SMILE = base.PROMPT.replace('neutral expression', 'a warm natural smile')

# sex, age, height, group, kind, extras, smiling, description
CAST = [
    ('f', 28, 1.62, 'cn', 'office', '', 1, 'a Chinese Singaporean woman about 28, slim, black hair in a low ponytail, wearing a sleeveless cream office blouse, high-waisted navy wide-leg trousers, a red lanyard with a plain white card and black flat shoes'),
    ('m', 35, 1.75, 'cn', 'office', '', 0, 'a Chinese Singaporean man about 35, average build, short black hair, wearing a white long-sleeved office shirt with sleeves rolled to the forearm tucked into navy trousers, brown belt and brown leather shoes'),
    ('f', 33, 1.60, 'in', 'office', '', 1, 'an Indian Singaporean woman about 33, average build, shoulder-length wavy black hair, wearing a short-sleeved deep teal office blouse, black tailored trousers and tan flat shoes'),
    ('m', 29, 1.78, 'in', 'office', '', 1, 'an Indian Singaporean man about 29, slim, short black hair and a short beard, wearing a light lavender long-sleeved office shirt tucked into charcoal trousers, a blue lanyard with a plain white card and black shoes'),
    ('f', 45, 1.59, 'cn', 'office', '', 0, 'a Chinese Singaporean woman about 45, average build, short black hair, glasses, wearing a short-sleeved burgundy blouse, dark grey trousers and black low heels'),
    ('m', 40, 1.72, 'my', 'office', '', 1, 'a Malay Singaporean man about 40, sturdy build, short black hair, wearing a pale blue checked long-sleeved office shirt tucked into dark grey trousers and black leather shoes'),
    ('f', 26, 1.64, 'cn', 'office', 'long', 1, 'a Chinese Singaporean woman about 26, slim, long straight dark brown hair behind her shoulders, wearing a fitted light blue short-sleeved shirt tucked into beige ankle trousers and white sneakers'),
    ('m', 31, 1.80, 'visit', 'office', '', 0, 'a European man about 31, average build, short dark blond hair, wearing a navy short-sleeved knit polo tucked into light grey chinos and brown loafers'),
    ('m', 48, 1.70, 'in', 'staff', '', 0, 'an Indian Singaporean man about 48, sturdy build, short black hair and moustache, wearing a plain dark navy short-sleeved uniform shirt with chest pockets and no badges, tucked into black trousers, black belt and black shoes'),
    ('f', 52, 1.56, 'cn', 'staff', '', 0, 'a Chinese Singaporean woman about 52, average build, short black hair, wearing a plain maroon short-sleeved polo work shirt, black trousers and black work shoes'),
    ('m', 38, 1.70, 'my', 'staff', '', 0, 'a Malay Singaporean man about 38, average build, short black hair, wearing a plain slate grey short-sleeved work shirt with no badges, dark charcoal work trousers and black shoes'),
    ('f', 30, 1.60, 'cn', 'staff', '', 1, 'a Chinese Singaporean woman about 30, slim, black hair in a bun, wearing a plain black short-sleeved polo work shirt, black trousers and black shoes'),
    ('m', 27, 1.76, 'visit', 'casual', 'pack', 1, 'a Japanese man about 27, slim, medium black hair, wearing a plain faded coral t-shirt, navy shorts, white sneakers and a grey backpack on both shoulders'),
    ('f', 34, 1.63, 'cn', 'casual', '', 1, 'a Chinese Singaporean woman about 34, average build, black hair in a high ponytail, wearing a loose short-sleeved sky blue linen shirt, white cropped trousers and tan sandals'),
]


def people():
    out = []
    for i, (sex, age, h, group, kind, ex, smile, d) in enumerate(CAST):
        pid = f'busy{i:02d}'
        out.append(dict(id=pid, file=pid + '.jpg', sex=sex, age=age, senior=False, h=h, group=group, kind=kind, extras=ex.split(),
                        pose='watch', light='day', encoding='albedo', yaws=[0, 45, 90, 135], prompt=(SMILE if smile else base.PROMPT).format(person=d), inputs=[]))
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--gather', action='store_true'); a = ap.parse_args()
    os.makedirs(os.path.join(a.dir, 'prompts'), exist_ok=True)
    src = os.path.join(base.STORE, 'sources', 'it-pedfit2')
    if a.gather:
        with tarfile.open(os.path.join(src, 'sheets.tar')) as t: t.extractall(a.dir, filter='data')
        return
    P = people()
    for p in P: open(os.path.join(a.dir, 'prompts', p['id'] + '.txt'), 'w').write(p['prompt'])
    json.dump(P, open(os.path.join(a.dir, 'people.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()

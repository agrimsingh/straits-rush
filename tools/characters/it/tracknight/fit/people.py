"""The casts of the dusk and night trackside crowds.

python3 people.py <street|garden> <dir>
writes <dir>/people.json and <dir>/prompts/<id>.txt. Generate each prompt as a 16:9 image to <dir>/<id>.jpg.
`zone` says where on the route a person is more likely to stand.
"""
import json, os, sys

LIGHT = ('Soft, even, diffuse light from a bright overcast sky, neutral white balance, true muted colours of skin and fabric, '
         'gentle shading only inside the folds of the clothes, no sunlight, no hard shadows, no coloured light, no rim light, '
         'the same soft lighting in every view')

PROMPT = ('Raw, unposed candid street photograph arranged as a turnaround sheet: ONE single invented adult shown four times side by side in one row, '
          'in exactly the same frozen pose. The person is {who}. Pose: {pose}. '
          'Views from left to right: 1 straight front view facing the camera; 2 three-quarter front view with the body turned 45 degrees toward the right side of the image; '
          '3 exact side profile facing the right side of the image; 4 back view seen from behind and slightly to the side, about 160 degrees. '
          'Identical face, clothes, pose, scale and foot level in all four views. Full body from raised hands to shoes, wide empty gaps between the four figures, nothing cropped. '
          'Shot at chest height with a long lens, an ordinary unretouched person caught mid-moment, not posing for the camera, natural skin texture, worn creased fabric. '
          '{light}. Background is a perfectly flat uniform chroma-key green, no floor, no ground shadow. '
          'Adults only. No text, no logos, no brands, no green clothing, no bags.')

# name: (fitter pose, act, wording)
POSE = {
    'rest': ('watch', 'clap', 'a loose contrapposto stance while waiting at a street event: all the weight on the right leg, the right hip pushed out, the left knee bent and the left foot set forward and out, shoulders slouched and uneven, head tilted a little, both arms hanging loose and slightly bent a hand-width away from the body with a clear gap between arms and torso'),
    'wait': ('watch', 'wave', 'a slouching, unposed stance while waiting in a queue: all the weight on the left leg, the left hip pushed out, the right leg relaxed with the knee bent inward, one shoulder lower than the other, chin slightly forward, both arms dangling loosely a hand-width away from the body with a clear gap between arms and torso'),
    'eager': ('watch', 'cheer', 'watching a race go by with excitement: feet shoulder-width apart with the left foot slightly forward, knees soft, the upper body leaning forward a little from the hips, both arms hanging loose with elbows slightly bent a hand-width away from the body with a clear gap between arms and torso, grinning'),
    'easy': ('watch', 'clap', 'standing relaxed with most of the weight on one leg, the other knee slightly bent, shoulders loose, both arms hanging relaxed slightly away from the body with a clear gap between arms and torso'),
    'film': ('film', 'film', 'filming with a black smartphone held sideways in both hands at chin height, arms extended well forward of the face, elbows out from the body, weight on one leg'),
    'clap': ('clap', 'clap', 'clapping in front of the chest with both hands about 15 cm apart, palms facing each other, elbows out from the ribs and hands well forward of the chest, weight on one leg'),
    'wave': ('wave', 'wave', 'waving with the right hand raised high beside the head and well clear of it, palm forward, the left arm hanging down a little away from the body, weight on the left leg'),
    'fist': ('fist', 'fist', 'pumping the right fist up above and outside the right shoulder with the elbow bent, the left arm hanging down a little away from the body, excited face'),
    'cheer': ('cheer', 'cheer', 'cheering with both arms raised above the head, the right arm higher than the left, elbows bent and out to the sides, hands well clear of the head, mouth open'),
}

# sex, age, height, pose, zone, description
STREET = [
    # Office workers on the way home.
    ('m', 32, 1.73, 'rest', 'office', 'a Singaporean Chinese office worker about 32, average build, short neat black hair, wearing a pale blue long-sleeved business shirt with the sleeves rolled to the elbows, a plain dark lanyard with a blank card, charcoal trousers and black leather shoes'),
    ('f', 29, 1.61, 'film', 'office', 'a Singaporean Chinese office worker about 29, slim, shoulder-length dark brown hair, wearing a cream short-sleeved blouse tucked into high-waisted navy wide-leg trousers and black flat shoes'),
    ('m', 41, 1.76, 'wait', 'office', 'an Indian Singaporean office worker about 41, sturdy, short black hair and a trimmed beard, wearing a light grey long-sleeved business shirt with rolled sleeves, dark navy trousers and brown leather shoes'),
    ('f', 35, 1.60, 'clap', 'office', 'a Malay Singaporean office worker about 35, average build, wearing a taupe tudung, a loose long-sleeved dusty blue blouse, black straight trousers and black flat shoes'),
    ('m', 27, 1.71, 'eager', 'office', 'a Singaporean Chinese office worker about 27, slim, glasses, medium black hair, wearing a white short-sleeved office shirt, a plain navy lanyard with a blank card, dark grey slacks and black shoes'),
    ('f', 44, 1.62, 'rest', 'office', 'a Singaporean Chinese office worker about 44, average build, chin-length black bob, wearing a knee-length charcoal short-sleeved shift dress and low black heels'),
    ('m', 50, 1.80, 'wave', 'office', 'a European office worker about 50, heavyset, receding greying brown hair, wearing a pale lavender long-sleeved business shirt with rolled sleeves, beige chinos and brown loafers'),
    ('f', 26, 1.63, 'eager', 'office', 'an Indian Singaporean office worker about 26, slim, long black hair in a low ponytail, wearing a maroon short-sleeved blouse, black tapered trousers and tan flat shoes'),
    # Residents, diners and evening visitors of the shophouse streets.
    ('m', 67, 1.66, 'wait', 'shophouse', 'a Singaporean Chinese man about 67, slim, short white hair, wearing a faded grey-blue short-sleeved polo shirt, loose dark brown trousers and worn black slip-on shoes'),
    ('f', 63, 1.55, 'clap', 'shophouse', 'a Singaporean Chinese woman about 63, sturdy, short permed grey-black hair, wearing a loose short-sleeved deep red blouse with a small cream floral print, black cropped trousers and black flat shoes'),
    ('m', 58, 1.69, 'rest', 'shophouse', 'a Singaporean Chinese man about 58, stocky with a belly, thinning grey hair, wearing a loose off-white short-sleeved cotton shirt with a mandarin collar, dark grey shorts and black sandals'),
    ('f', 70, 1.53, 'rest', 'shophouse', 'a Singaporean Chinese woman about 70, slim, short white hair, glasses, wearing a loose short-sleeved navy top with a small pale pattern, beige cropped trousers and grey walking shoes'),
    ('m', 46, 1.70, 'fist', 'shophouse', 'a Singaporean Chinese man about 46, average build, buzz cut, wearing a plain faded red t-shirt, khaki shorts and dark sneakers'),
    ('f', 38, 1.60, 'wait', 'shophouse', 'a Singaporean Chinese woman about 38, average build, black hair in a low bun, wearing a loose mustard-ochre short-sleeved linen top, dark blue straight jeans and white sneakers'),
    ('m', 36, 1.72, 'film', 'shophouse', 'a Malay Singaporean man about 36, average build, short curly black hair, wearing a short-sleeved indigo and brown batik-print shirt, black chinos and dark loafers'),
    ('f', 31, 1.61, 'eager', 'shophouse', 'a Peranakan Singaporean woman about 31, slim, black hair in a bun, wearing a fitted three-quarter-sleeve dusty pink kebaya blouse with fine embroidery and a narrow ankle-length brown batik sarong skirt with flat sandals'),
    ('m', 24, 1.74, 'cheer', 'shophouse', 'a Singaporean Chinese man about 24, slim, textured black hair, wearing an oversized charcoal t-shirt, loose black shorts and white sneakers'),
    ('f', 23, 1.59, 'wave', 'shophouse', 'a Singaporean Chinese woman about 23, slim, long straight black hair, wearing a fitted brick red t-shirt, light blue wide-leg jeans and white sneakers'),
    ('m', 29, 1.75, 'rest', 'shophouse', 'an Indian Singaporean man about 29, athletic, short wavy black hair, wearing a short-sleeved rust-brown camp-collar shirt, black trousers and white sneakers'),
    ('f', 48, 1.58, 'film', 'shophouse', 'a Malay Singaporean woman about 48, sturdy, wearing a maroon tudung, a loose long-sleeved charcoal tunic to the knees, black loose trousers and grey sneakers'),
    ('m', 34, 1.82, 'clap', 'shophouse', 'an Australian tourist about 34, sturdy, short sandy hair and stubble, wearing a navy t-shirt, khaki shorts and grey sneakers'),
    ('f', 30, 1.66, 'rest', 'shophouse', 'a European tourist about 30, average build, light brown hair in a ponytail, wearing a loose sleeveless terracotta linen top, cream cropped linen trousers and tan sandals'),
    ('m', 39, 1.70, 'wait', 'shophouse', 'a Singaporean Chinese hawker about 39, sturdy, short black hair, wearing a plain dark grey t-shirt, a black waist apron tied over black shorts and black rubber clogs'),
    ('f', 55, 1.60, 'wait', 'shophouse', 'an Indian Singaporean woman about 55, average build, greying black hair in a bun, wearing a knee-length short-sleeved deep plum cotton kurta with a small gold print, black leggings and flat sandals'),
    ('m', 26, 1.72, 'eager', 'shophouse', 'a Korean tourist about 26, slim, medium black hair, wearing a loose black short-sleeved shirt open over a grey t-shirt, beige wide trousers and white sneakers'),
    ('f', 27, 1.62, 'cheer', 'shophouse', 'a Singaporean Chinese woman about 27, athletic, black hair in a high ponytail, wearing a plain heather grey t-shirt, black shorts and dark running shoes'),
    ('m', 36, 1.74, 'easy', 'office', 'a Singaporean Chinese office worker about 36, average build, short black hair, wearing a navy long-sleeved business shirt with rolled sleeves, grey trousers and black leather shoes'),
    ('f', 31, 1.62, 'easy', 'office', 'a Singaporean Chinese office worker about 31, average build, black hair in a ponytail, wearing a black short-sleeved blouse, beige ankle trousers and black flat shoes'),
    ('m', 45, 1.70, 'easy', 'office', 'a Singaporean Chinese office worker about 45, sturdy, greying short hair, glasses, wearing a white long-sleeved business shirt with a loosened dark red tie, black trousers and black shoes'),
    ('f', 38, 1.60, 'easy', 'office', 'a Singaporean Chinese office worker about 38, slim, shoulder-length brown hair, wearing a dusty pink short-sleeved blouse, a knee-length navy pencil skirt and low heels'),
    ('m', 29, 1.72, 'clap', 'office', 'a Malay Singaporean office worker about 29, slim, short black hair, wearing a charcoal short-sleeved polo shirt, khaki chinos and brown shoes'),
    ('f', 52, 1.59, 'easy', 'office', 'an Indian Singaporean office worker about 52, sturdy, black hair in a bun, wearing a long-sleeved deep blue blouse, black trousers and black flat shoes'),
    ('f', 24, 1.75, 'easy', 'office', 'a Singaporean Chinese office worker about 24, slim, medium black hair, wearing a light grey short-sleeved shirt, a plain black lanyard with a blank card, navy trousers and white sneakers'),
    ('m', 40, 1.71, 'easy', 'shophouse', 'a Singaporean Chinese man about 40, average build, short black hair, wearing a plain navy t-shirt, grey shorts and black sandals'),
    ('f', 42, 1.58, 'easy', 'shophouse', 'a Singaporean Chinese woman about 42, sturdy, short black hair, wearing a loose short-sleeved white cotton blouse, dark brown trousers and black sandals'),
]

GARDEN = [
    # Evening visitors of the gardens.
    ('f', 28, 1.62, 'film', 'garden', 'a Singaporean Chinese woman about 28, slim, long dark brown hair, wearing a knee-length sleeveless dusty blue cotton sundress and tan sandals'),
    ('m', 33, 1.73, 'rest', 'garden', 'a Singaporean Chinese man about 33, average build, short side-parted black hair, wearing a loose sand-coloured short-sleeved linen shirt, navy chino shorts and white sneakers'),
    ('f', 35, 1.70, 'wait', 'garden', 'a European tourist about 35, average build, auburn hair in a loose bun, wearing a knee-length short-sleeved terracotta wrap dress and brown sandals'),
    ('m', 42, 1.84, 'film', 'garden', 'a European tourist about 42, sturdy, short brown hair and a beard, wearing a short-sleeved navy camp-collar shirt with a faded cream palm print, khaki shorts and tan walking shoes'),
    ('m', 30, 1.72, 'eager', 'garden', 'a Malay Singaporean man about 30, athletic, short black hair, wearing a plain dark blue running t-shirt, black running shorts and grey running shoes'),
    ('f', 26, 1.61, 'cheer', 'garden', 'a Singaporean Chinese woman about 26, athletic, black hair in a high ponytail, wearing a fitted muted coral running t-shirt, black running leggings and white running shoes'),
    ('f', 40, 1.59, 'clap', 'garden', 'a Malay Singaporean woman about 40, average build, wearing a dusty rose tudung, a loose long-sleeved navy blouse, beige wide trousers and white sneakers'),
    ('m', 37, 1.76, 'wait', 'garden', 'an Indian tourist about 37, average build, short black hair and a moustache, wearing a light blue short-sleeved checked cotton shirt, dark jeans and brown shoes'),
    ('f', 34, 1.62, 'wave', 'garden', 'an Indian tourist about 34, average build, long black hair in a braid, wearing a knee-length short-sleeved ochre cotton kurti with a small maroon print, white leggings and flat sandals'),
    ('m', 61, 1.67, 'rest', 'garden', 'a Singaporean Chinese man about 61, average build, short grey hair, glasses, wearing a burgundy short-sleeved polo shirt, beige trousers and dark walking shoes'),
    ('f', 60, 1.56, 'wait', 'garden', 'a Singaporean Chinese woman about 60, sturdy, short grey permed hair, wearing a loose short-sleeved lavender blouse, charcoal cropped trousers and grey walking shoes'),
    ('m', 25, 1.75, 'fist', 'garden', 'a Singaporean Chinese man about 25, slim, medium black hair with a fringe, wearing an oversized off-white t-shirt, loose charcoal shorts and black sneakers'),
    ('f', 24, 1.63, 'rest', 'garden', 'a Japanese tourist about 24, slim, shoulder-length black hair, wearing a loose cream short-sleeved blouse, a knee-length navy pleated skirt and white sneakers'),
    ('m', 45, 1.71, 'clap', 'garden', 'a Singaporean Chinese man about 45, heavyset, buzz cut, wearing a plain charcoal t-shirt, grey shorts and black sneakers'),
    ('f', 45, 1.60, 'eager', 'garden', 'a Singaporean Chinese woman about 45, average build, chin-length black bob, wearing a loose short-sleeved slate blue linen top, black tapered trousers and tan flat shoes'),
    ('m', 28, 1.78, 'cheer', 'garden', 'an African tourist about 28, athletic, close-cropped hair, wearing a plain rust orange t-shirt, black shorts and white sneakers'),
    ('f', 32, 1.60, 'film', 'garden', 'a Filipino woman about 32, average build, wavy dark brown hair in a ponytail, wearing a plain black t-shirt, mid-blue denim shorts and white sneakers'),
    ('m', 52, 1.70, 'wait', 'garden', 'a Malay Singaporean man about 52, sturdy, short greying hair, wearing a short-sleeved dark brown batik-print shirt, black trousers and dark loafers'),
    ('f', 50, 1.68, 'clap', 'garden', 'an Australian tourist about 50, sturdy, chin-length blonde bob, wearing a loose oatmeal linen shirt, navy linen trousers and brown sandals'),
    ('m', 35, 1.74, 'wave', 'garden', 'a Singaporean Chinese man about 35, average build, short black hair, wearing a short-sleeved faded denim-blue shirt, black chinos and white sneakers'),
    ('f', 29, 1.64, 'eager', 'garden', 'an Indonesian woman about 29, slim, wearing a black tudung, a loose long-sleeved caramel tunic, dark grey trousers and white sneakers'),
    ('m', 64, 1.78, 'rest', 'garden', 'a European tourist about 64, heavyset, balding with white sides, wearing a pale grey short-sleeved linen shirt, navy shorts and brown sandals'),
    ('f', 37, 1.61, 'rest', 'garden', 'a Singaporean Chinese woman about 37, average build, black hair in a low bun, wearing a fitted plum t-shirt, khaki shorts and grey sneakers'),
    ('m', 23, 1.73, 'rest', 'garden', 'an Indian Singaporean man about 23, slim, short curly black hair, wearing a plain maroon t-shirt, beige cargo shorts and black sneakers'),
]


def people(cast):
    out = []
    for i, (sex, age, h, pose, zone, who) in enumerate({'street': STREET, 'garden': GARDEN}[cast]):
        pid = f'{cast}{i:02d}'
        fit, act, words = POSE[pose]
        out.append(dict(id=pid, file=pid + '.jpg', sex=sex, age=age, senior=age >= 58, h=h, pose=fit, act=act, zone=zone, light='dusk',
                        grade='soft', encoding='lit', yaws=[0, 45, 90, 135], prompt=PROMPT.format(who=who, pose=words, light=LIGHT), inputs=[]))
    return out


if __name__ == '__main__':
    cast, d = sys.argv[1:3]
    os.makedirs(os.path.join(d, 'prompts'), exist_ok=True)
    P = people(cast)
    json.dump(P, open(os.path.join(d, 'people.json'), 'w'), indent=1)
    for p in P: open(os.path.join(d, 'prompts', p['id'] + '.txt'), 'w').write(p['prompt'])
    print(len(P), 'jobs in', d)

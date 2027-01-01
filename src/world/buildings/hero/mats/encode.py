"""Encodes the built layers as mipmapped KTX2 arrays and writes mats.json."""
import glob, json, os, subprocess, sys
from common import WORK

BASISU = os.environ.get('BASISU', 'basisu')
COMMON = ['-ktx2', '-tex_array', '-mipmap', '-y_flip', '-no_alpha']
COLOR = ['-srgb', '-mip_srgb']
DATA = ['-linear', '-mip_linear']
UASTC = ['-uastc', '-uastc_level', '1', '-uastc_rdo_l', '3']


def enc(out, name, pattern, flags):
    files = sorted(glob.glob(f'{WORK}/{pattern}'))
    path = f'{out}/{name}.ktx2'
    r = subprocess.run([BASISU, *COMMON, *flags, '-output_file', path, *files], capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stdout[-3000:] + r.stderr)
    print(f'{name}.ktx2  {len(files)} layers  {os.path.getsize(path) / 1e6:.1f} MB', flush=True)


def main(out, only=None):
    os.makedirs(out, exist_ok=True)
    jobs = {
        'albedo': ('layers/*_a.png', COLOR + ['-q', '200']),
        'normal': ('layers/*_n.png', DATA + ['-normal_map', '-mip_renorm', '-q', '220']),
        'orm': ('layers/*_o.png', DATA + UASTC),
        'rooms': ('rooms/*.png', COLOR + ['-mip_clamp', '-q', '220']),
    }
    for name, (pat, flags) in jobs.items():
        if only is None or name in only: enc(out, name, pat, flags)
    j = lambda n: json.load(open(f'{WORK}/{n}.json'))
    man = dict(version=1, textures={n: {'file': n + '.ktx2'} for n in jobs}, materials=j('materials'), rooms=j('rooms'),
               roomBack=.5)
    json.dump(man, open(f'{out}/mats.json', 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:] or None)

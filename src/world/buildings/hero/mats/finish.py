"""High-tier surface finish for the Blender interiors: less mirror gloss, broken-up reflectance and wear where use puts it."""
import os
import fetch

D = os.path.join(fetch.WORK, 'roomassets')


def gloss(rough, metal, coat=0.):
    """Most real finishes are duller than their nominal gloss. Coated (polished stone) floors keep the sheen the photographs show."""
    if coat: return rough
    return rough + (.06 if metal else .1) * max(0, 1 - rough / .6)


def _math(N, L, op, a, b=None, c=None):
    n = N.new('ShaderNodeMath'); n.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: L.new(v, n.inputs[i])
    return n.outputs[0]


def apply(N, L, b, color, rough_out, rough, metal, tex, img):
    """color, rough_out: sockets feeding the BSDF. Adds a world-space field so no two stretches of a surface match."""
    g = N.new('ShaderNodeNewGeometry'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Position'], sep.inputs[0])
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.22, .22, .22); mp.inputs['Rotation'].default_value = (0, 0, .5)
    L.new(g.outputs['Position'], mp.inputs[0])
    f = img(N, f'{D}/field.png', True); f.projection = 'BOX'; f.projection_blend = .3; L.new(mp.outputs[0], f.inputs[0])
    quiet = tex in ('plaster', 'ceiling')
    # reflectance breakup over metres, on top of the scan's own
    sp = .08 if rough < .1 else .5 if rough < .6 else .25
    r = _math(N, L, 'MULTIPLY_ADD', f.outputs[0], sp, -sp / 2)
    L.new(_math(N, L, 'ADD', rough_out, r), b.inputs['Roughness'])
    # faint tone drift, and scuffing in the lowest half metre of walls and furniture
    amp = .1 if quiet else .16 if tex in ('marble', 'marble2', 'wear') else .25
    tone = _math(N, L, 'MULTIPLY_ADD', f.outputs[0], amp, 1 - amp / 2)
    if not metal:
        low = N.new('ShaderNodeMapRange'); low.inputs[1].default_value = .5; low.inputs[2].default_value = .05
        low.inputs[3].default_value = 0; low.inputs[4].default_value = .3 if not quiet else .2
        L.new(sep.outputs[2], low.inputs[0])
        ns = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Normal'], ns.inputs[0])
        upright = _math(N, L, 'LESS_THAN', _math(N, L, 'ABSOLUTE', ns.outputs[2]), .5)
        w = _math(N, L, 'MULTIPLY', _math(N, L, 'MULTIPLY', low.outputs[0], f.outputs[0]), upright)
        tone = _math(N, L, 'SUBTRACT', tone, w)
    vm = N.new('ShaderNodeVectorMath'); vm.operation = 'SCALE'; L.new(color, vm.inputs[0]); L.new(tone, vm.inputs['Scale'])
    L.new(vm.outputs[0], b.inputs['Base Color'])

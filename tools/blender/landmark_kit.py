"""New York's landmarks, the parts of them a footprint cannot say: the Chrysler crown, the Empire State's mast, the
spire on One World Trade, the Woolworth and MetLife Tower tops, the gold and copper pyramids, the music hall's marquee
and blade sign, Grand Central's 42nd Street front, St Patrick's spires and roofs, the Washington Square Arch, the
Oculus and the statue in the harbour.  The massing under each (setbacks, shafts, slabs) is the city's own data,
shaped in tools/build_city.py, which also says where each piece stands (world.json `marks`).

  blender -b -P tools/blender/landmark_kit.py -- assets/models/landmarks.glb [preview_dir] [only=a,b]

Each piece is modelled at its real size, in metres, in a detailed version for near the camera (<name>_hi, drawn
with an ink outline) and a light one with the same silhouette and tones (<name>_lo) for the rest of the island,
since the landmarks are drawn from anywhere.  The pieces are written in three modules beside this script,
lm_tops.py (the tops of the towers), lm_street.py (what stands at street level) and lm_harbour.py (the Oculus and
the statue); each lists its pieces in PIECES = {name: (builder, (hi budget, lo budget))}, the budgets in triangles.
A module that is not there yet is skipped.

Frame: Blender +X is east along the street grid (three.js +x), +Y north, up the island (three.js -z), +Z up.  Each
piece's origin is the point the module's notes give (a roof's centre, a facade's foot), which the game puts where
build_city.py says.  Materials are named tone_<n> and the game inks each tone (src/world/archparts.js): those of
arch_kit.py (0 iron, 3 paper white, 11 steel, 12 glass, 13 a bulb lit at night, 14 brass, 20 a red beacon, 21
copper gone green, 30 the building's wall, 31 its trim, 32 terracotta, 33 roofing) and five of the landmarks' own:
  34 stainless steel   35 gold leaf   36 pale stone (marble, limestone, granite)   37 neon red, lit at night
  38 a window, dark glass by day and lit at night
Everything is lettered generically or not at all: no names, logos or brand shapes.
"""
import importlib
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402
import kitgeo  # noqa: E402
from kitgeo import extent, outward  # noqa: E402

argv = bk.args()
only = {a[5:] for a in argv if a.startswith('only=')}
only = set(','.join(only).split(',')) - {''} if only else None
argv = [a for a in argv if not a.startswith('only=')]
OUT = argv[0] if argv else 'assets/models/landmarks.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
TONES = {0: '#2c3038', 3: '#f1ede2', 11: '#b9bec4', 12: '#bfe3e8', 13: '#ffd36e', 14: '#c9a245', 20: '#e2362b',
         21: '#6db59c', 30: '#9b5a43', 31: '#d8cbb0', 32: '#b4643c', 33: '#4a4a50', 34: '#d9dde2', 35: '#e8c04a',
         36: '#e4ddcc', 37: '#d8232a', 38: '#3a4a58'}
kitgeo.MATS.update({t: bk.material('tone_%d' % t, c) for t, c in TONES.items()})

PIECES, ORDER = {}, []
for mod in ('lm_tops', 'lm_street', 'lm_harbour'):
    try:
        m = importlib.import_module(mod)
    except ModuleNotFoundError as e:
        if e.name != mod:
            raise
        print('(no %s.py yet)' % mod)
        continue
    for name, spec in m.PIECES.items():
        if only is None or name in only:
            PIECES[name] = spec
            ORDER.append((mod, name))

BUILT = {}
for _, name in ORDER:
    fn, _ = PIECES[name]
    hi, lo = fn(True), fn(False)
    if (hi.name, lo.name) != (name + '_hi', name + '_lo'):
        raise RuntimeError('%s built %s and %s' % (name, hi.name, lo.name))
    BUILT[name] = (hi, lo)
KITS = [o for _, n in ORDER for o in BUILT[n]]
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o not in KITS:
        bpy.data.objects.remove(o)
bpy.context.view_layer.update()

over, inside = [], []
fmt = lambda e: '%7.2f %7.2f %7.2f .. %7.2f %7.2f %7.2f' % (*e[0], *e[1])  # noqa: E731
print('\n%-18s %15s %15s   %-52s' % ('piece', 'hi tris/budget', 'lo tris/budget', 'hi min .. max (m)'))
for _, name in ORDER:
    hi, lo = BUILT[name]
    cap = PIECES[name][1]
    n = (bk.tri_count([hi]), bk.tri_count([lo]))
    for lv, cnt, c in (('hi', n[0], cap[0]), ('lo', n[1], cap[1])):
        if cnt > c:
            over.append('%s_%s %d > %d' % (name, lv, cnt, c))
    for o in (hi, lo):
        bad = outward(o)
        if bad:
            inside.append('%s: %d island(s) at %s' % (o.name, len(bad), bad[:4]))
    print('%-18s %7d / %-6d %7d / %-6d  %s' % (name, n[0], cap[0], n[1], cap[1], fmt(extent(hi))))
    print('%-18s %31s  %s' % ('', 'lo', fmt(extent(lo))))
print('total %26d %16d\n' % (sum(bk.tri_count([BUILT[n][0]]) for _, n in ORDER),
                              sum(bk.tri_count([BUILT[n][1]]) for _, n in ORDER)))
for ln in inside:
    print('INWARD?', ln)
if over:
    raise RuntimeError('over the triangle budget: ' + ', '.join(over))

if KITS:
    bk.export_glb(OUT, KITS)

if PREVIEW and KITS:
    import blkit as pv

    os.makedirs(PREVIEW, exist_ok=True)
    for m in kitgeo.MATS.values():  # back faces render red: a face turned the wrong way shows at once
        nt = m.node_tree
        bsdf, out = nt.nodes.get('Principled BSDF'), nt.nodes.get('Material Output')
        geo, lp, mul, em, mix = (nt.nodes.new(t) for t in ('ShaderNodeNewGeometry', 'ShaderNodeLightPath', 'ShaderNodeMath',
                                                           'ShaderNodeEmission', 'ShaderNodeMixShader'))
        mul.operation = 'MULTIPLY'
        em.inputs['Color'].default_value = (1, 0, 0, 1)
        nt.links.new(geo.outputs['Backfacing'], mul.inputs[0])
        nt.links.new(lp.outputs['Is Camera Ray'], mul.inputs[1])
        nt.links.new(mul.outputs[0], mix.inputs[0])
        nt.links.new(bsdf.outputs[0], mix.inputs[1])
        nt.links.new(em.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
    scene = bpy.context.scene

    def shoot(objs, path, view, label, size=420):
        for o in scene.objects:
            if o.type == 'MESH':
                o.hide_render = o not in objs
        pv.studio(objs, backdrop=True)
        pv.camera(view, objs, lens=50)
        pv.render(path, label=label, size=size)
        return path

    pv.setup_render(size=420)
    SW, NE, LOW = (-0.9, -1, 0.45), (0.9, 1, 0.35), (-0.5, -1, 0.05)  # from the south-west above, the north-east, low
    sheets = {}
    for mod, name in ORDER:
        hi, lo = BUILT[name]
        sheets.setdefault(mod, []).extend([
            shoot([hi], '%s/%s_hi_sw.png' % (PREVIEW, name), SW, '%s_hi  %d tris' % (name, bk.tri_count([hi]))),
            shoot([hi], '%s/%s_hi_ne.png' % (PREVIEW, name), NE, '%s_hi  from the north-east' % name),
            shoot([hi], '%s/%s_hi_low.png' % (PREVIEW, name), LOW, '%s_hi  low, from the south' % name),
            shoot([lo], '%s/%s_lo.png' % (PREVIEW, name), SW, '%s_lo  %d tris' % (name, bk.tri_count([lo])))])
    for mod, paths in sheets.items():
        for i in range(0, len(paths), 16):
            pv.sheet(paths[i:i + 16], '%s/sheet_%s_%d.png' % (PREVIEW, mod, i // 16 + 1), cols=4)

# Builds the Muddy Crew characters: one bean-shaped body plus swappable faces and hats. Limbs are drawn in the game.
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, noise
OUT = sys.argv[sys.argv.index('--') + 1]; SHOT = sys.argv[sys.argv.index('--') + 2]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
def hexc(h): h = h.lstrip('#'); return tuple(((int(h[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i+2], 16) > 10 else int(h[i:i+2], 16) / 255 / 12.92 for i in (0, 2, 4)) + (1,)
PAL = dict(skin='#e0a27c', nose='#e58a70', vest='#f26a1b', shirt='#3f5f86', pants='#2c3b4e', refl='#e9ead8', boot='#4a3222', sole='#1c1a19', glove='#d9b25c', hat='#f5b400', hatd='#c98e00', hair='#5b3a22', eye='#ffffff', pupil='#15110f', lens='#9fd3e6', metal='#9aa0a3', straw='#d9b867', cloth='#b8433a', tooth='#fff6e0', brow='#3a2415', mouth='#5a1f1c')
MATS = {}
def mat(n):
    if n not in MATS:
        m = MATS[n] = bpy.data.materials.new(n); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = hexc(PAL[n]); b.inputs['Roughness'].default_value = {'hat': .32, 'eye': .12, 'pupil': .08, 'lens': .08, 'metal': .3, 'boot': .55, 'skin': .55, 'nose': .45}.get(n, .85); b.inputs['Metallic'].default_value = .9 if n == 'metal' else 0
    return MATS[n]
groups = {}
def obj(bm, m, grp, sub=0, smooth=True):
    me = bpy.data.meshes.new(grp); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(grp, me); S.collection.objects.link(o); me.materials.append(mat(m))
    for p in me.polygons: p.use_smooth = smooth
    if sub: o.modifiers.new('s', 'SUBSURF').levels = sub
    groups.setdefault(grp, []).append(o); return o
def ball(m, grp, c, r, seg=20, ring=12, fn=None, cut=None):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=ring, radius=1); r = (r, r, r) if isinstance(r, (int, float)) else r
    if cut is not None: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_inner=True); 
    for v in bm.verts: v.co = Vector((v.co.x * r[0], v.co.y * r[1], v.co.z * r[2])); v.co = (fn(v.co) if fn else v.co) + Vector(c)
    return obj(bm, m, grp)
def lathe(m, grp, prof, c=(0, 0, 0), sc=(1, 1), n=28, fn=None, cap=True):
    bm = bmesh.new(); rings = []
    for r, z in prof: rings.append([bm.verts.new((math.cos(i / n * math.tau) * r * sc[0], math.sin(i / n * math.tau) * r * sc[1], z)) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if cap: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    for v in bm.verts: v.co = (fn(v.co) if fn else v.co) + Vector(c)
    return obj(bm, m, grp)
def tube(m, grp, pts, r, n=8, taper=None):
    bm = bmesh.new(); pts = [Vector(p) for p in pts]; rings = []
    for i, p in enumerate(pts):
        t = (pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized(); a = t.orthogonal().normalized(); b = t.cross(a); q = r * (taper(i / (len(pts) - 1)) if taper else 1); rings.append([bm.verts.new(p + a * math.cos(k / n * math.tau) * q + b * math.sin(k / n * math.tau) * q) for k in range(n)])
    for a, b in zip(rings, rings[1:]):
        # match nearest vertex so tubes do not twist
        s = min(range(n), key=lambda k: (a[0].co - b[k].co).length)
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1 + s) % n], b[(i + s) % n]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); return obj(bm, m, grp)
# The bean: y- is forward in Blender, z up. Radius by height; feet start at 0, bean from .36 to 1.42
PROF = [(.36, .02), (.38, .17), (.43, .262), (.52, .322), (.62, .346), (.72, .345), (.82, .326), (.92, .300), (1.0, .282), (1.08, .274), (1.17, .270), (1.26, .254), (1.33, .218), (1.385, .15), (1.41, .02)]
def rad(z):
    for (a, p), (b, q) in zip(PROF, PROF[1:]):
        if z <= b: return p + (q - p) * (z - a) / (b - a)
    return .02
def bend(v): belly = math.exp(-((v.z - .64) / .2) ** 2) * .07 * max(0, -v.y / .34); return Vector((v.x, v.y * .93 - belly, v.z))
def shell(m, z0, z1, off=0, step=.022, grp='body', open=True, front=None):
    n = max(2, round((z1 - z0) / step)); zs = [z0 + (z1 - z0) * i / n for i in range(n + 1)]; pr = [(rad(z) + off, z) for z in zs]
    if off: pr = [(rad(z0) - .01, z0 + .006)] + pr + [(rad(z1) - .01, z1 - .006)]
    return lathe(m, grp, pr, n=36, fn=bend, cap=False)
shell('pants', .36, .56); shell('shirt', .545, .97, .004); shell('skin', .955, 1.41)
# vest: thicker shell with an open front, reflective bands and a collar
def vest():
    n, zs = 40, [.50 + i * .0235 for i in range(20)]; bm = bmesh.new(); R = []
    for z in zs:
        gap = .20 + .16 * max(0, (z - .74) / .2); row = []
        for i in range(n + 1): a = -math.pi / 2 + gap + (math.tau - 2 * gap) * i / n; row.append(bm.verts.new(bend(Vector((math.cos(a) * (rad(z) + .02), math.sin(a) * (rad(z) + .02), z)))))
        R.append(row)
    for a, b in zip(R, R[1:]):
        for i in range(n): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    o = obj(bm, 'vest', 'vest'); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = .022; m.offset = 1
    for z0 in (.60, .75):
        bm = bmesh.new(); R = []
        for z in (z0, z0 + .045):
            gap = .215 + .16 * max(0, (z - .74) / .2); R.append([bm.verts.new(bend(Vector((math.cos(a) * (rad(z) + .046), math.sin(a) * (rad(z) + .046), z)))) for a in [-math.pi / 2 + gap + (math.tau - 2 * gap) * i / n for i in range(n + 1)]])
        for i in range(n): bm.faces.new((R[0][i], R[0][i + 1], R[1][i + 1], R[1][i]))
        obj(bm, 'refl', 'vest')
vest()
def front(z, x=0, out=0): y = -math.sqrt(max(0, (rad(z) + out) ** 2 - x * x)); return bend(Vector((x, y, z)))
# face shared by everyone: ears, cheeks, eyes that bulge and nearly touch
for s in (-1, 1):
    ball('skin', 'body', (s * .272, .0, 1.12), (.035, .055, .075), 14, 10); ball('nose', 'body', (s * .278, -.012, 1.12), (.022, .032, .045), 10, 8)
    e = front(1.19, s * .068, -.02); ball('eye', 'eyes', e, (.066, .05, .08), 18, 12); p = e + Vector((-s * .008, -.043, -.004)); ball('pupil', 'pupils', p, (.026, .014, .033), 14, 8); ball('eye', 'pupils', p + Vector((.009, -.012, .013)), .007, 8, 6)
tube('mouth', 'mouth', [front(1.0 + .018 * (k / 5) ** 2, k * .018, .003) for k in range(-5, 6)], .009, 6, lambda t: .5 + math.sin(t * math.pi) * .5)
def nose(g, r, m='nose', z=1.105): p = front(z, 0, .045); ball(m, g, p, (r[0], r[1], r[2]), 18, 12)
def brows(g, m, th=.02, ang=.2, z=1.292):
    for s in (-1, 1): tube(m, g, [front(z - ang * (abs(k) - .5) * .06, s * (.022 + .1 * k), .012) for k in (0, .33, .66, 1)], th, 7, lambda t: .6 + math.sin(t * math.pi) * .6)
def fuzz(m, g, c, r, amp=.12, seed=0, fn=None, seg=26, ring=16):
    def f(v):
        d = v.normalized(); k = 1 + amp * noise.noise(d * 3.2 + Vector((seed, 0, 0))) + amp * .5 * math.sin(d.x * 23 + d.z * 3) * (1 - abs(d.z)); w = v * k; return fn(w) if fn else w
    return ball(m, g, c, r, seg, ring, f)
# --- faces ---
nose('f_walrus', (.075, .07, .062)); brows('f_walrus', 'hair', .026, -.3)
for s in (-1, 1): tube('hair', 'f_walrus', [front(1.052, s * .01, .035), front(1.045, s * .07, .05), front(1.01, s * .135, .045), front(.95, s * .175, .04), front(.905, s * .175, .035)], .052, 10, lambda t: 1.0 - t * .72)
nose('f_goggles', (.048, .055, .046)); brows('f_goggles', 'brow', .014, .35)
ball('hair', 'f_goggles', (0, .275, 1.24), (.09, .08, .09), 16, 10); tube('hair', 'f_goggles', [(0, .30, 1.26), (0, .40, 1.27), (.02, .45, 1.17), (.03, .43, 1.02), (.01, .46, .92)], .062, 10, lambda t: .7 + math.sin(t * 2.6) * .55 if t < .95 else .1)
nose('f_beard', (.06, .062, .056)); brows('f_beard', 'hair', .024, .15)
fuzz('hair', 'f_beard', (0, -.17, .965), (.235, .15, .185), .13, 2, lambda v: Vector((v.x * (1 - max(0, -v.z) * 1.6), v.y - max(0, -v.z) * .25, v.z)))
nose('f_buck', (.036, .10, .034)); brows('f_buck', 'brow', .013, .5)
for s in (-1, 1): o = ball('tooth', 'f_buck', front(.975, s * .021, .016), (.02, .012, .032), 10, 8)
def specs(g, r=.082, m='metal'):
    for s in (-1, 1): c = front(1.19, s * .083, .055); tube(m, g, [c + Vector((math.cos(a) * r, 0, math.sin(a) * r)) for a in [i / 20 * math.tau for i in range(21)]], .009, 6); tube(m, g, [c + Vector((s * r, 0, 0)), Vector((s * .27, -.10, 1.2)), Vector((s * .285, .02, 1.18))], .008, 6)
specs('f_buck', .08, 'pupil')
nose('f_granny', (.05, .055, .045)); brows('f_granny', 'hair', .012, .3); specs('f_granny')
fuzz('hair', 'f_granny', (0, .06, 1.30), (.285, .26, .17), .10, 5); fuzz('hair', 'f_granny', (0, .12, 1.52), (.12, .12, .105), .14, 6)
nose('f_grump', (.055, .10, .085), z=1.09); brows('f_grump', 'hair', .03, -.7)
for s in (-1, 1): fuzz('hair', 'f_grump', (s * .255, .06, 1.17), (.055, .13, .085), .16, 7 + s)
nose('f_lady', (.042, .05, .04)); brows('f_lady', 'brow', .012, .4)
fuzz('hair', 'f_lady', (0, .07, 1.27), (.30, .275, .22), .07, 11); 
for s in (-1, 1): fuzz('hair', 'f_lady', (s * .27, .03, 1.06), (.07, .12, .15), .08, 12 + s)
nose('f_kid', (.034, .038, .032)); brows('f_kid', 'brow', .012, .5); fuzz('hair', 'f_kid', (0, .05, 1.34), (.255, .24, .13), .16, 15); tube('hair', 'f_kid', [(0, 0, 1.42), (.02, -.02, 1.52), (.07, -.03, 1.55)], .03, 7, lambda t: 1 - t * .85)
for s in (-1, 1):
    for k in range(3): ball('nose', 'f_kid', front(1.10 + (k % 2) * .018, s * (.10 + k * .024), .002), (.008, .004, .008), 6, 4)
# --- hats --- (origin stays at the body origin, so they line up)
TOP = 1.29
def hard(g, m='hat', md='hatd'):
    ball(m, g, (0, .005, TOP), (.292, .30, .215), 28, 14, cut=0); lathe(m, g, [(.285, 0), (.318, .0), (.322, .012), (.29, .03)], (0, .005, TOP - .004), n=30, cap=False)
    def peak(v): return Vector((v.x, v.y, v.z + .02 * (v.y + .3)))
    ball(m, g, (0, -.235, TOP + .004), (.20, .155, .014), 20, 8, peak)
    for x in (-.085, 0, .085): tube(md if x == 0 else m, g, [(x, .30 * math.cos(a) * -1 * math.sqrt(max(0, 1 - (x / .292) ** 2)), TOP + .222 * math.sin(a) * math.sqrt(max(0, 1 - (x / .292) ** 2)) + .004) for a in [math.pi * (.08 + .84 * i / 14) for i in range(15)]], .02, 8, lambda t: .5 + math.sin(t * math.pi) * .6)
hard('h_hard')
ball('metal', 'h_goggles', (0, -.31, 1.40), (.02, .02, .02), 8, 6)
for s in (-1, 1): c = Vector((s * .082, -.292, 1.385)); lathe('pupil', 'h_goggles', [(.05, 0), (.074, 0), (.074, .05), (.055, .055)], (0, 0, 0), n=20, cap=False, fn=lambda v, c=c: Vector((v.x, -v.z, v.y)) + c); ball('lens', 'h_goggles', c + Vector((0, -.035, 0)), (.057, .014, .057), 16, 8)
tube('cloth', 'h_goggles', [(math.cos(a) * .315, math.sin(a) * .315, 1.385) for a in [-1.2 + i / 24 * (math.pi + 2.4) for i in range(25)]], .018, 6)
ball('cloth', 'h_cap', (0, .0, 1.285), (.275, .28, .17), 26, 12, cut=0); ball('cloth', 'h_cap', (0, -.27, 1.295), (.17, .15, .016), 18, 8); ball('cloth', 'h_cap', (0, 0, 1.455), .018, 8, 6)
def straw(v): r = math.hypot(v.x, v.y); return Vector((v.x, v.y, v.z + .03 * math.sin(math.atan2(v.y, v.x) * 2 + .6) * max(0, r - .28) / .2 - .10 * max(0, r - .3)))
lathe('straw', 'h_straw', [(.27, 0), (.36, -.004), (.46, -.004), (.52, 0), (.52, .014), (.42, .014), (.30, .016), (.262, .05), (.235, .16), (.17, .205), (.02, .21)], (0, 0, 1.31), n=36, fn=straw, cap=False); lathe('cloth', 'h_straw', [(.272, .02), (.283, .025), (.273, .07), (.262, .07)], (0, 0, 1.31), n=30, cap=False)
ball('cloth', 'h_beanie', (0, .02, 1.27), (.272, .275, .235), 26, 14, cut=0); lathe('shirt', 'h_beanie', [(.262, 0), (.292, .0), (.298, .035), (.292, .07), (.262, .07)], (0, .015, 1.245), n=30, cap=False); fuzz('refl', 'h_beanie', (0, .02, 1.53), .062, .2, 21, seg=16, ring=10)
# --- hands and feet: the game moves these; origin at the wrist / ankle ---
def boot():
    g = 'boot'; lathe('boot', g, [(.075, .12), (.092, .115), (.094, .02), (.088, -.05)], n=18, cap=False); ball('boot', g, (0, -.075, -.045), (.10, .165, .075), 20, 12, lambda v: Vector((v.x * (1 + .15 * max(0, -v.y * 6)), v.y, max(-.045, v.z)))); ball('sole', g, (0, -.075, -.095), (.108, .178, .03), 20, 8, lambda v: Vector((v.x * (1 + .12 * max(0, -v.y * 6)), v.y, max(-.02, v.z)))); lathe('refl', g, [(.094, .09), (.100, .095), (.100, .12), (.075, .125)], n=18, cap=False)
boot()
def glove():
    g = 'glove'; lathe('glove', g, [(.045, .03), (.068, .035), (.074, .0), (.06, -.035)], n=16, cap=False); ball('glove', g, (0, 0, -.085), (.062, .078, .075), 16, 12)
    for k in range(3): tube('glove', g, [(0, -.048 + k * .046, -.12), (0, -.052 + k * .05, -.165), (.022, -.05 + k * .048, -.20)], .029, 8, lambda t: 1.05 - .3 * t * t)
    tube('glove', g, [(0, -.055, -.06), (.01, -.105, -.085), (.02, -.115, -.13)], .028, 8, lambda t: 1.1 - .3 * t * t)
glove()
tris = {}
for g, obs in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True); bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); o = bpy.context.active_object; o.name = g; groups[g] = o; o.data.calc_loop_triangles(); tris[g] = len(o.data.loop_triangles)
print('TRIS', tris, sum(tris.values()))
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_animations=False, export_texcoords=False)
# --- line-up render for checking the design ---
LOOK = [('f_walrus', 'h_hard', 'vest'), ('f_goggles', 'h_hard', 'vest', 'h_goggles'), ('f_beard', 'h_beanie', 'vest'), ('f_buck', 'h_hard', 'vest'), ('f_granny',), ('f_grump', 'h_cap'), ('f_kid',), ('f_lady', 'h_straw')]
for g in groups.values(): g.hide_render = True
def dup(n, off, extra=(0, 0, 0), rot=0): o = groups[n].copy(); S.collection.objects.link(o); o.hide_render = False; o.location = Vector(off) + Vector(extra); o.rotation_euler.y = rot; return o
for i, L in enumerate(LOOK):
    off = ((i - 3.5) * .98, 0, 0)
    for n in ('body', 'eyes', 'pupils', 'mouth') + L: dup(n, off)
    for s in (-1, 1): dup('boot', off, (s * .13, 0, .115)); a = Vector((s * .30, -.01, .86)); b = Vector((s * .47, -.05, .60)); dup('glove', off, b, 0).scale.x = -s; mid = Vector((s * .47, .02, .76)); o = tube('shirt', 'x', [a.lerp(mid, t).lerp(mid.lerp(b, t), t) + Vector(off) for t in [k / 8 for k in range(9)]], .058, 10); q = tube('pants', 'x', [Vector((s * .12, 0, .46)) + Vector(off), Vector((s * .13, 0, .2)) + Vector(off)], .078, 10)
bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20); fl = obj(bm, 'metal', 'floor'); fl.data.materials[0] = bpy.data.materials.new('f'); fl.data.materials[0].diffuse_color = (.3, .32, .3, 1)
W = S.world = bpy.data.worlds.new('w'); W.use_nodes = True; next(n for n in W.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (.55, .65, .75, 1)
L = bpy.data.lights.new('s', 'SUN'); L.energy = 3.2; L.angle = .1; lo = bpy.data.objects.new('s', L); lo.rotation_euler = (.75, .15, .5); S.collection.objects.link(lo)
c = bpy.data.cameras.new('c'); c.lens = 62; co = bpy.data.objects.new('c', c); co.location = (0, -13.6, 2.0); co.rotation_euler = (math.radians(85.4), 0, 0); S.collection.objects.link(co); S.camera = co
try: S.render.engine = 'BLENDER_EEVEE'
except TypeError: S.render.engine = 'BLENDER_EEVEE_NEXT'
S.view_settings.view_transform = 'Standard'; S.render.resolution_x, S.render.resolution_y = 1600, 520; S.render.filepath = SHOT; bpy.ops.render.render(write_still=True)

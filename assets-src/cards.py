# blender -b -P cards.py -- fir_tree_01 NurbsPath.006   -> <name>_tree.png, <name>_branch.png (flat albedo, alpha)
import bpy, sys, os, math
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); name, mesh = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{D}/{name}/{name}.gltf')
keep = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.name == mesh][0]
for o in list(bpy.data.objects):
    if o is not keep: bpy.data.objects.remove(o)
keep.parent = None; keep.location = (0, 0, 0); bpy.context.view_layer.update()
for m in bpy.data.materials: # albedo only
    nt = m.node_tree; img = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and 'diff' in n.image.name), None)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); e = nt.nodes.new('ShaderNodeEmission')
    if img: nt.links.new(img.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], out.inputs[0])
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.cycles.use_denoising = False
s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.render.image_settings.color_mode = 'RGBA'
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam; cam.data.type = 'ORTHO'
me = keep.data; co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
co = co @ np.array(keep.matrix_world.to_3x3()).T + np.array(keep.matrix_world.translation)
lo, hi = co.min(0), co.max(0); print('BOUNDS', lo, hi)
def shot(loc, rot, scale, w, h, f):
    cam.location = loc; cam.rotation_euler = rot; cam.data.ortho_scale = scale; s.render.resolution_x, s.render.resolution_y = w, h
    s.render.filepath = f'{D}/{name}_{f}.png'; bpy.ops.render.render(write_still=True)
H = hi[2] - lo[2]; shot((0, -50, (lo[2] + hi[2]) / 2), (math.pi / 2, 0, 0), H * 1.02, 512, 1024, 'tree')
# one branch: keep faces in a thin angular wedge at mid height, seen from above
keep.data.transform(keep.matrix_world); keep.matrix_world.identity(); import bmesh
n = len(me.polygons); c = np.empty(n * 3, 'f'); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3); c = (c - np.array([0, 0, 0]))
r = np.hypot(c[:, 0], c[:, 1]); a = np.arctan2(c[:, 1], c[:, 0]); best = None
for z0 in np.linspace(.25, .6, 8):
    for t in np.linspace(-math.pi, math.pi, 25)[:-1]:
        d = np.abs((a - t + math.pi) % (2 * math.pi) - math.pi); k = (d < .32) & (c[:, 2] > lo[2] + H * z0) & (c[:, 2] < lo[2] + H * (z0 + .07)) & (r > .12)
        sc = k.sum() * (r[k].max() if k.any() else 0)
        if best is None or sc > best[0]: best = (sc, t, k)
_, t, k = best; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(~k)[0]], context='FACES'); bm.to_mesh(me)
R = r[k].max(); print('BRANCH', R, k.sum()); shot((math.cos(t) * R / 2, math.sin(t) * R / 2, 60), (0, 0, t), R * 1.05, 1024, 768, 'branch')

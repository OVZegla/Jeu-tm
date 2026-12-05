"""Blender (bpy) : réduit les modèles Poly Haven (décimation, textures 256-1024 px) et exporte des GLB légers
dans assets_build/models/. Usage : python tools/process_models.py [noms...]"""
import bpy, os, sys, math
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'assets_src', 'models'); OUT = os.path.join(ROOT, 'assets_build', 'models'); os.makedirs(OUT, exist_ok=True)
# name: (source, object filter, target triangles per object, texture size, join objects, keep alpha)
JOBS = {
    'rocks_a': ('rock_moss_set_01', lambda n: True, 900, 1024, False),
    'rocks_b': ('rock_moss_set_02', lambda n: True, 500, 512, False),
    'fern': ('fern_02', lambda n: True, 500, 512, False),
    'stump': ('tree_stump_01', lambda n: True, 900, 512, False),
    'deadtrunk': ('dead_tree_trunk', lambda n: True, 700, 512, False),
    'shrub': ('shrub_04', lambda n: True, 900, 512, False),
    'pole': ('modular_electricity_poles', lambda n: n.startswith('preset_03_') and not any(w in n for w in ('bolt', 'nail', 'ring')), 0, 512, True),
    'barrier': ('concrete_road_barrier', lambda n: True, 500, 512, False),
    'streetlamp': ('street_lamp_01', lambda n: True, 1500, 512, True),
    'toolcart': ('tool_cart', lambda n: True, 2500, 512, True),
    'storagecart': ('industrial_storage_cart', lambda n: True, 2000, 512, True),
    'tyre': ('old_tyre', lambda n: True, 0, 512, True),
    'pump': ('tire_pump', lambda n: True, 2000, 512, True),
    'hanglamp': ('hanging_industrial_lamp', lambda n: True, 1500, 512, True),
    'extinguisher': ('korean_fire_extinguisher_01', lambda n: True, 1200, 256, True),
    'box': ('cardboard_box_01', lambda n: True, 600, 512, True),
    'coveredcar': ('covered_car', lambda n: True, 0, 512, True),
    'wetsign': ('WetFloorSign_01', lambda n: True, 0, 256, True),
    'walllamp': ('industrial_wall_lamp', lambda n: True, 0, 256, True),
}
# per-object budget for the pole: decimate each piece proportionally to reach ~2200 triangles
POLE_BUDGET = 2200

def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)

def run(name):
    src, flt, target, tex, join = JOBS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, src, f'{src}_1k.gltf'))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in meshes:
        if not flt(o.name): bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    total = sum(tri_count(o) for o in meshes)
    for o in meshes:
        t = tri_count(o)
        if name == 'pole': goal = POLE_BUDGET * t / total
        elif join: goal = target * t / total if target else t
        else: goal = target or t
        if goal < t * 0.95:
            m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = max(0.004, goal / t); m.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='dec')
    if name == 'pole':  # recentre at the base of the pole
        pole = next(o for o in meshes if o.name.endswith('_pole')); ox, oy = pole.location.x, pole.location.y
        for o in meshes: o.location.x -= ox; o.location.y -= oy
    if not join:  # each object centred on its own base, laid out in a row (the game reads nodes by name)
        for o in meshes:
            bb = [o.matrix_world @ __import__('mathutils').Vector(c) for c in o.bound_box]
            cx = sum(p.x for p in bb) / 8; cy = sum(p.y for p in bb) / 8; mz = min(p.z for p in bb)
            o.location.x -= cx; o.location.y -= cy; o.location.z -= mz
    for img in bpy.data.images:
        if img.size[0] > tex: img.scale(tex, tex * img.size[1] // img.size[0])
    out = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=82,
                              export_apply=True, export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False)
    after = sum(tri_count(o) for o in bpy.context.scene.objects if o.type == 'MESH')
    print(f'{name}: {total} -> {after} tris, {os.path.getsize(out)//1024} KiB', flush=True)

for n in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else JOBS): run(n)

# foliage: put the separate Poly Haven alpha maps into the exported base colour (see tools/patch_alpha.py)
import subprocess
for name, alpha in (('fern', 'alpha/fern_02_alpha_1k.png'), ('shrub', 'alpha/shrub_04_alpha_1k.png')):
    g = os.path.join(OUT, name + '.glb'); a = os.path.join(ROOT, 'assets_src', alpha)
    if os.path.exists(g) and os.path.exists(a): subprocess.run([sys.executable, '-I', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'patch_alpha.py'), g, a], check=True)

"""Blender (bpy) : rend des imposteurs (albédo + normales espace caméra + alpha) des arbres Poly Haven
fir_sapling_medium (a, b, c) sous 8 azimuts, et des touffes d'herbe grass_medium_01 pour des cartes.
Sortie : assets_build/impostor/*.png  (frames individuelles, assemblées ensuite par pack_assets.py)."""
import bpy, math, os, sys, json
from mathutils import Vector
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'assets_src', 'models'); OUT = os.path.join(ROOT, 'assets_build', 'impostor'); os.makedirs(OUT, exist_ok=True)
N_VIEWS = 8
ALPHA = {'grass_medium_01': os.path.join(SRC, 'grass_medium_01', 'textures', 'grass_medium_01_alpha_1k.png'),
         'fir_sapling_medium_twigs': os.path.join(SRC, 'fir_sapling_medium', 'textures', 'fir_sapling_medium_twigs_alpha_1k.png')}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 12
    sc.cycles.use_denoising = False; sc.render.film_transparent = True; sc.cycles.max_bounces = 1
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filter_size = 1.2
    return sc

def emission_rewire(mode):
    """mode 'albedo': emission = base colour * (0.35 + 0.65*AO);  mode 'normal': emission = camera-space normal*0.5+0.5"""
    for mat in bpy.data.materials:
        if not mat.use_nodes: continue
        nt = mat.node_tree; bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not bsdf or not out: continue
        em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 1.0
        if mode == 'albedo':
            bc = bsdf.inputs['Base Color']; src = bc.links[0].from_socket if bc.links else None
            ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.6; ao.samples = 8
            mix = nt.nodes.new('ShaderNodeMath'); mix.operation = 'MULTIPLY_ADD'; mix.inputs[1].default_value = 0.6; mix.inputs[2].default_value = 0.4
            nt.links.new(ao.outputs['AO'], mix.inputs[0])
            mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
            if src: nt.links.new(src, mul.inputs['A'])
            else: mul.inputs['A'].default_value = bc.default_value
            # AO as a grey colour
            comb = nt.nodes.new('ShaderNodeCombineColor'); [nt.links.new(mix.outputs[0], comb.inputs[i]) for i in range(3)]
            nt.links.new(comb.outputs[0], mul.inputs['B']); nt.links.new(mul.outputs['Result'], em.inputs['Color'])
        else:
            nin = bsdf.inputs['Normal']; nsrc = nin.links[0].from_socket if nin.links else None
            if nsrc is None:
                geo = nt.nodes.new('ShaderNodeNewGeometry'); nsrc = geo.outputs['Normal']
            vt = nt.nodes.new('ShaderNodeVectorTransform'); vt.vector_type = 'NORMAL'; vt.convert_from = 'WORLD'; vt.convert_to = 'CAMERA'
            nt.links.new(nsrc, vt.inputs['Vector'])
            # Blender camera space: x right, y up, -z forward => normal facing camera has +z. Back faces: flip toward camera
            geo2 = nt.nodes.new('ShaderNodeNewGeometry')
            flip = nt.nodes.new('ShaderNodeMath'); flip.operation = 'MULTIPLY_ADD'; flip.inputs[1].default_value = -2.0; flip.inputs[2].default_value = 1.0
            nt.links.new(geo2.outputs['Backfacing'], flip.inputs[0])
            sc = nt.nodes.new('ShaderNodeVectorMath'); sc.operation = 'SCALE'; nt.links.new(vt.outputs[0], sc.inputs[0]); nt.links.new(flip.outputs[0], sc.inputs['Scale'])
            m = nt.nodes.new('ShaderNodeVectorMath'); m.operation = 'MULTIPLY_ADD'; nt.links.new(sc.outputs[0], m.inputs[0])
            m.inputs[1].default_value = (0.5, 0.5, 0.5); m.inputs[2].default_value = (0.5, 0.5, 0.5)
            nt.links.new(m.outputs[0], em.inputs['Color'])
        for l in list(out.inputs['Surface'].links): nt.links.remove(l)
        final = em.outputs[0]
        ap = ALPHA.get(mat.name)
        if ap:  # cut-out from the separate Poly Haven alpha map, same UV chain as the base colour
            bc = bsdf.inputs['Base Color']; tex = bc.links[0].from_node if bc.links else None
            at = nt.nodes.new('ShaderNodeTexImage'); at.image = bpy.data.images.load(ap); at.image.colorspace_settings.name = 'Non-Color'
            if tex and tex.inputs['Vector'].links: nt.links.new(tex.inputs['Vector'].links[0].from_socket, at.inputs['Vector'])
            tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
            gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
            nt.links.new(at.outputs['Color'], gt.inputs[0]); nt.links.new(gt.outputs[0], mx.inputs[0])
            nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); final = mx.outputs[0]
        nt.links.new(final, out.inputs['Surface'])

def setup_view(sc, mode):
    sc.view_settings.view_transform = 'Standard' if mode == 'albedo' else 'Raw'
    sc.view_settings.look = 'None'; sc.view_settings.exposure = 0; sc.view_settings.gamma = 1
    w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
    bg = w.node_tree.nodes.get('Background'); bg.inputs['Strength'].default_value = 0.0

def bounds(objs):
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi

def radius_xy(objs, cx, cy):
    r = 0
    for o in objs:
        mw = o.matrix_world
        for v in list(o.data.vertices)[::7]:
            p = mw @ v.co; r = max(r, math.hypot(p.x - cx, p.y - cy))
    return r

def render_object_views(sc, objs, name, res_w, res_h, views, meta):
    lo, hi = bounds(objs); cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
    r = radius_xy(objs, cx, cy); h = hi.z - lo.z
    # frame : width = 2r, height = h (+2 %), aspect res_w/res_h
    aspect = res_w / res_h; fw = max(2 * r, h * aspect) * 1.02; fh = fw / aspect
    piv = bpy.data.objects.new(name + '_pivot', None); sc.collection.objects.link(piv); piv.location = (cx, cy, lo.z); bpy.context.view_layer.update()
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = piv; o.matrix_world = mw
    cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = max(fw, fh)
    cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (cx, cy - 50, lo.z + fh / 2 - fh * 0.01); cam.rotation_euler = (math.pi / 2, 0, 0)
    cam_d.clip_end = 200
    sc.render.resolution_x, sc.render.resolution_y = res_w, res_h
    meta[name] = {'width': fw, 'height': fh, 'base': fh * 0.01, 'views': views}
    return piv

def bake_set(gltf, pick, prefix, res_w, res_h, views, meta, merge=None):
    for mode in ('albedo', 'normal'):
        sc = reset(); bpy.ops.import_scene.gltf(filepath=gltf); setup_view(sc, mode); emission_rewire(mode)
        meshes = [o for o in sc.objects if o.type == 'MESH']
        groups = merge(meshes) if merge else {o.name: [o] for o in meshes if pick(o.name)}
        for gname, objs in groups.items():
            others = [o for o in meshes if o not in objs]
            for o in others: o.hide_render = True
            for o in objs: o.hide_render = False
            key = prefix + gname
            piv = render_object_views(sc, objs, key, res_w, res_h, views, meta)
            for k in range(views):
                piv.rotation_euler = (0, 0, -2 * math.pi * k / views)
                sc.render.filepath = os.path.join(OUT, f'{key}_{mode}_{k}.png'); bpy.ops.render.render(write_still=True)
            print('baked', key, mode, flush=True)
            for o in objs:
                mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
            bpy.data.objects.remove(sc.camera); bpy.data.objects.remove(piv)

meta = {}
mf = os.path.join(OUT, 'meta.json')
if os.path.exists(mf): meta = json.load(open(mf))
what = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['trees', 'grass']
if 'trees' in what:
    bake_set(os.path.join(SRC, 'fir_sapling_medium', 'fir_sapling_medium_1k.gltf'), lambda n: 'LOD0' in n, 'fir_', 256 * 2, 512 * 2, N_VIEWS, meta,
             merge=lambda ms: {k: [o for o in ms if f'_{k}_LOD0' in o.name] for k in 'abc'})
if 'grass' in what:
    def grass_groups(ms):
        by = {o.name.replace('grass_medium_01_', '').replace('_LOD0', ''): o for o in ms}
        return {'g0': [by[k] for k in ('tall_a', 'mid_a', 'small_a') if k in by], 'g1': [by[k] for k in ('large_a', 'tall_b') if k in by],
                'g2': [by[k] for k in ('mid_b', 'tall_c', 'small_b') if k in by], 'g3': [by[k] for k in ('large_b', 'mid_c', 'tiny_c') if k in by]}
    def grass_merge(ms):
        g = grass_groups(ms)
        for gi, (k, objs) in enumerate(g.items()):  # cluster each group around the origin side by side
            for j, o in enumerate(objs): o.location = (j * 0.09 - 0.09, (j % 2) * 0.05, 0)
        bpy.context.view_layer.update()
        return g
    bake_set(os.path.join(SRC, 'grass_medium_01', 'grass_medium_01_1k.gltf'), None, 'grass_', 256, 256, 1, meta, merge=grass_merge)
json.dump(meta, open(mf, 'w'), indent=1)

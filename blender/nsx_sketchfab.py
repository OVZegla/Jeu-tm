"""Thon Mayo Touge - NSX NA1 for the realistic renderer, from a downloaded model.

Source: "Honda NSX 1990" by Lexyc16, CC BY 4.0
        https://sketchfab.com/3d-models/honda-nsx-1990-1cc15628a00a4739a6b6c01128927c8d
        (downloaded GLB in assets_src/nsx_sketchfab/, not committed; see docs/REFERENCES.md)

Run headless:  python -I blender/nsx_sketchfab.py <model.glb> <out_dir>
Writes <out_dir>/nsx_sf.bin (gzip) + nsx_sf_check_*.png control renders.
Textures are cropped from the same GLB by tools/car_textures.py (same UV windows as UVMAP below).

Changes from the source model:
  - textures cropped to the area each part uses (tail lights, plates, tyre tread), UVs remapped;
  - only one wheel kept as template (the game places and steers four), dense parts decimated;
  - uniform scale so the wheelbase is the published 2.530 m; axes converted to the game's
    (x left, y up, z forward, origin on the ground at mid-wheelbase);
  - pop-up pair split into left and right, stored relative to the hinge found from the model's animation.

Binary format (little endian, gzip): 'TMC1', u32 json length, json, padding to 4, data blocks.
json.parts[]: {n: name, m: material, v: vertices, i: indices, uv: bool, off: byte offset, o: [x,y,z] origin}
per part: int16 pos (mm, relative to o) x3, int8 normal x3 (+1 pad), [uint16 uv x2], uint16 indices.
"""
import bpy, bmesh, sys, json, gzip, struct, math, os
from mathutils import Vector, Matrix

src, out = sys.argv[-2], sys.argv[-1]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
objs = {o.name: o for o in sc.objects}

# ---- pop-up hinge from the model's own animation (closed at frame 1, open at frame 71)
pop = objs['Cube.002_7']
sc.frame_set(1); bpy.context.view_layer.update(); M0 = pop.matrix_world.copy()
sc.frame_set(71); bpy.context.view_layer.update(); M1 = pop.matrix_world.copy()
D = M1 @ M0.inverted()
q = D.to_quaternion(); axis, ang = q.to_axis_angle()
if axis.x < 0: axis, ang = -axis, -ang
R = D.to_3x3(); t = D.to_translation()
# fixed point in the y-z plane: (R - I) p = -t
a, b, c, d = R[1][1] - 1, R[1][2], R[2][1], R[2][2] - 1
det = a * d - b * c
py = (-t.y * d + t.z * b) / det; pz = (-t.z * a + t.y * c) / det
hinge_b = Vector((0, py, pz))
print('popup axis', tuple(round(v, 3) for v in axis), 'angle', round(math.degrees(ang), 2), 'hinge', hinge_b)
sc.frame_set(1); bpy.context.view_layer.update()

# ---- what goes where
WHEEL = ['Object_17', 'Object_18', 'Object_19', 'Object_20']                 # front-left wheel (template)
DROP = [f'Object_{k}' for k in (41, 42, 43, 44, 46, 47, 48, 49, 51, 52, 53, 54)]  # the 3 other wheels
POP = ['Object_11', 'Object_12', 'Object_13', 'Object_14', 'Object_15']
MAT = {  # source material -> game material key
    'Material.003': 'paint', 'Material.004': 'glass', 'Material.005': 'roof', 'Material.006': 'black', 'Material.009': 'tail',
    'Material.010': 'dark', 'Material.007': 'lens', 'Material.002': 'black', 'Material.008': 'lamp', 'Material.013': 'black',
    'Material.011': 'tire', 'Material.018': 'rim', 'Material.021': 'rimface', 'Material.023': 'rim', 'Material.001': 'chrome',
    'Material.017': 'exhaust', 'Material.012': 'black', 'Material.014': 'lens', 'material_0': 'amber', 'Material.016': 'plate',
}
DECIMATE = {'Object_20': 0.3, 'Object_19': 0.35, 'Object_29': 0.22, 'Object_14': 0.3, 'Object_4': 0.8, 'Object_7': 0.7}
UVMAP = {'Object_8': (0.17, 0.30, 0.34, 0.20), 'Object_17': (0.239, 0.236, 0.514, 0.515), 'Object_31': (0.425, 0.615, 0.152, 0.137)}  # u0, v0, du, dv -> new 0..1

# ---- frame: wheel centres from the tyres (y-z bbox centre), uniform scale to WB 2.530 m
def centre(n):
    vs = [v.co for v in objs[n].data.vertices]; mw = objs[n].matrix_world
    ws = [mw @ v for v in vs]
    return Vector(((min(p.x for p in ws) + max(p.x for p in ws)) / 2, (min(p.y for p in ws) + max(p.y for p in ws)) / 2, (min(p.z for p in ws) + max(p.z for p in ws)) / 2)), ws
cF, wsF = centre('Object_17'); cR, wsR = centre('Object_41')
S = 2.530 / abs(cR.y - cF.y)
midY = (cF.y + cR.y) / 2
r0 = (max(p.z for p in wsF) - min(p.z for p in wsF)) / 2 * S
w0 = (max(p.x for p in wsF) - min(p.x for p in wsF)) * S
RIDE = 0.304  # game wheel-centre height (mean of rf 0.293 / rr 0.3157)
print('scale', S, 'wheel centre F', cF, 'R', cR, 'tyre radius', r0, 'width', w0)

# ---- bake world transforms, decimate
meshes = {}
for o in list(sc.objects):
    if o.type != 'MESH': continue
    if o.name in DROP: bpy.data.objects.remove(o); continue
    me = o.data.copy(); me.transform(o.matrix_world)
    if o.matrix_world.determinant() < 0: me.flip_normals()
    no = bpy.data.objects.new(o.name + '_w', me); sc.collection.objects.link(no)
    if o.name in DECIMATE:
        bpy.context.view_layer.objects.active = no; no.select_set(True)
        mod = no.modifiers.new('dec', 'DECIMATE'); mod.ratio = DECIMATE[o.name]; mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name); no.select_set(False)
    meshes[o.name] = no

def verts_of(names):
    return [v.co.copy() for n in names for v in meshes[n].data.vertices]


def to_game(p, origin=None):  # blender (x left, y back, z up) -> game (x left, y up, z forward), metres
    g = Vector((p.x * S, (p.z - cF.z) * S + RIDE, -(p.y - midY) * S))
    return g - origin if origin is not None else g

parts = []
def add_part(name, mat, obs, origin=Vector((0, 0, 0)), filt=None, uvmap=None):
    pos, nrm, uvs, idx, keymap = [], [], [], [], {}
    has_uv = uvmap is not None
    for ob in obs:
        me = ob.data; me.calc_loop_triangles() if hasattr(me, 'calc_loop_triangles') else None
        cn = me.corner_normals if hasattr(me, 'corner_normals') else None
        uvl = me.uv_layers.active.data if (has_uv and me.uv_layers.active) else None
        mats = [s.material.name if s.material else '' for s in ob.material_slots]
        for tri in me.loop_triangles:
            if MAT.get(mats[tri.material_index] if mats else '', 'dark') != mat: continue
            if filt and not filt(sum((me.vertices[v].co for v in tri.vertices), Vector()) / 3): continue
            tri_idx = []
            for li in tri.loops:
                vi = me.loops[li].vertex_index
                n = cn[li].vector if cn is not None else me.vertices[vi].normal
                gp = to_game(me.vertices[vi].co, origin); gn = Vector((n.x, n.z, -n.y)).normalized()
                key = (round(gp.x * 1000), round(gp.y * 1000), round(gp.z * 1000), round(gn.x * 127), round(gn.y * 127), round(gn.z * 127))
                if uvl is not None:
                    u, v = uvl[li].uv; u0, v0, du, dv = uvmap
                    uu = min(65535, max(0, round((u - u0) / du * 65535))); vv = min(65535, max(0, round((1 - (v - v0) / dv) * 65535)))  # glTF/three v down
                    key += (uu, vv)
                k = keymap.get(key)
                if k is None:
                    k = keymap[key] = len(pos); pos.append(key[0:3]); nrm.append(key[3:6])
                    if uvl is not None: uvs.append(key[6:8])
                tri_idx.append(k)
            if len(set(tri_idx)) == 3: idx += tri_idx
    if not idx: return
    assert len(pos) < 65536, name
    parts.append({'n': name, 'm': mat, 'pos': pos, 'nrm': nrm, 'uv': uvs if has_uv else None, 'idx': idx, 'o': [round(c, 4) for c in origin]})

body_names = [n for n in meshes if n not in WHEEL and n not in POP]
mats_used = sorted({MAT.get(s.material.name, 'dark') for n in meshes for s in meshes[n].material_slots if s.material})
for m in mats_used:
    add_part('body', m, [meshes[n] for n in body_names], uvmap=UVMAP['Object_8'] if m == 'tail' else UVMAP['Object_31'] if m == 'plate' else None)
# pop-ups: geometry relative to the hinge, split by side (x > 0 = left)
hinge_g = to_game(hinge_b)
for side, f in (('popL', lambda c: c.x > 0), ('popR', lambda c: c.x < 0)):
    for m in mats_used: add_part(side, m, [meshes[n] for n in POP], origin=Vector((0, hinge_g.y, hinge_g.z)), filt=f)
# wheel: centred on its own axle, outer face +x (left side); the game mirrors it for the right side
wc = to_game(cF)
for m in mats_used: add_part('wheel', m, [meshes[n] for n in WHEEL], origin=wc, uvmap=UVMAP['Object_17'] if m == 'tire' else None)

# ---- lamp positions (game space) for the glows / spots
def bbox_c(pts):
    return [round((min(p[k] for p in pts) + max(p[k] for p in pts)) / 2, 3) for k in range(3)]
allp = [to_game(v.co) for n in body_names for v in meshes[n].data.vertices]
tailp = [to_game(v.co) for v in meshes['Object_8'].data.vertices]
lensp = [to_game(v.co) for v in meshes['Object_12'].data.vertices]
L = [max(p.z for p in allp), min(p.z for p in allp)]
meta = {
    'source': 'Honda NSX 1990 by Lexyc16 (Sketchfab), CC BY 4.0; modified for Thon Mayo Touge',
    'scale': round(S, 5), 'wheelR': round(r0, 4), 'wheelW': round(w0, 4), 'wheelX': round(wc.x, 4),
    'popHinge': [0, round(hinge_g.y, 4), round(hinge_g.z, 4)], 'popAngle': round(ang, 4),
    'length': round(L[0] - L[1], 3), 'width': round(2 * max(abs(p.x) for p in allp), 3), 'height': round(max(p.y for p in allp), 3),
    'front': round(L[0], 3), 'rear': round(L[1], 3),
    'tail': {'x': round(max(p.x for p in tailp) * 0.72, 3), 'y': bbox_c(tailp)[1], 'z': round(min(p.z for p in tailp), 3)},
    'head': {'x': round(max(p.x for p in lensp if p.x > 0) * 0.55 + min(p.x for p in lensp if p.x > 0) * 0.45, 3), 'y': bbox_c(lensp)[1], 'z': round(max(p.z for p in lensp), 3)},
    'triangles': sum(len(p['idx']) // 3 for p in parts) + 3 * sum(len(p['idx']) // 3 for p in parts if p['n'] == 'wheel'),
}

# ---- write
blocks, jparts, off = [], [], 0
for p in parts:
    b = bytearray()
    for v in p['pos']: b += struct.pack('<3h', *v)
    for n in p['nrm']: b += struct.pack('<3bx', *n)
    if p['uv']:
        for u in p['uv']: b += struct.pack('<2H', *u)
    b += struct.pack(f'<{len(p["idx"])}H', *p['idx'])
    while len(b) % 4: b += b'\0'
    jparts.append({'n': p['n'], 'm': p['m'], 'v': len(p['pos']), 'i': len(p['idx']), 'uv': bool(p['uv']), 'off': off, 'o': p['o']})
    blocks.append(bytes(b)); off += len(b)
js = json.dumps({'meta': meta, 'parts': jparts}, separators=(',', ':')).encode()
while (8 + len(js)) % 4: js += b' '
raw = b'TMC1' + struct.pack('<I', len(js)) + js + b''.join(blocks)
gz = gzip.compress(raw, 9, mtime=0)
open(os.path.join(out, 'nsx_sf.bin'), 'wb').write(gz)
print('META', json.dumps(meta))
print('parts', [(p['n'], p['m'], len(p['idx']) // 3) for p in parts])
print('raw', len(raw), 'gzip', len(gz))

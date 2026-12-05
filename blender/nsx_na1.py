"""Thon Mayo Touge - NSX NA1 (E-NA1, 1990) reference model, light version.

Run headless:  python nsx_na1.py   (needs the `bpy` module, Blender 5.x)
Outputs:
  blender/nsx_na1.blend           editable source
  exports/nsx_na1.glb             glTF export (wheels, fenders, pop-ups separate)
  exports/nsx_na1_web.json        compact data embedded in the web prototype
  blender/renders/*.png           control views (profile, front, rear, 3/4)

Axes in Blender: +X forward, +Y left, +Z up. Origin: ground, middle of the wheelbase.
Published values (Honda factbook 1990.09): L 4.430, W 1.810, H 1.170, WB 2.530 m,
tyres 205/50ZR15 front, 225/50ZR16 rear. Everything else (overhangs, section
heights, pop-up sizes) is an estimate from photos and must be checked against
the reference sheet in docs/REFERENCES.md.
"""
import bpy, bmesh, math, json, os, base64, struct, sys
from mathutils import Vector, Matrix

# --hd: dense loft (spline-interpolated stations and sections), bevelled details, 3D wheels.
# Same shape, axes and part names; written to exports/nsx_na1_hd.json for the realistic (three.js) renderer.
HD = '--hd' in sys.argv


def cr(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return tuple(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3) for a, b, c, d in zip(p0, p1, p2, p3))


def densify(seq, n):
    """Catmull-Rom through every point of seq, n samples per segment (end points kept)."""
    if n <= 1:
        return list(seq)
    P = [seq[0]] + list(seq) + [seq[-1]]
    out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            out.append(cr(P[i - 1], P[i], P[i + 1], P[i + 2], k / n))
    out.append(tuple(seq[-1]))
    return out

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

L, W, H, WB = 4.430, 1.810, 1.170, 2.530
FRONT_OH = 0.90            # estimate
REAR_OH = L - WB - FRONT_OH  # 1.00, estimate
XF, XR = WB / 2, -WB / 2
TF, TR = 1.510, 1.530      # track (to verify)
RF = (15 * 25.4 + 2 * 205 * 0.50) / 2000   # 0.293 m
RR = (16 * 25.4 + 2 * 225 * 0.50) / 2000   # 0.316 m
WF_W, WR_W = 0.205, 0.225

# ---------------------------------------------------------------- materials
MATS = {
    'paint': (0.62, 0.03, 0.03, 1), 'black': (0.03, 0.03, 0.035, 1),
    'glass': (0.05, 0.07, 0.09, 1), 'roof': (0.02, 0.02, 0.025, 1),
    'tail': (0.55, 0.02, 0.02, 1), 'amber': (0.9, 0.45, 0.05, 1),
    'lamp': (0.85, 0.87, 0.9, 1), 'chrome': (0.7, 0.7, 0.72, 1),
    'tire': (0.035, 0.035, 0.035, 1), 'rim': (0.72, 0.73, 0.75, 1),
    'dark': (0.08, 0.08, 0.09, 1),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, col in MATS.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = col
        rough = {'paint': 0.25, 'glass': 0.05, 'chrome': 0.15, 'rim': 0.3, 'tire': 0.9}.get(name, 0.5)
        b.inputs['Roughness'].default_value = rough
        if name in ('chrome', 'rim'):
            b.inputs['Metallic'].default_value = 1.0
        m.diffuse_color = col


def obj_from_bm(bm, name, coll=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def set_mats(ob, names):
    for n in names:
        ob.data.materials.append(bpy.data.materials[n])


def smooth(ob, angle=35):
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(angle))
    except Exception:
        pass


# ---------------------------------------------------------------- body loft
# station: x, zb (bottom), zm (max width line), zs (shoulder), zt (top centre), w (max half width), ws (shoulder half width)
STATIONS = [
    (2.165, .24, .40, .47, .48, .58, .52),
    (2.13, .19, .38, .53, .54, .74, .66),
    (2.05, .17, .39, .59, .59, .83, .76),
    (1.90, .16, .41, .64, .62, .875, .82),
    (1.65, .16, .44, .67, .645, .897, .85),
    (1.265, .16, .46, .695, .67, .905, .86),
    (1.00, .15, .46, .72, .72, .905, .86),
    (0.85, .14, .46, .76, .78, .905, .845),
    (0.50, .14, .46, .80, .80, .905, .82),
    (0.00, .14, .47, .82, .82, .905, .82),
    (-0.50, .14, .48, .86, .86, .905, .84),
    (-0.90, .15, .50, .90, .89, .905, .85),
    (-1.265, .17, .52, .945, .91, .905, .86),
    (-1.70, .20, .55, .975, .925, .90, .86),
    (-2.05, .26, .58, .99, .92, .885, .845),
    (-2.20, .31, .62, .975, .91, .845, .80),
    (-2.265, .40, .66, .93, .89, .78, .74),
]


def ring(st):
    x, zb, zm, zs, zt, w, ws = st
    half = [
        (0.0, zb), (w * 0.82, zb), (w - 0.035, zb + 0.05), (w - 0.008, (zb + zm) * 0.5 + 0.02),
        (w, zm), (w - 0.006, zm + (zs - zm) * 0.55), (ws + 0.01, zs - 0.03), (ws, zs),
        (ws * 0.80, zs + (zt - zs) * 0.6 + 0.012), (ws * 0.45, zt + 0.008), (0.0, zt),
    ]
    if HD:
        half = densify(half, 3)
    pts = [(x, y, z) for (y, z) in half]
    pts += [(x, -y, z) for (y, z) in reversed(half[1:-1])]
    return pts  # closed ring, len = 2*len(half)-2


def build_body():
    bm = bmesh.new()
    rings = []
    for st in (densify(STATIONS, 3) if HD else STATIONS):
        rings.append([bm.verts.new(p) for p in ring(st)])
    n = len(rings[0])
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    # caps
    for rr, rev in ((rings[0], False), (rings[-1], True)):
        c = sum((v.co for v in rr), Vector()) / n
        cv = bm.verts.new(c)
        for i in range(n):
            j = (i + 1) % n
            f = (rr[i], rr[j], cv) if not rev else (rr[j], rr[i], cv)
            bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bm(bm, 'carrosserie')
    set_mats(ob, ['paint'])
    # subdivide once for smoother panels (the HD loft is already dense)
    if not HD:
        mod = ob.modifiers.new('sub', 'SUBSURF')
        mod.levels = 1
        mod.subdivision_type = 'SIMPLE'
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='sub')
    # wheel arches: boolean with cylinders
    for (x, r) in ((XF, RF + 0.045), (XR, RR + 0.045)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=72 if HD else 32, radius=r, depth=2.4, location=(x, 0, r - 0.045 + 0.01),
                                            rotation=(math.pi / 2, 0, 0))
        cyl = bpy.context.active_object
        # keep the inner tunnel: cut only the outer 0.28 m on each side
        for side in (1, -1):
            c2 = cyl.copy(); c2.data = cyl.data.copy()
            bpy.context.scene.collection.objects.link(c2)
            c2.scale = (1, 1, 0.30 / 2.4)
            c2.location = (x, side * (W / 2 - 0.12), r - 0.045 + 0.02)
            m = ob.modifiers.new('arch', 'BOOLEAN')
            m.object = c2
            m.operation = 'DIFFERENCE'
            m.solver = 'EXACT'
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.modifier_apply(modifier=m.name)
            bpy.data.objects.remove(c2)
        bpy.data.objects.remove(cyl)
    smooth(ob, 40)
    return ob


def build_cabin():
    secs = [  # x, zbelt, zroof, wbelt, wroof
        (0.90, .785, .79, .82, .78),
        (0.62, .79, .95, .81, .68),
        (0.30, .805, 1.12, .80, .61),
        (0.00, .82, 1.17, .80, .585),
        (-0.35, .845, 1.165, .80, .585),
        (-0.65, .87, 1.115, .82, .59),
        (-0.95, .895, 1.03, .84, .63),
        (-1.18, .91, .935, .85, .72),
    ]
    bm = bmesh.new()
    rings = []
    for (x, zb, zr, wb, wr) in (densify(secs, 3) if HD else secs):
        half = [(wb, zb), (wb - 0.02, zb + (zr - zb) * 0.35), (wr + 0.05, zr - 0.035), (wr, zr), (wr * 0.5, zr + 0.015), (0, zr + 0.02)]
        if HD:
            half = densify(half, 3)
        pts = [(x, y, z) for (y, z) in half] + [(x, -y, z) for (y, z) in reversed(half[:-1])]
        rings.append([bm.verts.new(p) for p in pts])
    n = len(rings[0])
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(n - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    ob = obj_from_bm(bm, 'habitacle')
    set_mats(ob, ['glass', 'roof'])
    for p in ob.data.polygons:
        c = p.center
        if abs(c.y) < 0.55 and -0.75 < c.x < 0.28 and p.normal.z > 0.8:
            p.material_index = 1  # black roof panel
        if c.x < -0.6 and abs(c.y) > 0.72:
            p.material_index = 1  # sail / C-pillar
    smooth(ob, 30)
    return ob


def box(name, mat, x0, x1, y0, y1, z0, z1, coll=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x0 if v.co.x < 0 else x1
        v.co.y = y0 if v.co.y < 0 else y1
        v.co.z = z0 if v.co.z < 0 else z1
    ob = obj_from_bm(bm, name, coll)
    set_mats(ob, [mat] if isinstance(mat, str) else mat)
    if HD:  # rounded edges catch the light
        m = ob.modifiers.new('bev', 'BEVEL'); m.width = min(0.008, 0.3 * min(x1 - x0, y1 - y0, z1 - z0)); m.segments = 2; m.limit_method = 'ANGLE'
    return ob


def build_details():
    obs = []
    # taillight band (NA1 full width), dark centre section
    obs.append(box('feux_arriere', 'tail', -2.285, -2.24, -0.76, 0.76, 0.70, 0.84))
    obs.append(box('bandeau_centre', 'dark', -2.292, -2.25, -0.34, 0.34, 0.715, 0.825))
    # integrated rear spoiler bridging the rear fenders
    obs.append(box('aileron', 'paint', -2.27, -2.03, -0.83, 0.83, 0.985, 1.02))
    # side air intakes (black inserts)
    for s in (1, -1):
        y = s * 0.905
        obs.append(box('prise_air_%s' % ('G' if s > 0 else 'D'), 'black', -0.95, -0.55, min(y, y - s * 0.02), max(y, y - s * 0.02) + 0.004 * s, 0.50, 0.68))
    # front intake and corner lights
    obs.append(box('calandre', 'black', 2.12, 2.175, -0.46, 0.46, 0.22, 0.31))
    for s in (1, -1):
        obs.append(box('clignotant_%s' % ('G' if s > 0 else 'D'), 'amber', 2.08, 2.15, s * 0.52 - 0.11, s * 0.52 + 0.11, 0.40, 0.45))
        if not HD:
            obs.append(box('retro_%s' % ('G' if s > 0 else 'D'), 'paint', 0.50, 0.62, s * 0.83, s * 0.83 + s * 0.13, 0.86, 0.93))
        else:  # aero mirror: rounded housing on a short stalk, dark glass face toward the rear
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1.0, location=(0.56, s * 0.95, 0.905))
            mo = bpy.context.active_object; mo.name = 'retro_%s' % ('G' if s > 0 else 'D'); mo.scale = (0.075, 0.105, 0.052)
            bpy.ops.object.transform_apply(scale=True); set_mats(mo, ['paint', 'black'])
            for pl in mo.data.polygons:
                if pl.normal.x < -0.75:
                    pl.material_index = 1
            smooth(mo, 60); obs.append(mo)
            obs.append(box('pied_retro_%s' % ('G' if s > 0 else 'D'), 'black', 0.57, 0.62, s * 0.84 if s > 0 else -0.87, s * 0.87 if s > 0 else -0.84, 0.86, 0.885))
    if HD:  # wipers parked at the base of the windscreen
        obs.append(box('essuie_G', 'black', 0.855, 0.875, -0.04, 0.52, 0.797, 0.809))
        obs.append(box('essuie_D', 'black', 0.855, 0.875, -0.56, -0.08, 0.797, 0.809))
        obs.append(box('plaque_ar', 'chrome', -2.302, -2.296, -0.26, 0.26, 0.42, 0.53))
    # exhausts
    for s in (1, -1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.045, depth=0.12, location=(-2.27, s * 0.42, 0.30), rotation=(0, math.pi / 2, 0))
        e = bpy.context.active_object; e.name = 'echappement_%s' % ('G' if s > 0 else 'D')
        set_mats(e, ['chrome']); obs.append(e)
    # floor pan
    obs.append(box('fond_plat', 'dark', -1.95, 1.85, -0.70, 0.70, 0.14, 0.16))
    # wheel arch liners
    for (x, r) in ((XF, RF), (XR, RR)):
        for s in (1, -1):
            bm = bmesh.new()
            seg = 16
            vs = []
            for k in range(seg + 1):
                a = math.pi * k / seg
                for yy in (s * 0.60, s * 0.89):
                    vs.append(bm.verts.new((x + math.cos(a) * (r + 0.05), yy, r + math.sin(a) * (r + 0.05) - 0.02)))
            for k in range(seg):
                a, b, c, d = vs[2 * k], vs[2 * k + 1], vs[2 * k + 3], vs[2 * k + 2]
                bm.faces.new((a, b, c, d) if s > 0 else (b, a, d, c))
            o = obj_from_bm(bm, 'passage_%s_%s' % ('av' if x > 0 else 'ar', 'G' if s > 0 else 'D'))
            set_mats(o, ['black']); obs.append(o)
    return obs


HL = dict(x0=1.70, x1=1.93, yin=0.44, yout=0.77, th=0.10)


def hood_z(x):
    # top surface height near the pop-ups (interpolated from stations)
    for a, b in zip(STATIONS[:-1], STATIONS[1:]):
        if b[0] <= x <= a[0]:
            t = (x - b[0]) / (a[0] - b[0])
            return b[3] + (a[3] - b[3]) * t - 0.005
    return 0.64


def build_popups():
    """Each pop-up has its own pivot (rear hinge). Modelled closed; the lens is the
    underside, which faces forward once the pod is raised ~75 deg."""
    obs = []
    for s in (1, -1):
        x0, x1 = HL['x0'], HL['x1']
        z1 = hood_z((x0 + x1) / 2) + 0.004
        z0 = z1 - HL['th']
        y0, y1 = sorted((s * HL['yin'], s * HL['yout']))
        ob = box('phare_%s' % ('G' if s > 0 else 'D'), ['paint', 'lamp', 'black'], x0, x1, y0, y1, z0, z1)
        for p in ob.data.polygons:
            if p.normal.z < -0.9:
                p.material_index = 1
            elif abs(p.normal.y) > 0.9 or p.normal.x < -0.9 or p.normal.x > 0.9:
                p.material_index = 2
        # pivot at the rear top edge
        piv = Vector((x0, (y0 + y1) / 2, z1))
        ob.data.transform(Matrix.Translation(-piv))
        ob.location = piv
        obs.append(ob)
    return obs


def lathe_wheel(name, r, width, rim_r):
    """Tyre + 5-spoke cast rim, axis along Y, outer face on +Y."""
    bm = bmesh.new()
    seg = 24
    prof = [(rim_r * 0.98, -width / 2), (r - 0.035, -width / 2 - 0.006), (r - 0.008, -width / 2 + 0.02), (r, -width / 2 + 0.05),
            (r, width / 2 - 0.05), (r - 0.008, width / 2 - 0.02), (r - 0.035, width / 2 + 0.006), (rim_r * 0.98, width / 2)]
    rings = []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        c, sn = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((rr * c, yy, rr * sn)) for (rr, yy) in prof])
    for k in range(seg):
        A, B = rings[k], rings[(k + 1) % seg]
        for i in range(len(prof) - 1):
            bm.faces.new((A[i], A[i + 1], B[i + 1], B[i]))
    for f in bm.faces:
        f.material_index = 0
    # rim face: 5 spokes (silver) + dark windows, slightly dished
    yo = width / 2 - 0.02
    yh = width / 2 + 0.005
    centre = bm.verts.new((0, yh, 0))
    inner = []
    outer = []
    nseg = 40
    for k in range(nseg):
        a = 2 * math.pi * k / nseg
        inner.append(bm.verts.new((0.06 * math.cos(a), yh - 0.005, 0.06 * math.sin(a))))
        outer.append(bm.verts.new((rim_r * math.cos(a), yo, rim_r * math.sin(a))))
    for k in range(nseg):
        j = (k + 1) % nseg
        f = bm.faces.new((centre, inner[j], inner[k]))
        f.material_index = 1
        f = bm.faces.new((inner[k], inner[j], outer[j], outer[k]))
        spoke = (k % 8) in (0, 1, 2)
        f.material_index = 1 if spoke else 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bm(bm, name)
    set_mats(ob, ['tire', 'rim', 'dark'])
    smooth(ob, 50)
    return ob


def lathe_wheel_hd(name, r, width, rim_r):
    """Tyre with rounded shoulders + 5-spoke cast rim with depth (lip, dish, hub, nuts). Axis along Y, outer face +Y.
    Face winding is not guaranteed: the renderer draws wheel materials double-sided."""
    bm = bmesh.new(); seg = 56; w2 = width / 2
    prof = [(rim_r * 0.99, -w2 + 0.004), (rim_r + 0.012, -w2 - 0.004)]
    for k in range(9):  # inner sidewall -> tread -> outer sidewall, rounded shoulders
        a = -math.pi / 2 + math.pi * k / 8
        prof.append((r - 0.045 + 0.045 * math.cos(a) * (1 if abs(a) < 1.4 else 0.97), (w2 - 0.03) * math.sin(a) * (1.0 if abs(a) > 0.4 else 0.9) + (0.0 if abs(a) > 0.4 else 0)))
    prof.insert(2, (r - 0.07, -w2 - 0.01)); prof.append((r - 0.07, w2 + 0.01))
    prof += [(rim_r + 0.012, w2 + 0.004), (rim_r * 0.99, w2 - 0.004)]
    rings = []
    for k in range(seg):
        a = 2 * math.pi * k / seg; c, sn = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((rr * c, yy, rr * sn)) for (rr, yy) in prof])
    for k in range(seg):
        A, B = rings[k], rings[(k + 1) % seg]
        for i in range(len(prof) - 1):
            f = bm.faces.new((A[i], A[i + 1], B[i + 1], B[i])); f.material_index = 0
    def ring_strip(r0, y0, r1, y1, mat, n=seg):
        vs0 = [bm.verts.new((r0 * math.cos(2 * math.pi * k / n), y0, r0 * math.sin(2 * math.pi * k / n))) for k in range(n)]
        vs1 = [bm.verts.new((r1 * math.cos(2 * math.pi * k / n), y1, r1 * math.sin(2 * math.pi * k / n))) for k in range(n)]
        for k in range(n):
            j = (k + 1) % n; f = bm.faces.new((vs0[k], vs0[j], vs1[j], vs1[k])); f.material_index = mat
    yl = w2 - 0.002
    ring_strip(rim_r * 0.99, yl - 0.006, rim_r * 0.90, yl, 1)          # polished lip
    ring_strip(rim_r * 0.90, yl, rim_r * 0.88, yl - 0.035, 1)          # lip inner wall
    ring_strip(rim_r * 0.88, yl - 0.035, rim_r * 0.85, -w2 + 0.01, 2)  # barrel (dark, seen through the spokes)
    # dark backing (brake / hub area)
    ring_strip(rim_r * 0.85, -w2 + 0.01, 0.06, -w2 + 0.03, 2)
    # 5 spokes: tapered, dished (hub proud of the lip)
    yh = yl + 0.012
    for k in range(5):
        a = 2 * math.pi * k / 5
        ca, sa = math.cos(a), math.sin(a)
        def P(rr, t, y):
            return bm.verts.new((rr * ca - t * sa, y, rr * sa + t * ca))
        r0, r1 = 0.075, rim_r * 0.885
        hw0, hw1 = 0.034, 0.024
        yf0, yf1 = yh - 0.004, yl - 0.03
        front = [P(r0, -hw0, yf0), P(r1, -hw1, yf1), P(r1, hw1, yf1), P(r0, hw0, yf0)]
        back = [P(r0, -hw0 * 0.8, yf0 - 0.03), P(r1, -hw1 * 0.8, yf1 - 0.03), P(r1, hw1 * 0.8, yf1 - 0.03), P(r0, hw0 * 0.8, yf0 - 0.03)]
        top = [P(r0, -hw0 * 0.55, yf0 + 0.006), P(r1, -hw1 * 0.55, yf1 + 0.004), P(r1, hw1 * 0.55, yf1 + 0.004), P(r0, hw0 * 0.55, yf0 + 0.006)]
        # ridge on the spoke face (two facets), sides, back
        for q in ((front[0], front[1], top[1], top[0]), (top[0], top[1], top[2], top[3]), (top[3], top[2], front[2], front[3]),
                  (front[0], back[0], back[1], front[1]), (front[3], front[2], back[2], back[3]), (back[0], back[3], back[2], back[1])):
            f = bm.faces.new(q); f.material_index = 1
    # hub + centre cap + 5 nuts
    ring_strip(0.08, yh - 0.006, 0.045, yh + 0.004, 1, 30)
    ring_strip(0.045, yh + 0.004, 0.0, yh + 0.012, 3, 30)
    for k in range(5):
        a = 2 * math.pi * (k + 0.5) / 5; cx, cz = 0.058 * math.cos(a), 0.058 * math.sin(a)
        vs = [bm.verts.new((cx + 0.009 * math.cos(2 * math.pi * j / 6), yh + 0.008, cz + 0.009 * math.sin(2 * math.pi * j / 6))) for j in range(6)]
        f = bm.faces.new(vs); f.material_index = 3
    ob = obj_from_bm(bm, name)
    set_mats(ob, ['tire', 'rim', 'dark', 'chrome'])
    smooth(ob, 40)
    return ob


def place_wheels():
    out = []
    for (x, r, wdt, rim, tr, tag) in ((XF, RF, WF_W, 15 * 0.0127, TF, 'av'), (XR, RR, WR_W, 16 * 0.0127, TR, 'ar')):
        for s in (1, -1):
            ob = (lathe_wheel_hd if HD else lathe_wheel)('roue_%s_%s' % (tag, 'G' if s > 0 else 'D'), r, wdt, rim)
            if s < 0:
                ob.data.transform(Matrix.Scale(-1, 4, (0, 1, 0)))
                ob.data.flip_normals()
            ob.location = (x, s * tr / 2, r)
            out.append(ob)
    return out


def split_front_fenders(body):
    """Separate the stock front fender panels (aile avant G/D) from the body."""
    me = body.data
    bm = bmesh.new(); bm.from_mesh(me)
    res = []
    for s in (1, -1):
        sel = [f for f in bm.faces if abs(f.calc_center_median().x - XF) < 0.62 and s * f.calc_center_median().y > 0.62
               and 0.20 < f.calc_center_median().z < 0.66 and s * f.normal.y > 0.2]
        if not sel:
            continue
        nb = bmesh.new()
        vmap = {}
        for f in sel:
            vs = []
            for v in f.verts:
                if v not in vmap:
                    vmap[v] = nb.verts.new(v.co)
                vs.append(vmap[v])
            nf = nb.faces.new(vs); nf.smooth = True
        ob = obj_from_bm(nb, 'aile_avant_%s' % ('G' if s > 0 else 'D'))
        set_mats(ob, ['paint'])
        smooth(ob, 40)
        res.append(ob)
        bmesh.ops.delete(bm, geom=sel, context='FACES')
    bm.to_mesh(me); bm.free()
    return res


# ---------------------------------------------------------------- export helpers
def triangles(ob):
    """Return list of (mat_name, verts[(pos, normal)], indices) in object space with split normals."""
    dg = bpy.context.evaluated_depsgraph_get()
    eo = ob.evaluated_get(dg)
    me = eo.to_mesh()
    me.calc_loop_triangles()
    try:
        cn = [tuple(n.vector) for n in me.corner_normals]
    except Exception:
        cn = [tuple(l.normal) for l in me.loops]
    out = {}
    for t in me.loop_triangles:
        mname = ob.material_slots[t.material_index].name if ob.material_slots else 'paint'
        d = out.setdefault(mname, {'v': [], 'idx': {}, 'i': []})
        for li in t.loops:
            vi = me.loops[li].vertex_index
            p = tuple(round(c, 4) for c in me.vertices[vi].co)
            n = tuple(round(c, 2) for c in cn[li])
            key = (p, n)
            if key not in d['idx']:
                d['idx'][key] = len(d['v'])
                d['v'].append(key)
            d['i'].append(d['idx'][key])
    eo.to_mesh_clear()
    return out


def b64(fmt, arr):
    return base64.b64encode(struct.pack('<%d%s' % (len(arr), fmt), *arr)).decode()


def to_game(p):  # blender (X fwd, Y left, Z up) -> game (x left, y up, z fwd)
    return (p[1], p[2], p[0])


def export_web(objs, path):
    parts = []
    tri_total = 0
    for ob in objs:
        loc = ob.location.copy()
        for mname, d in triangles(ob).items():
            P, N = [], []
            for (p, n) in d['v']:
                g = to_game(p); gn = to_game(n)
                P += [int(round(c * 1000)) for c in g]
                N += [max(-127, min(127, int(round(c * 127)))) for c in gn]
            parts.append({'n': ob.name, 'm': mname, 'o': [round(c, 4) for c in to_game(loc)],
                          'p': b64('h', P), 'q': b64('b', N), 'i': b64('H', d['i'])})
            tri_total += len(d['i']) // 3
    meta = {
        'source': 'blender/nsx_na1.py (Blender %s)' % bpy.app.version_string,
        'units': 'mm int16 positions, int8 normals; game axes x=left y=up z=forward',
        'L': L, 'W': W, 'H': H, 'WB': WB, 'frontOverhang': FRONT_OH, 'rearOverhang': REAR_OH,
        'wheels': {'front': {'z': XF, 'r': RF, 'w': WF_W, 'track': TF}, 'rear': {'z': XR, 'r': RR, 'w': WR_W, 'track': TR}},
        'popupPivot': {'z': HL['x0'], 'y': hood_z((HL['x0'] + HL['x1']) / 2) + 0.004},
        'fenderAnchor': {'z': XF, 'archR': RF + 0.045, 'archY': RF - 0.045 + 0.02 + 0.0, 'sideX': 0.905, 'junctionTop': 0.66, 'sill': 0.20},
        'triangles': tri_total,
    }
    with open(path, 'w') as f:
        json.dump({'meta': meta, 'parts': parts}, f, separators=(',', ':'))
    return tri_total


def render_views(prefix=''):
    sc = bpy.context.scene
    # Cycles on CPU: works headless without a GPU / EGL
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 1000, 500
    world = bpy.data.worlds.new('ciel'); sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.62, 0.72, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('soleil', bpy.data.lights.new('soleil', 'SUN'))
    sun.data.energy = 3.5; sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(-30))
    sc.collection.objects.link(sun)
    sc.render.film_transparent = False
    # ground + reference box (published L/W/H)
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
    g = bpy.context.active_object; g.name = 'sol'; g.data.materials.append(bpy.data.materials['dark'])
    cam_data = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cam_data); sc.collection.objects.link(cam); sc.camera = cam
    views = {
        'profil': ((0, -12, 0.6), (math.pi / 2, 0, 0), True, 5.0),
        'avant': ((12, 0, 0.6), (math.pi / 2, 0, math.pi / 2), True, 2.6),
        'arriere': ((-12, 0, 0.6), (math.pi / 2, 0, -math.pi / 2), True, 2.6),
        'trois_quarts': ((6.2, -5.4, 2.3), None, False, 0),
    }
    for name, (loc, rot, ortho, scale) in views.items():
        cam.location = loc
        if rot:
            cam.rotation_euler = rot
        else:
            d = Vector((0, 0, 0.5)) - Vector(loc)
            cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        cam_data.type = 'ORTHO' if ortho else 'PERSP'
        if ortho:
            cam_data.ortho_scale = scale
        else:
            cam_data.lens = 40
        sc.render.filepath = os.path.join(HERE, 'renders', '%snsx_%s.png' % (prefix, name))
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(g)


def main():
    reset()
    body = build_body()
    fenders = split_front_fenders(body)
    cabin = build_cabin()
    details = build_details()
    pops = build_popups()
    wheels = place_wheels()
    for w in wheels:
        smooth(w, 50)
    # collections for readability
    cols = {}
    for cname, obs in (('Carrosserie', [body, cabin] + details), ('Aile_avant', fenders), ('Phares', pops), ('Roues', wheels)):
        c = bpy.data.collections.new(cname); bpy.context.scene.collection.children.link(c); cols[cname] = c
        for o in obs:
            for uc in list(o.users_collection):
                uc.objects.unlink(o)
            c.objects.link(o)
    static = [body, cabin] + details
    tri = export_web(static + fenders + pops + wheels[:1] + wheels[2:3], os.path.join(ROOT, 'exports', 'nsx_na1_hd.json' if HD else 'nsx_na1_web.json'))
    print('web triangles', tri)
    if HD:
        render_views('hd_')
        return
    # glb
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'exports', 'nsx_na1.glb'), export_format='GLB', export_apply=True)
    render_views()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'nsx_na1.blend'))


if __name__ == '__main__':
    main()

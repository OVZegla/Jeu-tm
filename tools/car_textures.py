"""Crop the textures of the downloaded NSX (Lexyc16, CC BY 4.0) to the UV windows used by blender/nsx_sketchfab.py.
Usage: python -I tools/car_textures.py <model.glb> <out_dir>   -> nsx_tail.jpg, nsx_tire.jpg, nsx_tire_n.jpg, nsx_plate.jpg"""
import json, struct, sys, io, os
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
d = open(src, 'rb').read(); jl = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + jl]); b0 = 20 + jl + 8
def image(i):
    bv = j['bufferViews'][j['images'][i]['bufferView']]; o = b0 + bv.get('byteOffset', 0)
    return Image.open(io.BytesIO(d[o:o + bv['byteLength']])).convert('RGB')
# (image index, u0, v0, du, dv, output size, file, quality) - windows match UVMAP in the Blender script
JOBS = [(0, 0.17, 0.30, 0.34, 0.20, (512, 256), 'nsx_tail.jpg', 86), (1, 0.239, 0.236, 0.514, 0.515, (512, 512), 'nsx_tire.jpg', 82),
        (2, 0.239, 0.236, 0.514, 0.515, (512, 512), 'nsx_tire_n.jpg', 90), (3, 0.425, 0.615, 0.152, 0.137, (256, 256), 'nsx_plate.jpg', 85)]
os.makedirs(out, exist_ok=True)
for i, u0, v0, du, dv, size, name, qual in JOBS:
    im = image(i); W, H = im.size
    box = (round(u0 * W), round((1 - v0 - dv) * H), round((u0 + du) * W), round((1 - v0) * H))
    im.crop(box).resize(size, Image.LANCZOS).save(os.path.join(out, name), quality=qual, optimize=True)
    print(name, box, os.path.getsize(os.path.join(out, name)))

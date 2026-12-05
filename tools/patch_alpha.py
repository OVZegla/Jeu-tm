# Put the Poly Haven alpha map into the base colour PNG of a processed GLB (the glTF downloads ship RGB-only diffuse maps).
# Usage: python tools/patch_alpha.py assets/models/fern.glb assets_src/alpha/fern_02_alpha_1k.png
import io, json, struct, sys
from PIL import Image

def read_glb(p):
    b = open(p, 'rb').read(); assert b[:4] == b'glTF'
    jl = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + jl]); o = 20 + jl
    bl = struct.unpack('<I', b[o:o + 4])[0]; bin_ = b[o + 8:o + 8 + bl]; return js, bytearray(bin_)

def write_glb(p, js, chunks):
    # rebuild the binary buffer from the bufferViews (each view replaced by its bytes in chunks)
    out = bytearray(); views = js['bufferViews']
    for k, v in enumerate(views):
        while len(out) % 4: out.append(0)
        data = chunks[k]; v['byteOffset'] = len(out); v['byteLength'] = len(data); out += data
    while len(out) % 4: out.append(0)
    js['buffers'][0]['byteLength'] = len(out)
    j = json.dumps(js, separators=(',', ':')).encode()
    while len(j) % 4: j += b' '
    glb = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(j) + 8 + len(out)) + struct.pack('<I', len(j)) + b'JSON' + j + struct.pack('<I', len(out)) + b'BIN\0' + bytes(out)
    open(p, 'wb').write(glb)

glb, alpha = sys.argv[1], sys.argv[2]
js, bin_ = read_glb(glb)
chunks = [bytes(bin_[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in js['bufferViews']]
done = 0
for img in js['images']:
    if 'diff' in img.get('name', '') and img['mimeType'] == 'image/png':
        im = Image.open(io.BytesIO(chunks[img['bufferView']])).convert('RGB')
        a = Image.open(alpha).convert('L').resize(im.size, Image.LANCZOS)
        rgba = im.copy(); rgba.putalpha(a)
        # bleed the leaf colour into transparent texels (no dark fringes once mip-mapped)
        small = rgba.resize((max(1, im.size[0] // 16), max(1, im.size[1] // 16)), Image.BOX).resize(im.size, Image.BILINEAR)
        base = Image.composite(im, small.convert('RGB'), a.point(lambda v: 255 if v > 20 else 0)); base.putalpha(a)
        buf = io.BytesIO(); base.save(buf, 'PNG', optimize=True); chunks[img['bufferView']] = buf.getvalue(); done += 1
write_glb(glb, js, chunks)
print(glb, 'patched', done, 'image(s)')

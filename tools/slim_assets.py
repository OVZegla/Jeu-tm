"""Slim the packed assets so the standalone HTML stays under the 16 MiB artifact limit (base64 adds 33 %).
Run after pack_assets.py (bvenv python: numpy + Pillow). Idempotent."""
import os, io, json, shutil
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..')); A = os.path.join(ROOT, 'assets')
man = json.load(open(os.path.join(A, 'manifest.json')))
# 1. textures the realistic renderer does not use any more
for tid in ('gravel_road', 'japanese_stone_wall', 'leafy_grass', 'pine_bark'):
    if tid in man['textures']:
        shutil.rmtree(os.path.join(A, 'tex', tid), ignore_errors=True); del man['textures'][tid]; print('removed', tid)
# 2. normal / ARM maps of tiling ground textures: 512 px is plenty at their repeat (diffuse stays 1024)
def shrink(p, size, q):
    im = Image.open(p)
    if im.size[0] > size: im = im.resize((size, size * im.size[1] // im.size[0]), Image.LANCZOS)
    b = io.BytesIO(); im.convert('RGB').save(b, 'JPEG', quality=q, optimize=True)
    if len(b.getvalue()) < os.path.getsize(p): open(p, 'wb').write(b.getvalue())
for tid in ('sparse_grass', 'forest_ground_04', 'rock_face_03', 'garage_floor'):
    if tid in man['textures']:
        for k in ('nor_gl', 'arm'): shrink(os.path.join(A, man['textures'][tid][k]), 512, 88)
shrink(os.path.join(A, man['impostors']['fir']['normal']), 2048, 72)
# 3. secondary HDRIs at 256 x 128 (night sky, workshop): PMREM blurs them anyway
def rgbe_read(p):
    b = open(p, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i); w = int(b[i:j].split()[3]); h = int(b[i:j].split()[1])
    d = np.frombuffer(b[j + 1:], np.uint8).reshape(h, w, 4).astype(np.float64)
    return d[..., :3] * np.ldexp(1.0, d[..., 3:4].astype(int) - 136) * (d[..., 3:4] > 0)
def rgbe_write(p, f):
    h, w, _ = f.shape; m = f.max(axis=2); e = np.ceil(np.log2(np.maximum(m, 1e-32))); e[m < 1e-32] = -128
    sc = np.ldexp(1.0, (8 - e).astype(int)); rgb = np.clip(f * sc[..., None], 0, 255).astype(np.uint8); ee = np.clip(e + 128, 0, 255).astype(np.uint8); ee[m < 1e-32] = 0
    open(p, 'wb').write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n' + ('-Y %d +X %d\n' % (h, w)).encode() + np.dstack([rgb, ee]).tobytes())
for k in ('night', 'garage'):
    e = man['hdr'][k]; p = os.path.join(A, e['file'])
    if e['w'] > 256:
        f = rgbe_read(p); f = f.reshape(f.shape[0] // 2, 2, f.shape[1] // 2, 2, 3).mean(axis=(1, 3)); rgbe_write(p, f); e['w'], e['h'] = f.shape[1], f.shape[0]; print('hdr', k, e['w'], e['h'])
json.dump(man, open(os.path.join(A, 'manifest.json'), 'w'), indent=1)
tot = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(A) for f in fs)
print('assets', round(tot / 1048576, 2), 'MiB raw ->', round(tot * 4 / 3 / 1048576, 2), 'MiB base64')

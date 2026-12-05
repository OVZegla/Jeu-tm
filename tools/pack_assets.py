"""Prépare les ressources finales dans assets/ (commitées) à partir de assets_src/ et assets_build/.
- textures PBR redimensionnées (JPG), ciels : hémisphère haut en JPG + petite HDR plate pour l'éclairage (IBL),
- atlas d'imposteurs (sapins 3 variantes x 8 vues, touffes d'herbe), alpha étendu (dilatation) pour le mipmapping,
- modèles GLB réduits. Écrit assets/manifest.json. À lancer avec le python du venv bpy (numpy + bpy + Pillow)."""
import os, sys, json, io, math, subprocess
import numpy as np
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'assets_src'); BUILD = os.path.join(ROOT, 'assets_build'); OUT = os.path.join(ROOT, 'assets')
os.makedirs(OUT, exist_ok=True)
man = {'textures': {}, 'hdr': {}, 'sky': {}, 'impostors': {}, 'models': {}}

def jpg(img, path, q=82):
    img.convert('RGB').save(path, 'JPEG', quality=q, optimize=True, progressive=False)

TEX = {  # id: (size, maps)
    'asphalt_02': (1024, ('diff', 'nor_gl', 'arm')), 'gravel_road': (512, ('diff', 'nor_gl', 'arm')),
    'forest_ground_04': (1024, ('diff', 'nor_gl', 'arm')), 'sparse_grass': (1024, ('diff', 'nor_gl', 'arm')),
    'rock_face_03': (1024, ('diff', 'nor_gl', 'arm')), 'japanese_stone_wall': (1024, ('diff', 'nor_gl', 'arm')),
    'garage_floor': (1024, ('diff', 'nor_gl', 'arm')), 'painted_brick': (512, ('diff', 'nor_gl', 'arm')),
    'corrugated_iron': (512, ('diff', 'nor_gl', 'arm')), 'painted_metal_shutter': (512, ('diff', 'nor_gl', 'arm')),
    'forest_leaves_04': (512, ('diff', 'nor_gl', 'arm')),
}
for tid, (size, maps) in TEX.items():
    d = os.path.join(OUT, 'tex', tid); os.makedirs(d, exist_ok=True); man['textures'][tid] = {}
    for m in maps:
        im = Image.open(os.path.join(SRC, 'tex', tid, m + '.jpg'))
        if im.size[0] > size: im = im.resize((size, size * im.size[1] // im.size[0]), Image.LANCZOS)
        p = os.path.join(d, m + '.jpg'); jpg(im, p, 80 if m != 'nor_gl' else 88); man['textures'][tid][m] = os.path.relpath(p, OUT)

# ---- HDRIs via bpy (fast float load)
import bpy
def load_hdr(path):
    img = bpy.data.images.load(path); w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[::-1, :, :3].copy(); bpy.data.images.remove(img); return a  # row 0 = top (zenith)
def area_down(a, w, h):
    H, W, _ = a.shape; fy, fx = H // h, W // w; return a[:h * fy, :w * fx].reshape(h, fy, w, fx, 3).mean(axis=(1, 3))
def write_flat_hdr(a, path):
    h, w, _ = a.shape; m = a.max(axis=2); e = np.where(m > 1e-32, np.ceil(np.log2(np.maximum(m, 1e-32))), -128).astype(np.int32)
    sc = np.where(m > 1e-32, 256.0 / np.exp2(e), 0)[..., None]; rgb = np.clip(a * sc, 0, 255).astype(np.uint8)
    rgbe = np.concatenate([rgb, np.clip(e + 128, 0, 255).astype(np.uint8)[..., None]], axis=2)
    with open(path, 'wb') as f:
        f.write(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n'.encode()); f.write(rgbe.tobytes())
def srgb(x): return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 0), 1 / 2.4) - 0.055)
def aces(x):
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14; return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)
HDRS = {'day': ('kloofendal_48d_partly_cloudy_puresky_4k.hdr', 1.0), 'night': ('kloppenheim_02_puresky_4k.hdr', 1.0), 'garage': ('autoshop_01_1k.hdr', 1.0)}
for key, (fn, _) in HDRS.items():
    a = load_hdr(os.path.join(SRC, 'hdri', fn)); H, W, _ = a.shape
    env = area_down(a, 512, 256)
    lum0 = env @ np.array([0.2126, 0.7152, 0.0722]); j0, i0 = np.unravel_index(np.argmax(lum0), lum0.shape); peak0 = float(lum0[j0, i0])
    if key != 'garage':  # the sun / moon disc goes to the directional light: cap it in the IBL map
        cap = 8.0 if key == 'day' else 1.5; env = env * np.minimum(1.0, cap / np.maximum(lum0, 1e-6))[..., None]
    p = os.path.join(OUT, f'env_{key}.hdr'); write_flat_hdr(env.astype(np.float32), p)
    man['hdr'][key] = {'file': os.path.relpath(p, OUT), 'w': 512, 'h': 256}
    # sun / moon direction = brightest region of the downsampled map (u: azimuth, v: elevation)
    lum = lum0; j, i = j0, i0
    phi = (i + 0.5) / 512 * 2 * math.pi; theta = (j + 0.5) / 256 * math.pi  # theta from zenith
    man['hdr'][key]['peak'] = {'u': (i + 0.5) / 512, 'v': (j + 0.5) / 256, 'elev_deg': 90 - math.degrees(theta), 'lum': float(lum[j, i]), 'mean': float(lum.mean())}
    if key in ('day', 'night'):
        up = a[: H // 2 + H // 32]  # upper hemisphere + a few degrees below the horizon
        exp = {'day': 0.55, 'night': 0.6}[key]
        ldr = srgb(aces(up * exp)); img = Image.fromarray((ldr * 255 + 0.5).astype(np.uint8))
        img = img.resize((4096 if key == 'day' else 2048, (H // 2 + H // 32) * (4096 if key == 'day' else 2048) // W), Image.LANCZOS)
        p = os.path.join(OUT, f'sky_{key}.jpg'); jpg(img, p, 86); man['sky'][key] = {'file': os.path.relpath(p, OUT), 'below_deg': 180 / 32, 'exposure': exp}
        print(key, 'peak', man['hdr'][key]['peak'])

# ---- impostor atlases
def dilate_rgb(rgba, it=24):
    a = rgba.astype(np.float32); al = a[..., 3] > 8; rgb = a[..., :3].copy(); filled = al.copy()
    for _ in range(it):
        acc = np.zeros_like(rgb); cnt = np.zeros(al.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sh = np.roll(np.roll(filled, dy, 0), dx, 1); acc += np.roll(np.roll(rgb, dy, 0), dx, 1) * sh[..., None]; cnt += sh
        new = (~filled) & (cnt > 0); rgb[new] = acc[new] / cnt[new][:, None]; filled |= new
        if filled.all(): break
    rgb[~filled] = rgb[filled].mean(axis=0); out = a.copy(); out[..., :3] = rgb; return out.clip(0, 255).astype(np.uint8)
meta = json.load(open(os.path.join(BUILD, 'impostor', 'meta.json')))
FW, FH, V = 256, 512, 8
alb = Image.new('RGBA', (FW * V, FH * 3)); nrm = Image.new('RGB', (FW * V, FH * 3), (128, 128, 255))
for r, v in enumerate('abc'):
    for k in range(V):
        a = Image.open(os.path.join(BUILD, 'impostor', f'fir_{v}_albedo_{k}.png')).convert('RGBA').resize((FW, FH), Image.LANCZOS)
        n = Image.open(os.path.join(BUILD, 'impostor', f'fir_{v}_normal_{k}.png')).convert('RGBA').resize((FW, FH), Image.LANCZOS)
        alb.paste(a, (k * FW, r * FH)); nb = np.array(n); nb[..., :3] = dilate_rgb(np.dstack([nb[..., :3], np.array(a)[..., 3]]), 6)[..., :3]
        nrm.paste(Image.fromarray(nb[..., :3]), (k * FW, r * FH))
alb = Image.fromarray(dilate_rgb(np.array(alb)))
p = os.path.join(OUT, 'fir_albedo.webp'); alb.save(p, 'WEBP', quality=88, alpha_quality=90, method=6)
p2 = os.path.join(OUT, 'fir_normal.jpg'); jpg(nrm, p2, 85)
man['impostors']['fir'] = {'albedo': 'fir_albedo.webp', 'normal': 'fir_normal.jpg', 'cols': V, 'rows': 3,
                           'frames': {v: meta['fir_' + v] for v in 'abc'}}
GW = 256; ga = Image.new('RGBA', (GW * 4, GW))
for k in range(4):
    ga.paste(Image.open(os.path.join(BUILD, 'impostor', f'grass_g{k}_albedo_0.png')).convert('RGBA').resize((GW, GW), Image.LANCZOS), (k * GW, 0))
ga = Image.fromarray(dilate_rgb(np.array(ga))); p = os.path.join(OUT, 'grass_albedo.webp'); ga.save(p, 'WEBP', quality=88, alpha_quality=90, method=6)
man['impostors']['grass'] = {'albedo': 'grass_albedo.webp', 'cols': 4, 'frames': {f'g{k}': meta[f'grass_g{k}'] for k in range(4)}}
# ---- models
import shutil
md = os.path.join(OUT, 'models'); os.makedirs(md, exist_ok=True)
for f in sorted(os.listdir(os.path.join(BUILD, 'models'))):
    if f.endswith('.glb'): shutil.copy(os.path.join(BUILD, 'models', f), os.path.join(md, f)); man['models'][f[:-4]] = 'models/' + f
prov = json.load(open(os.path.join(SRC, 'provenance.json')))
man['provenance'] = [{k: p[k] for k in ('id', 'type', 'authors', 'licence', 'page')} for p in prov]
# NSX for the realistic renderer: downloaded model (Lexyc16, CC BY 4.0) converted by blender/nsx_sketchfab.py
# (exports/nsx_sf/nsx_sf.bin) + textures cropped by tools/car_textures.py into assets/car/
sf = os.path.join(ROOT, 'exports', 'nsx_sf', 'nsx_sf.bin')
if os.path.exists(sf):
    os.makedirs(os.path.join(OUT, 'car'), exist_ok=True); shutil.copyfile(sf, os.path.join(OUT, 'car', 'nsx_sf.bin'))
    glb = os.path.join(ROOT, 'assets_src', 'nsx_sketchfab', 'nsx_lexyc16.glb')
    if os.path.exists(glb): subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'tools', 'car_textures.py'), glb, os.path.join(OUT, 'car')], check=True)
    man['car'] = {'mesh': 'car/nsx_sf.bin', 'tail': 'car/nsx_tail.jpg', 'tire': 'car/nsx_tire.jpg', 'tireN': 'car/nsx_tire_n.jpg', 'plate': 'car/nsx_plate.jpg',
                  'source': 'Honda NSX 1990 by Lexyc16, CC BY 4.0, https://sketchfab.com/3d-models/honda-nsx-1990-1cc15628a00a4739a6b6c01128927c8d'}
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
tot = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
print('assets total', tot // 1024, 'KiB')

# keep the standalone HTML under the 16 MiB artifact limit
import subprocess, sys
subprocess.run([sys.executable, '-I', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'slim_assets.py')], check=True)

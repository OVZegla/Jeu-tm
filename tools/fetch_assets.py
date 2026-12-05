"""Download the CC0 Poly Haven assets used by the realistic renderer into assets_src/ (not committed).
Provenance is written to assets_src/provenance.json (asset id, url, licence CC0, authors)."""
import json, os, sys, urllib.request, hashlib
ROOT = os.path.join(os.path.dirname(__file__), '..', 'assets_src')
HDRIS = {  # id: resolution
    'kloofendal_48d_partly_cloudy_puresky': '4k',   # day sky
    'kloppenheim_02_puresky': '4k',                 # night sky, stars + moon
    'autoshop_01': '1k',                            # garage reflections
}
TEXTURES = {  # id: resolution, maps
    'asphalt_02': '2k', 'gravel_road': '1k', 'forest_ground_04': '1k', 'sparse_grass': '1k', 'leafy_grass': '1k',
    'rock_face_03': '1k', 'japanese_stone_wall': '1k', 'garage_floor': '2k', 'painted_brick': '1k',
    'corrugated_iron': '1k', 'painted_metal_shutter': '1k', 'pine_bark': '1k', 'forest_leaves_04': '1k',
}
MAPS = {'Diffuse': 'diff', 'nor_gl': 'nor_gl', 'arm': 'arm'}
MODELS = ['fir_sapling', 'pine_sapling_small', 'fir_sapling_medium', 'rock_moss_set_01', 'rock_moss_set_02', 'boulder_01',
          'fern_02', 'tree_stump_01', 'dead_tree_trunk', 'grass_medium_01', 'shrub_04', 'modular_electricity_poles',
          'concrete_road_barrier', 'street_lamp_01', 'tool_cart', 'industrial_storage_cart', 'old_tyre', 'tire_pump',
          'hanging_industrial_lamp', 'korean_fire_extinguisher_01', 'cardboard_box_01', 'covered_car', 'WetFloorSign_01',
          'industrial_wall_lamp']
UA = {'User-Agent': 'tmt-asset-fetch/1.0'}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r: return r.read()
def save(url, path, md5=None):
    if os.path.exists(path) and (md5 is None or hashlib.md5(open(path, 'rb').read()).hexdigest() == md5): return
    os.makedirs(os.path.dirname(path), exist_ok=True); data = get(url)
    if md5 and hashlib.md5(data).hexdigest() != md5: raise SystemExit('md5 mismatch ' + url)
    open(path, 'wb').write(data); print('  got', os.path.relpath(path, ROOT), len(data) // 1024, 'KiB', flush=True)
prov = []
def info(aid):
    a = json.loads(get('https://api.polyhaven.com/info/' + aid))
    return {'id': aid, 'name': a.get('name'), 'authors': list(a.get('authors', {}).keys()), 'licence': 'CC0', 'page': 'https://polyhaven.com/a/' + aid}
only = set(sys.argv[1:])
for aid, res in HDRIS.items():
    if only and aid not in only: continue
    f = json.loads(get('https://api.polyhaven.com/files/' + aid))['hdri'][res]['hdr']
    save(f['url'], os.path.join(ROOT, 'hdri', f'{aid}_{res}.hdr'), f['md5']); prov.append({**info(aid), 'type': 'hdri', 'res': res})
for aid, res in TEXTURES.items():
    if only and aid not in only: continue
    f = json.loads(get('https://api.polyhaven.com/files/' + aid))
    for k, short in MAPS.items():
        e = f[k][res]['jpg']; save(e['url'], os.path.join(ROOT, 'tex', aid, f'{short}.jpg'), e['md5'])
    prov.append({**info(aid), 'type': 'texture', 'res': res})
for aid in MODELS:
    if only and aid not in only: continue
    g = json.loads(get('https://api.polyhaven.com/files/' + aid))['gltf']['1k']['gltf']
    d = os.path.join(ROOT, 'models', aid); save(g['url'], os.path.join(d, os.path.basename(g['url'])), g['md5'])
    for rel, e in g.get('include', {}).items(): save(e['url'], os.path.join(d, rel), e['md5'])
    prov.append({**info(aid), 'type': 'model', 'res': '1k'})
# the glTF downloads of foliage ship RGB-only diffuse maps: fetch the separate alpha maps (cut-outs)
ALPHA = {'grass_medium_01': ('Alpha', 'models/grass_medium_01/textures'), 'fir_sapling_medium': ('twigs_alpha', 'models/fir_sapling_medium/textures'),
         'fern_02': ('Alpha', 'alpha'), 'shrub_04': ('Alpha', 'alpha')}
for aid, (key, rel) in ALPHA.items():
    if only and aid not in only: continue
    f = json.loads(get('https://api.polyhaven.com/files/' + aid))[key]['1k']['png']; save(f['url'], os.path.join(ROOT, rel, os.path.basename(f['url'])), f['md5'])
old = []
pf = os.path.join(ROOT, 'provenance.json')
if os.path.exists(pf): old = [p for p in json.load(open(pf)) if p['id'] not in {q['id'] for q in prov}]
json.dump(old + prov, open(pf, 'w'), indent=1)
print('done', len(prov))

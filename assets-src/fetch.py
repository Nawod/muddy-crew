# Downloads CC0 assets from Poly Haven (https://polyhaven.com/license).
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=60).read()
TEX = ['leafy_grass','sparse_grass','brown_mud_rocks_01','brown_mud_dry','rock_face_03','gravelly_sand','corrugated_iron_02','clay_roof_tiles_02','painted_plaster_wall','weathered_brown_planks','brick_4','green_metal_rust']
HDR = ['kloofendal_48d_partly_cloudy_puresky','overcast_soil_puresky']
MOD = ['fir_tree_01','pine_tree_01','boulder_01','grass_medium_01','fern_02','tree_small_02']
jobs, info = [], []
def one(t):
    f = json.loads(get('https://api.polyhaven.com/files/' + t))
    if t in HDR: return [(f['hdri']['1k']['hdr']['url'], f'{R}/client/public/hdr/{t}.hdr')]
    if t in MOD:
        g = f['gltf']['1k']['gltf']; info.append((t, sum(v['size'] for v in g['include'].values()) // 1024, 'KB', [k for k in g['include']]))
        return [(g['url'], f'{R}/assets-src/{t}/{t}.gltf')] + [(v['url'], f'{R}/assets-src/{t}/{k}') for k, v in g['include'].items()]
    out = []
    for m, s in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')):
        if m in f: out.append((f[m]['1k']['jpg']['url'], f'{R}/client/public/tex/{t}_{s}.jpg'))
    return out
with ThreadPoolExecutor(8) as ex: jobs = sum(ex.map(one, TEX + HDR + MOD), [])
def dl(j):
    u, p = j
    if not os.path.exists(p): os.makedirs(os.path.dirname(p), exist_ok=True); d = get(u); open(p, 'wb').write(d)
with ThreadPoolExecutor(8) as ex: list(ex.map(dl, jobs))
open(f'{R}/client/public/CREDITS.txt', 'w').write('Textures, skies and plant models: Poly Haven (polyhaven.com), CC0.\n' + '\n'.join(TEX + HDR + MOD) + '\n')
for i in info: print(*i)

"""GPCC 1991–2020 年平均降雨 → data/rain.js（灰階值 = 2.3·√毫米）"""
import urllib.request, os, gzip, io, math, json, base64
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.io import netcdf_file
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
f = 'raw/density/gpcc_025.nc.gz'
if not os.path.exists(f): open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request('https://opendata.dwd.de/climate_environment/GPCC/gpcc_normals_v2022/normals_1991_2020_v2022_025.nc.gz', headers={'User-Agent': 'world-map-builder'}), timeout=100).read())
n = netcdf_file(io.BytesIO(gzip.open(f).read()), mmap=False); print({k: (v.shape, getattr(v, 'long_name', b''), getattr(v, 'units', b'')) for k, v in n.variables.items()})
k = next(k for k, v in n.variables.items() if len(v.shape) >= 3 and v.shape[-1] == 1440)
a = np.squeeze(np.array(n.variables[k][:], np.float32)); la = np.array(n.variables['lat'][:]); lo = np.array(n.variables['lon'][:]); a[(a < 0) | (a > 1e5)] = np.nan
print(k, a.shape, 'lat', la[:2], 'lon', lo[:2], [round(float(np.nanmean(x)), 1) for x in a])
ann = a[:12].sum(0) if a.shape[0] != 13 else a[12]
if la[0] < la[-1]: ann = ann[::-1]
if lo[0] >= 0: ann = np.roll(ann, 720, 1)
bad = np.isnan(ann); i = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True); ann = ann[tuple(i)]
W = 4096; H = np.load('raw/ids.npy').shape[0]; mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + .4 * math.radians(d))); YN, YS = mil(84), mil(-80)
lat = np.degrees(2.5 * (np.arctan(np.exp(.8 * (YN - (np.arange(H) + .5) / H * (YN - YS)))) - math.pi / 4)); lon = ((np.arange(W) + .5) / W * 360 - 27 + 180) % 360
Y, X = np.meshgrid((90 - lat) / .25 - .5, lon / .25 - .5, indexing='ij'); r = np.maximum(0, ndi.map_coordinates(ann, [np.clip(Y, 0, 719), X], order=1, mode='grid-wrap')); r[lat < -60] = 0
bio = io.BytesIO(); Image.fromarray(np.clip(np.round(2.3 * np.sqrt(r)), 0, 255).astype(np.uint8)).save(bio, 'PNG', optimize=True)
open('data/rain.js', 'w').write('window.RAIN="data:image/png;base64,' + base64.b64encode(bio.getvalue()).decode() + '";'); print('MB', len(bio.getvalue()) / 1e6, 'max', r.max())
g = np.load('raw/density/grid.npz')['LA']; txt = open('data/countries.js', encoding='utf8').read(); city = json.JSONDecoder().raw_decode(txt, txt.index('[', txt.index('window.CITIES')))[0]
at = lambda x, y: float(r[int((YN - mil(y)) / (YN - YS) * H), int(((x + 27) % 360) / 360 * W)])
print('land mean', (r * g)[lat > -60].sum() / g[lat > -60].sum()); print({n: round(at(x, y)) for n, x, y in [('台北', 121.5, 25.03), ('開羅', 31.2, 30), ('倫敦', -.1, 51.5), ('新加坡', 103.8, 1.35), ('東京', 139.7, 35.7), ('乞拉朋吉', 91.7, 25.3), ('利馬', -77, -12), ('孟買', 72.9, 19.1)]})
L = np.radians(lat); R = 150 / 6371
def disk(A):
    cs = np.concatenate([np.zeros((H, 1)), np.cumsum(np.hstack([A] * 3), 1)], 1); o = np.zeros((H, W)); c = np.arange(W) + W
    for i in range(0, H, 2):
        if abs(L[i]) > 1.1: continue
        for j in np.nonzero(abs(L - L[i]) < R)[0]:
            q = (math.cos(R) - math.sin(L[i]) * math.sin(L[j])) / (math.cos(L[i]) * math.cos(L[j]))
            if q < 1: w = int(math.acos(q) / (2 * math.pi) * W); o[i] += cs[j, c + w + 1] - cs[j, c - w]
    return o
la_ = disk(g.astype(float)); m = np.where(la_ > .45 * math.pi * 150 ** 2, disk(r * g.astype(float)) / np.maximum(la_, 1), 0); lx = np.radians(((np.arange(W) + .5) / W * 360 - 27 + 180) % 360 - 180)
for _ in range(20):
    i, j = np.unravel_index(m.argmax(), m.shape); d = lambda y, x: 6371 * np.arccos(np.clip(np.sin(y) * np.sin(L[i]) + np.cos(y) * np.cos(L[i]) * np.cos(x - lx[j]), -1, 1))
    print(round(math.degrees(lx[j]), 2), round(math.degrees(L[i]), 2), round(m[i, j]), [c[0] for c in sorted(city, key=lambda c: d(math.radians(c[2]), math.radians(c[1])))[:3]]); m[d(L[:, None], lx[None]) < 550] = 0

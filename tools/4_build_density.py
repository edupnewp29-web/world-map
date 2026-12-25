"""由 Kontur 人口、GLAD 農地、Natural Earth 都市範圍產生密集區網格 data/density.js
先把 raw/density/ 放入 pop.gpkg.gz、crop.tif、urban.json（網址見 README）"""
import json, math, os, io, base64, gzip, shutil, sqlite3, struct, re
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
Image.MAX_IMAGE_PIXELS = None
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
W, LON0 = 4096, -27.0
mil = lambda d: 1.25 * np.log(np.tan(math.pi / 4 + 0.4 * np.radians(d)))
YN, YS = mil(84.0), mil(-80.0)
txt = open('data/map.js').read(); hb = re.search(r'"height": "data:image/png;base64,([^"]+)"', txt).group(1); del txt
land = np.asarray(Image.open(io.BytesIO(base64.b64decode(hb))))[..., 2].astype(np.float32) / 255
H = land.shape[0]
y = YN - (np.arange(H) + .5) / H * (YN - YS); lat = np.degrees(2.5 * (np.arctan(np.exp(.8 * y)) - math.pi / 4))
e = YN - np.arange(H + 1) / H * (YN - YS); le = 2.5 * (np.arctan(np.exp(.8 * e)) - math.pi / 4)
AREA = (6371.0 ** 2 * (np.sin(le[:-1]) - np.sin(le[1:])) * 2 * math.pi / W).astype(np.float32)[:, None]  # 每格真實面積 km²
KX = 40030 / W * np.cos(np.radians(lat)); KY = 6371.0 * (le[:-1] - le[1:])                                 # 每格寬、高 km
def blur(a, km):
    """以公里為單位的高斯平滑（高緯度每格較窄，所以分段換算；左右接續）"""
    o = np.empty_like(a); B = 24
    for r in range(0, H, B):
        m = min(H - 1, r + B // 2); sx, sy = km / KX[m], km / KY[m]; p = int(4 * sy) + 2; s, t = max(0, r - p), min(H, r + B + p)
        q = ndi.gaussian_filter1d(a[s:t], sy, axis=0, mode='nearest')[r - s:r - s + B]; o[r:r + B] = ndi.gaussian_filter1d(q, min(sx, 60), axis=1, mode='wrap')
    return o
# 人口：把每個六角格的人數分配到鄰近格點
g = 'raw/density/pop.gpkg'
if not os.path.exists(g):
    with gzip.open(g + '.gz') as i, open(g, 'wb') as o: shutil.copyfileobj(i, o, 1 << 22)
db = sqlite3.connect(g); t, c = db.execute('select table_name,column_name from gpkg_geometry_columns').fetchone()
def center(b):   # GeoPackage 外框（minx,maxx,miny,maxy）；沒有外框時讀多邊形頂點
    k = (b[3] >> 1) & 7
    if k: a = struct.unpack_from('<4d', b, 8); return (a[0] + a[1]) / 2, (a[2] + a[3]) / 2
    o = 8; ty = struct.unpack_from('<I', b, o + 1)[0] % 1000; o += 18 if ty == 6 else 9; n = struct.unpack_from('<I', b, o)[0]
    p = np.frombuffer(b, '<f8', n * 2, o + 4).reshape(-1, 2); return tuple((p.min(0) + p.max(0)) / 2)
rows = db.execute(f'select "{c}",population from "{t}"').fetchall(); srs = db.execute('select srs_id from gpkg_geometry_columns').fetchone()[0]
xy = np.array([center(r[0]) for r in rows]); pn = np.array([r[1] for r in rows], float); del rows
if srs == 3857: lo = xy[:, 0] / 20037508.342789 * 180; la = np.degrees(2 * np.arctan(np.exp(xy[:, 1] / 6378137)) - math.pi / 2)
else: lo, la = xy.T
print('hex', len(pn), 'srs', srs, 'pop', pn.sum() / 1e9, 'lon', lo.min(), lo.max(), 'lat', la.min(), la.max())
fx = ((lo - LON0) % 360) / 360 * W - .5; fy = (YN - mil(la)) / (YN - YS) * H - .5
P = np.zeros((H, W)); x0, y0 = np.floor(fx).astype(int), np.clip(np.floor(fy).astype(int), 0, H - 2); ax, ay = fx - x0, np.clip(fy - y0, 0, 1)
for i in (0, 1):
    for j in (0, 1): np.add.at(P, (y0 + j, (x0 + i) % W), pn * (ax if i else 1 - ax) * (ay if j else 1 - ay))
P = P.astype(np.float32); LA = np.maximum(land, (P > 0) * .15) * AREA; bl = blur(LA, 9)
pop = blur(P, 9) / np.maximum(bl, .02 * AREA)
# 農地：3 公里格的農地百分比
cr = np.asarray(Image.open('raw/density/crop.tif'), np.float32); D = .025
cr = ndi.uniform_filter(cr, 3); lon = ((np.arange(W) + .5) / W * 360 + LON0 + 180) % 360 - 180
r = (70 - lat) / D - .5; q = ((lon + 170) % 360) / D - .5; ok = (r > 0) & (r < cr.shape[0] - 1); okx = q < cr.shape[1] - 1
crop = np.zeros((H, W), np.float32); R, Q = np.meshgrid(r[ok], q[okx], indexing='ij'); crop[np.ix_(ok, okx)] = ndi.map_coordinates(cr, [R, Q], order=1)
crop = blur(crop * LA, 9) / np.maximum(bl, .02 * AREA)
# 都市：衛星判讀都市範圍，再加上人口密度 約 5000 人/km² 以上的地方（避免把稠密農村算成都市）；計算周圍約 25 公里內都市用地占陸地比例
S = 4; im = Image.new('L', (W * S, H * S)); d = ImageDraw.Draw(im)
for f in json.load(open('raw/density/urban.json', encoding='utf8'))['features']:
    g_ = f['geometry']
    for poly in (g_['coordinates'] if g_['type'] == 'MultiPolygon' else [g_['coordinates']]):
        for k, ring in enumerate(poly):
            a = np.array(ring)[:, :2]; X = ((a[:, 0] - LON0) % 360) / 360 * W * S; Y = (YN - mil(a[:, 1])) / (YN - YS) * H * S
            if np.ptp(X) < W * S / 2: d.polygon(list(zip(X, Y)), fill=0 if k else 255)
ub = np.asarray(im.resize((W, H), Image.BOX), np.float32) / 255
raw = blur(P, 4) / np.maximum(blur(LA, 4), .02 * AREA)
ub = np.maximum(ub, np.clip((raw - 3500) / 2500, 0, 1)) * (LA > 0)
urb = 100 * blur(ub * LA, 14) / np.maximum(blur(LA, 14), .02 * AREA)
np.savez_compressed('raw/density/grid.npz', pop=pop, crop=crop, urb=urb, P=P, LA=LA, ub=ub)
enc = np.stack([np.clip(np.log2(1 + pop) * 16, 0, 255), np.clip(crop * 2.55, 0, 255), np.clip(urb * 2.55, 0, 255)], -1)
enc[blur(land, 15) < .002] = 0
bio = io.BytesIO(); Image.fromarray(np.round(enc).astype(np.uint8)).save(bio, 'PNG', optimize=True)
with open('data/density.js', 'w') as f: f.write('window.DENSITY=' + json.dumps('data:image/png;base64,' + base64.b64encode(bio.getvalue()).decode()) + ';')
print('MB', len(bio.getvalue()) / 1e6, 'max', pop.max(), crop.max(), urb.max())

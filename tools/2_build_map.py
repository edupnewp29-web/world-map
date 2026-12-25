"""由 Natural Earth 國界與 Terrarium 高度圖產生貼圖：底圖、國家編號圖、高度圖"""
import json, math, os, io, base64
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
Image.MAX_IMAGE_PIXELS = None
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
W, LON0, LATN, LATS = 8192, -27.0, 84.0, -80.0
mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + 0.4 * math.radians(d)))
YN, YS = mil(LATN), mil(LATS)
H = round(W * (YN - YS) / (2 * math.pi)); H -= H % 4
S = 2
load = lambda n: json.load(open(f'raw/ne_50m_{n}.geojson', encoding='utf8'))['features']
def xy(ring, off):
    return [((lon - LON0 + off) / 360 * W * S, (YN - mil(max(-89, min(89, lat)))) / (YN - YS) * H * S) for lon, lat, *_ in ring]
polys = lambda g: g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
def lines(g): return g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]

countries = sorted(load('admin_0_countries'), key=lambda f: f['properties']['ADM0_A3'])
idm = Image.new('L', (W * S, H * S)); di = ImageDraw.Draw(idm)
bor = Image.new('L', (W * S, H * S)); db = ImageDraw.Draw(bor)
def bbox(r): 
    a = np.array([p[:2] for p in r]); return np.ptp(a[:, 0]) * np.ptp(a[:, 1])
allp = sorted(((bbox(p[0]), i + 1, p) for i, f in enumerate(countries) for p in polys(f['geometry'])), key=lambda t: -t[0])
for _, i, p in allp:
    for off in (0, 360):
        for k, r in enumerate(p):
            pts = xy(r, off)
            if max(q[0] for q in pts) < 0 or min(q[0] for q in pts) > W * S: continue
            di.polygon(pts, fill=i if k == 0 else 0)
            run = []
            for a, q in zip(r, pts):   # 略過 ±180° 的人工切線
                if abs(a[0]) > 179.99:
                    if len(run) > 1: db.line(run, fill=255, width=3)
                    run = []
                else: run.append(q)
            if len(run) > 1: db.line(run, fill=255, width=3)
wat = Image.new('L', (W * S, H * S)); dw = ImageDraw.Draw(wat)
for f in load('rivers_lake_centerlines'):
    if not f['geometry']: continue
    w = max(2, 6 - int(f['properties']['scalerank']) // 2)
    for l in lines(f['geometry']):
        for off in (0, 360): dw.line(xy(l, off), fill=235, width=w, joint='curve')
lake = Image.new('L', (W * S, H * S)); dl = ImageDraw.Draw(lake)
for f in load('lakes'):
    for p in polys(f['geometry']):
        for off in (0, 360):
            for k, r in enumerate(p): dl.polygon(xy(r, off), fill=0 if k else 255)
half = lambda im: np.asarray(im.resize((W, H), Image.BOX), np.float32) / 255
bor, wat, lake = half(bor), half(wat), half(lake)
ids = np.asarray(idm)

# 高度：麥卡托圖磚 → 米勒投影
merc = np.zeros((4096, 4096), np.float32)
for x in range(16):
    for y in range(16):
        t = np.asarray(Image.open(f'raw/tiles/{x}_{y}.png').convert('RGB'), np.float32)
        merc[y*256:y*256+256, x*256:x*256+256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
yy = YN - (np.arange(H) + .5) / H * (YN - YS)
lat = 2.5 * (np.arctan(np.exp(0.8 * yy)) - math.pi / 4)
my = (1 - np.log(np.tan(math.pi / 4 + lat / 2)) / math.pi) / 2 * 4096 - .5
mx = ((np.arange(W) + .5) / W * 360 + LON0 + 180) / 360 * 4096 - .5
y0 = np.clip(np.floor(my).astype(int), 0, 4094); fy = np.clip(my - y0, 0, 1)[:, None].astype(np.float32)
x0 = np.floor(mx).astype(int); fx = (mx - x0)[None].astype(np.float32); x1 = (x0 + 1) % 4096; x0 %= 4096
g = lambda y, x: merc[y][:, x]
elev = (g(y0, x0) * (1 - fx) + g(y0, x1) * fx) * (1 - fy) + (g(y0 + 1, x0) * (1 - fx) + g(y0 + 1, x1) * fx) * fy
# 平滑掉內插的格狀痕跡
pad = lambda a: np.pad(a, 2, mode='edge')
e = pad(elev); k = [1, 4, 6, 4, 1]
e = sum(c * e[:, i:i + W] for i, c in enumerate(k)) / 16
elev = sum(c * e[i:i + H] for i, c in enumerate(k)) / 16
del e, merc

land = sum((ids[a::2, b::2] > 0).astype(np.float32) for a in (0, 1) for b in (0, 1)) / 4
gx = (np.roll(elev, -1, 1) - np.roll(elev, 1, 1)); gy = np.gradient(elev, axis=0) * 2
def shade(z):
    nx, ny = -gx * z, -gy * z; n = np.sqrt(nx * nx + ny * ny + 1)
    return (nx * -.5 + ny * -.5 + .707) / n
sl, so = shade(1 / 620), shade(1 / 2600)
pal = np.array([[255,255,255],[247,214,120],[156,203,134],[240,160,178],[186,160,214],[244,178,122],[142,196,200],[226,196,160],[206,214,120],[232,140,128]], np.float32)
col = np.zeros((256, 3), np.float32)
for i, f in enumerate(countries):
    col[i + 1] = pal[int(f['properties']['MAPCOLOR9'])]
    if f['properties']['ADM0_A3'] in ('ATA', 'GRL'): col[i + 1] = (240, 245, 250)
rgb = np.zeros((H, W, 3), np.float32); cnt = np.zeros((H, W, 1), np.float32)
for a in (0, 1):
    for b in (0, 1):
        s = ids[a::2, b::2]; rgb += col[s]; cnt[..., 0] += s > 0
rgb /= np.maximum(cnt, 1)
mixc = lambda a, c, t: a + (np.array(c, np.float32) - a) * t[..., None]
rgb = mixc(rgb, (150, 110, 80), np.clip((elev - 900) / 4500, 0, 1) * .38)
rgb = mixc(rgb, (255, 255, 255), np.clip((elev - 4700) / 1300, 0, 1) * .75)
rgb *= np.clip(.42 + .82 * sl, .3, 1.28)[..., None]
d = np.clip(-elev, 0, 9000)
stops = [0, 120, 200, 1500, 3500, 5500, 9000]
sea = np.stack([np.interp(d, stops, [c[i] for c in [(150,222,240),(118,205,235),(92,186,228),(52,150,212),(28,118,190),(16,90,164),(8,50,112)]]) for i in range(3)], -1).astype(np.float32)
sea *= np.clip(.5 + .7 * so, .55, 1.2)[..., None]
out = sea + (rgb - sea) * land[..., None]
out = mixc(out, (62, 142, 208), wat * land * .85)
out = mixc(out, (84, 172, 226), lake)
out = mixc(out, (70, 48, 60), bor * .62)
# 經緯線（每 30°）
for lo in range(-180, 180, 30):
    x = int(((lo - LON0) % 360) / 360 * W); out[:, x] = out[:, x] * .86 + 255 * .14
for la in range(-60, 90, 30):
    y = int((YN - mil(la)) / (YN - YS) * H); out[y] = out[y] * .86 + 255 * .14
img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)); del out, sea, rgb
bio = io.BytesIO(); img.save(bio, 'JPEG', quality=86, subsampling=0); tex = bio.getvalue()
img.resize((1600, round(1600 * H / W)), Image.LANCZOS).save('raw/preview.jpg')

# 編號圖 4096 寬；小島國補上可點的圓點
idp = Image.fromarray(ids[2::4, 2::4].copy()); dp = ImageDraw.Draw(idp); arr = np.asarray(idp).copy()
HP = arr.shape[0]; area = np.bincount(arr.ravel(), minlength=256)
for i, f in enumerate(countries):
    p = f['properties']
    if area[i + 1] < 60:
        cx = ((p['LABEL_X'] - LON0) % 360) / 360 * 4096; cy = (YN - mil(p['LABEL_Y'])) / (YN - YS) * HP
        Y, X = np.ogrid[:HP, :4096]; r = 5
        ys, xs = slice(max(0, int(cy) - r), int(cy) + r + 1), slice(max(0, int(cx) - r), int(cx) + r + 1)
        m = (X[:, xs] - cx) ** 2 + (Y[ys] - cy) ** 2 <= r * r; sub = arr[ys, xs]
        inner = (X[:, xs] - cx) ** 2 + (Y[ys] - cy) ** 2 <= 2.3
        sub[(m & (sub == 0)) | inner] = i + 1
bio = io.BytesIO(); Image.fromarray(arr).save(bio, 'PNG', optimize=True); idb = bio.getvalue()
# 高度圖 4096 寬：R*256+G-12000 公尺
h4 = elev.reshape(H // 2, 2, W // 2, 2).mean((1, 3)); v = np.clip(np.round(h4 + 12000), 0, 65535).astype(np.uint32)
bio = io.BytesIO(); Image.fromarray(np.stack([v >> 8, v & 255, np.round(land.reshape(H // 2, 2, W // 2, 2).mean((1, 3)) * 255).astype(np.uint32)], -1).astype(np.uint8)).save(bio, 'PNG', optimize=True); hb = bio.getvalue()
b = lambda t, d: f'data:image/{t};base64,' + base64.b64encode(d).decode()
with open('data/map.js', 'w') as f:
    f.write('window.MAP=' + json.dumps(dict(w=W, h=H, lon0=LON0, yn=YN, ys=YS, tex=b('jpeg', tex), ids=b('png', idb), height=b('png', hb))) + ';')
np.save('raw/ids.npy', arr)
print(W, H, 'MB', len(tex) / 1e6, len(idb) / 1e6, len(hb) / 1e6, 'missing ids', [f['properties']['ADM0_A3'] for i, f in enumerate(countries) if not (arr == i + 1).any()])

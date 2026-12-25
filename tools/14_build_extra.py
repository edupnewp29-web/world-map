"""raw/extra/ → data/extra.js（燈光、冰雪、土壤網格）與 data/mines.js（礦場）
PNG 通道：R = 夜間亮度 0–255、G = 全年平均積雪%×2（冰川與冰蓋 = 230）、B = 土壤類別（1–16）×8（0 = 無資料）"""
import os, re, math, json, io, base64, zipfile, sqlite3, struct, sys, time, collections
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); t0 = time.time(); X = 'raw/extra/'
g = np.load('raw/density/grid.npz')['LA'].astype(float); H, W = g.shape; mil = lambda d: 1.25 * np.log(np.tan(math.pi / 4 + .4 * np.radians(d))); YN, YS = mil(84.), mil(-80.)
lat = np.degrees(2.5 * (np.arctan(np.exp(.8 * (YN - (np.arange(H) + .5) / H * (YN - YS)))) - math.pi / 4)); lon = ((np.arange(W) + .5) / W * 360 - 27 + 180) % 360
def res(a, top, st, order=1):
    A, B = np.meshgrid((top - lat) / st - .5, lon / st - .5, indexing='ij'); return ndi.map_coordinates(a, [np.clip(A, 0, a.shape[0] - 1), B], order=order, mode='grid-wrap')
# 夜間燈光：去掉月光下的藍色地表底色
L = np.asarray(Image.open(X + 'lights.png').convert('RGB'), np.float32); r, b = L[..., 0], L[..., 2]
v = np.clip(r - 48 - .55 * np.maximum(b - r, 0), 0, 207) * 255 / 207; R = res(ndi.gaussian_filter(v, .5), 90., 360 / 4096)
# 積雪：色階 5 段×20 級，120 個月平均；極夜月份以前後月補
def snow(f):
    a = np.asarray(Image.open(f).convert('RGBA')).astype(int); c, d, e, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]; o = np.zeros(c.shape, np.float32); k = {240: 0, 210: 20, 180: 40, 150: 60}
    for q, s in k.items(): m = (d == q) & (al > 0) & (c == 240); o[m] = s + e[m] - 127
    m = (d < 140) & (al > 0); o[m] = 90; o[(c == 255) & (d == 0) & (al > 0)] = 100; return o
S = np.stack([np.mean([snow(f'{X}snow/{y}-{m:02d}.png') for y in range(2011, 2021)], 0) for m in range(1, 13)]); la = 90 - (np.arange(1024) + .5) * 180 / 1024
for m in (0, 1, 10, 11): q = np.minimum(S[2], S[9]); n = la > 60; S[m][n] = np.maximum(S[m][n], q[n])
for m in (4, 5, 6, 7): q = np.minimum(S[3], S[8]); n = la < -60; S[m][n] = np.maximum(S[m][n], q[n])
sn = np.clip(res(ndi.gaussian_filter(S.mean(0), .5), 90., 360 / 2048), 0, 100)
im = Image.new('L', (W * 2, H * 2)); dr = ImageDraw.Draw(im)
def draw(f):
    for ft in json.load(open(X + f, encoding='utf8'))['features']:
        G = ft['geometry']; P = [G['coordinates']] if G['type'] == 'Polygon' else G['coordinates']
        for p in P:
            for i, ring in enumerate(p):
                a = np.array([c[:2] for c in ring]); x = ((a[:, 0] + 27) % 360) / 360 * W * 2; y = (YN - mil(np.clip(a[:, 1], -80, 84))) / (YN - YS) * H * 2
                if x.max() - x.min() > W: x = np.where(x < W, x + W * 2, x)
                for s in ((0,) if x.max() <= W * 2 else (0, -W * 2)): dr.polygon(list(zip((x + s).tolist(), y.tolist())), fill=0 if i else 255)
draw('glaciers.geojson'); draw('shelves.geojson'); ice = np.asarray(im, np.float32).reshape(H, 2, W, 2).mean((1, 3)) / 255; ice[(lat < -72)[:, None] & (g > 0)] = 1
Gs = np.where(ice > .5, 230, np.minimum(sn * 2, 200)); print('snow/ice', round(time.time() - t0, 1), 's; ice Mkm2 (>-60)', (ice * g)[lat > -60].sum() / 1e6)
# 土壤：FAO/UNESCO 世界數位土壤圖的主要土類，合併為 16 類
N = ['磚紅壤 F,N', '紅黃壤 A', '淋溶土 L,W', '黑土 C,H,K,M', '灰化土 P,D', '始成土 B', '薄層石質 I,E,U,RK', '沙土 Q,R,DS', '荒漠土 X,Y', '鹽鹼土 Z,S,ST', '沖積土 J', '濕土 G', '泥炭 O', '火山灰 T', '黏裂土 V', '永凍 x']; GI = {k: i + 1 for i, n in enumerate(N[:15]) for k in n.split()[1].split(',')}
z = zipfile.ZipFile(X + 'DSMW.zip'); b = z.read('DSMW.dbf'); n, h, l = struct.unpack_from('<IHH', b, 4); F = {}; o = 32; q = 1
while b[o] != 13: F[b[o:o + 11].split(b'\0')[0].decode()] = (q, b[o + 16]); q += b[o + 16]; o += 32
q, w = F['DOMSOI']; code = [b[h + i * l + q:h + i * l + q + w].decode('latin1').strip() for i in range(n)]
def grp(c): return 0 if c in ('WR', 'GL', 'ND', '') else 16 if len(c) == 2 and c[1] == 'x' and c[0] in 'RGBOJ' else GI.get(c) or GI.get(c[0], 0)
sh = z.read('DSMW.shp'); o = 100; rec = []
for i in range(n):
    L_ = struct.unpack_from('>i', sh, o + 4)[0] * 2; p = o + 8; o = p + L_
    if struct.unpack_from('<i', sh, p)[0] != 5: continue
    x0, y0, x1, y1 = struct.unpack_from('<4d', sh, p + 4); k, m = struct.unpack_from('<2i', sh, p + 36); pr = list(struct.unpack_from(f'<{k}i', sh, p + 44)) + [m]; pt_ = np.frombuffer(sh, '<f8', m * 2, p + 44 + 4 * k).reshape(-1, 2); rec.append(((x1 - x0) * (y1 - y0), grp(code[i]) if code[i] != 'WR' else 99, [pt_[pr[j]:pr[j + 1]] for j in range(k)]))
im = Image.new('L', (W, H)); dr = ImageDraw.Draw(im)
for _, c, R_ in sorted(rec, key=lambda r: -r[0]):   # 大的先畫，島中島由較小的多邊形覆蓋
    for a in R_:
        if ((a[1:, 0] - a[:-1, 0]) * (a[1:, 1] + a[:-1, 1])).sum() < 0: continue   # 內環
        x = ((a[:, 0] + 27) % 360) / 360 * W; y = (YN - mil(np.clip(a[:, 1], -80, 84))) / (YN - YS) * H
        if x.max() - x.min() > W / 2: x = np.where(x < W / 2, x + W, x)
        for s_ in ((0,) if x.max() <= W else (0, -W)): dr.polygon(list(zip((x + s_).tolist(), y.tolist())), fill=c if c else 98)
K = np.asarray(im); e = (K == 0) | (K == 99); d, j = ndi.distance_transform_edt(e, return_indices=True); SO = np.where(d <= 7, K[tuple(j)], 0); SO = np.where(SO > 16, 0, SO).astype(np.uint8); SO[lat < -56] = 0; SO[ice > .5] = 0; print('soil', round(time.time() - t0, 1), 's')
best = np.zeros((H, W), np.float32); O = SO.copy()
for c in range(17): v = ndi.uniform_filter((SO == c).astype(np.float32), 3, mode=('nearest', 'wrap')) + (SO == c) * .12; z = v > best; O[z] = c; best[z] = v[z]
b = io.BytesIO(); Image.fromarray(np.dstack([np.clip(R, 0, 255).round(), Gs.round(), O * 8.]).astype(np.uint8)).save(b, 'PNG', optimize=True); open('data/extra.js', 'w').write('window.EXTRA="data:image/png;base64,' + base64.b64encode(b.getvalue()).decode() + '";'); print('MB', len(b.getvalue()) / 1e6, round(time.time() - t0, 1), 's')
ok = lat > -56; T = g[ok].sum(); print({'無資料': round(g[ok][O[ok] == 0].sum() / T * 100, 1), **{n: round(g[ok][O[ok] == i + 1].sum() / T * 100, 1) for i, n in enumerate(N)}})
at = lambda x, y: (int((YN - mil(y)) / (YN - YS) * H), int(((x + 27) % 360) / 360 * W))
for n, x, y in [('台北', 121.5, 25.03), ('巴黎', 2.35, 48.85), ('撒哈拉', 10, 24), ('開羅', 31.2, 30.05), ('基輔', 31, 49.5), ('剛果', 23, 0), ('莫斯科', 37.6, 55.75), ('雅庫次克', 129, 63), ('格陵蘭', -40, 72), ('玉山', 120.96, 23.47), ('德干', 77, 20), ('札幌', 141.3, 43)]: i = at(x, y); print(n, '燈', round(float(R[i])), '雪', round(float(sn[i])), '冰', ice[i] > .5, N[O[i] - 1] if O[i] else '-', end='; ')
Lr = np.radians(lat); lx = np.radians(((np.arange(W) + .5) / W * 360 - 27 + 180) % 360 - 180); print()
for n, x, y in [('格陵蘭冰原', -41, 73), ('加拿大埃爾斯米爾島', -76, 80.5), ('斯瓦巴群島', 18, 78.8), ('冰島瓦特納冰原', -16.8, 64.4), ('阿拉斯加聖伊萊亞斯山', -140.5, 60.4), ('喀喇崑崙', 76.5, 35.8), ('巴塔哥尼亞南冰原', -73.4, -49.5), ('阿爾卑斯', 8, 46.4), ('南極大陸東部', 80, -76), ('喜馬拉雅東段', 87, 28), ('天山', 80, 42.1), ('新地島', 62, 75.8)]:
    d = 6371 * np.arccos(np.clip(np.sin(Lr[:, None]) * math.sin(math.radians(y)) + np.cos(Lr[:, None]) * math.cos(math.radians(y)) * np.cos(lx[None] - math.radians(x)), -1, 1)); print(n, x, y, round((ice * np.maximum(g, 0))[d < 250].sum()), end='; ')
# 礦場
z = zipfile.ZipFile(X + 'mines.zip'); db = sqlite3.connect(':memory:'); tmp = X + '_f.gpkg'; open(tmp, 'wb').write(z.read('data/facilities.gpkg')); db = sqlite3.connect(tmp); t, c = db.execute('select table_name,column_name from gpkg_geometry_columns').fetchone(); rows = db.execute(f'select "{c}",facility_name,facility_type,primary_commodity,commodities_products,GID_0,activity_status from "{t}"').fetchall(); db.close(); os.remove(tmp)
def pt(b):
    if len(b) < 29: return None
    k = (b[3] >> 1) & 7; o = 8 + [0, 32, 48, 48, 64][k]; ty = struct.unpack_from('<I', b, o + 1)[0] % 1000; return struct.unpack_from('<2d', b, o + 5 if ty == 1 else o + 14) if ty in (1, 4) else None
print('\n', collections.Counter(r[2] for r in rows).most_common(8), collections.Counter(r[6] for r in rows).most_common(6)); M = []; miss = 0; prod = collections.Counter()
for r in rows:
    p = pt(r[0]) if r[0] else None
    if r[3] == 'Processing' or 'ine' not in (r[2] or ''): continue
    if not p or not all(map(math.isfinite, p)): miss += 1; continue
    q = [x.strip() for x in (r[4] or '').replace(';', ',').split(',') if x.strip()]; prod.update(q); M.append([r[1], r[3], q, round(p[0], 3), round(p[1], 3), r[5]])
print(len(M), 'miss', miss, collections.Counter(m[1] for m in M), collections.Counter(m[5] for m in M).most_common(25)); print(prod.most_common(120))
# 主要礦種編號與產品中文名
CAT={'Coal':0,'Iron':1,'Copper':2,'Gold':3,'Silver':4,'Zinc':5,'Nickel':6,'Aluminium':7}
Z=[('coke|coal|lignite|anthracite|pulverized|^pci','煤'),('iron|steel|rebar|wire rod','鐵'),('gold','金'),('silver','銀'),('cop+er','銅'),('zinc','鋅'),('lead','鉛'),('nickel','鎳'),('bauxite|alumin','鋁'),('molyb','鉬'),('cobalt','鈷'),('pgm|platinum|palladium|rhodium|ruthenium|iridium','鉑族金屬'),('mangan','錳'),('ilmenite|rutile|leucoxene','鈦礦'),('zircon|zicron','鋯石'),('phosph','磷礦'),('diamond','鑽石'),('^tin$','錫'),('chrom','鉻'),('uranium','鈾'),('lithium|spodumene','鋰'),('niobium','鈮'),('monazite','稀土（獨居石）'),('potash','鉀鹽'),('limestone|dolomite','石灰石'),('kaolin','高嶺土'),('tellurium','碲'),('antimony','銻'),('fluorspar','螢石'),('nepheline','霞石'),('sulph|sulf|pyrite','硫')]
OUT = []
for n, c, q, x, y, _ in M:
    z=[]
    for p in q:
        for r,t in Z:
            if re.search(r,p.lower()):
                if t not in z:z.append(t)
                break
    if abs(x)>180 or abs(y)>84: continue
    OUT.append([n,CAT.get(c,8),'、'.join(z[:6]),x,y])
open('data/mines.js', 'w', encoding='utf8').write('window.MINES=' + json.dumps(OUT, ensure_ascii=False, separators=(',', ':')) + ';')

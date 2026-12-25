"""CRU TS 氣溫、GPCC 降雨、GLC_FCS30D 樹木覆蓋率 → data/climate.js
PNG 通道：R = (年均溫+32)×4（0 = 無資料）、G = 柯本分類編號×8、B = 樹木覆蓋率%×2.55
原始檔放 raw/climate/（網址見 README）。加參數 stats 會列出核對數字與排名。"""
import gzip, io, os, sys, math, json, base64, time
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.io import netcdf_file
Image.MAX_IMAGE_PIXELS = None; os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); t0 = time.time()
W = 4096; H = np.load('raw/ids.npy', mmap_mode='r').shape[0]; mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + .4 * math.radians(d))); YN, YS = mil(84), mil(-80)
lat = np.degrees(2.5 * (np.arctan(np.exp(.8 * (YN - (np.arange(H) + .5) / H * (YN - YS)))) - math.pi / 4)); lon = ((np.arange(W) + .5) / W * 360 - 27 + 180) % 360
E = np.load('raw/merc4.npy', mmap_mode='r'); print('elev', E.shape, E.dtype)
n_ = E.shape[0]; ym = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n_ - .5; xm = lon / 360 * n_ - .5  # Web Mercator → 本圖投影
E = np.maximum(ndi.map_coordinates(np.asarray(E, np.float32), np.meshgrid(ym, xm, indexing='ij'), order=1, mode='grid-wrap'), 0)
def cru(d):
    a = np.array(gzip.open(f'raw/climate/cru_ts4.10.{d}.tmp.dat.gz', 'rb').read().split(), np.float32).reshape(120, 360, 720)
    a[a < -900] = np.nan; return a.reshape(10, 12, 360, 720).sum(0)[:, ::-1] / 10
T = sum(cru(d) for d in ('1991.2000', '2001.2010', '2011.2020')) / 30
LAPSE = 5.5e-3; iy = np.clip(((90 - lat) * 2).astype(int), 0, 359); ix = np.clip((lon * 2).astype(int), 0, 719); land = np.isfinite(T[0])
s = np.zeros((360, 720)); n = np.zeros((360, 720)); I = (np.repeat(iy[:, None], W, 1), np.repeat(ix[None], H, 0)); m = E > 0; np.add.at(s, (I[0][m], I[1][m]), E[m]); np.add.at(n, (I[0][m], I[1][m]), 1); Z = s / np.maximum(n, 1)
idx = ndi.distance_transform_edt(~land, return_distances=False, return_indices=True)
def res(a, st, y0=90.):
    Y, X = np.meshgrid((y0 - lat) / st - .5, lon / st - .5, indexing='ij'); return ndi.map_coordinates(a, [np.clip(Y, 0, a.shape[0] - 1), X], order=1, mode='grid-wrap').astype(np.float32)
TM = np.stack([res((t + LAPSE * Z)[tuple(idx)], .5) - LAPSE * E for t in T]).astype(np.float32)
nc = netcdf_file(io.BytesIO(gzip.open('raw/density/gpcc_025.nc.gz').read()), mmap=False); P = np.array(nc.variables['precip'][:], np.float32); bad = (P[0] < 0) | (P[0] > 1e5); j = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
PM = np.stack([np.maximum(res(p[tuple(j)], .25), 0) for p in P]); print('T,P', round(time.time() - t0, 1), 's')
# 柯本分類（Beck et al. 2018 的規則）
K = ['', 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Csc', 'Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb', 'Cfc', 'Dsa', 'Dsb', 'Dsc', 'Dsd', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF']; N = {c: i for i, c in enumerate(K)}
MAT, MAP, hot, cold, m10 = TM.mean(0), PM.sum(0), TM.max(0), TM.min(0), (TM > 10).sum(0); a, w = TM[[3, 4, 5, 6, 7, 8]].mean(0), TM[[9, 10, 11, 0, 1, 2]].mean(0); nh = a >= w
pa, pw = PM[[3, 4, 5, 6, 7, 8]], PM[[9, 10, 11, 0, 1, 2]]; q = lambda f, su: np.where(nh == su, f(pa, 0), f(pw, 0)); S, Wi = q(np.sum, True), q(np.sum, False); sd, sw, wd, ww = q(np.min, True), q(np.max, True), q(np.min, False), q(np.max, False); dry = PM.min(0)
th = 10 * np.where(Wi > .7 * MAP, 2 * MAT, np.where(S > .7 * MAP, 2 * MAT + 28, 2 * MAT + 14)); C = np.zeros((H, W), np.uint8)
B = MAP < th; A = ~B & (cold >= 18); Cc = ~B & ~A & (hot > 10) & (cold > 0); D = ~B & ~A & (hot > 10) & (cold <= 0); Ee = ~B & ~A & (hot <= 10)
B &= hot > 10; Ee = hot <= 10
def put(m, c): C[m] = N[c]
put(A, 'Aw'); put(A & (dry >= 100 - MAP / 25), 'Am'); put(A & (dry >= 60), 'Af')
for d, m in (('BW', B & (MAP < th / 2)), ('BS', B & (MAP >= th / 2))): put(m & (MAT >= 18), d + 'h'); put(m & (MAT < 18), d + 'k')
ds = (sd < 40) & (sd < ww / 3); dw = wd < sw / 10; both = ds & dw; ds &= ~both | (S <= Wi); dw &= ~both | (S > Wi)
for g, m in (('C', Cc), ('D', D)):
    for f, u in (('s', ds), ('w', dw & ~ds), ('f', ~ds & ~dw)):
        x = m & u; put(x, g + f + 'c'); g == 'D' and put(x & (cold < -38), g + f + 'd'); put(x & (m10 >= 4), g + f + 'b'); put(x & (hot >= 22), g + f + 'a')
put(Ee, 'ET'); put(Ee & (hot <= 0), 'EF'); C[lat < -60] = N['EF']; assert C.min() > 0
best = np.zeros((H, W)); O = C.copy()
for c in range(1, 31): v = ndi.uniform_filter((C == c).astype(np.float32), 3, mode=('nearest', 'wrap')) + (C == c) * .12; z = v > best; O[z] = c; best[z] = v[z]
C = O; R = np.clip(np.round((MAT + 32) * 4), 1, 255); R[lat < -60] = 0
np.savez_compressed('raw/climate/grid.npz', T=MAT, C=C, R=R.astype(np.uint8)); print('climate', round(time.time() - t0, 1), 's')
g = np.load('raw/density/grid.npz')['LA'].astype(float); ok = lat > -60; txt = open('data/countries.js', encoding='utf8').read(); city = json.JSONDecoder().raw_decode(txt, txt.index('[', txt.index('window.CITIES')))[0]
tot = g[ok].sum(); sh = {c: g[ok][C[ok] == i].sum() / tot * 100 for c, i in N.items() if i}; print('land', tot / 1e6, 'mean T', (MAT * g)[ok].sum() / tot); print({c: round(v, 2) for c, v in sh.items()}); print({x: round(sum(v for c, v in sh.items() if c[0] == x), 1) for x in 'ABCDE'})
at = lambda x, y: (int((YN - mil(y)) / (YN - YS) * H), int(((x + 27) % 360) / 360 * W))
for c, x, y in [('台北', 121.5, 25.03), ('高雄', 120.3, 22.63), ('玉山', 120.96, 23.47), ('東京', 139.7, 35.7), ('倫敦', -.1, 51.5), ('羅馬', 12.5, 41.9), ('開羅', 31.2, 30), ('新加坡', 103.8, 1.35), ('莫斯科', 37.6, 55.75), ('北京', 116.4, 39.9), ('雪梨', 151, -33.8), ('拉薩', 91.1, 29.65), ('雅庫次克', 129.7, 62), ('孟買', 72.9, 19.1), ('紐約', -74.2, 40.8), ('奈洛比', 36.8, -1.3), ('昆明', 102.7, 25)]: i = at(x, y); print(c, round(float(MAT[i]), 1), K[C[i]], end='; ')
print()
L = np.radians(lat); lx = np.radians(((np.arange(W) + .5) / W * 360 - 27 + 180) % 360 - 180)
def disk(A, R):
    cs = np.concatenate([np.zeros((H, 1)), np.cumsum(np.hstack([A] * 3), 1)], 1); o = np.zeros((H, W)); c = np.arange(W) + W; R /= 6371
    for i in range(0, H, 3):
        if abs(L[i]) > 1.35: continue
        for j in np.nonzero(abs(L - L[i]) < R)[0]:
            q = (math.cos(R) - math.sin(L[i]) * math.sin(L[j])) / (math.cos(L[i]) * math.cos(L[j]))
            if q < 1: w = int(math.acos(q) / (2 * math.pi) * W); o[i] += cs[j, c + w + 1] - cs[j, c - w]
    return o
def top(m, n, sep, f):
    m = m.copy()
    for _ in range(n):
        i, j = np.unravel_index(m.argmax(), m.shape); d = lambda y, x: 6371 * np.arccos(np.clip(np.sin(y) * np.sin(L[i]) + np.cos(y) * np.cos(L[i]) * np.cos(x - lx[j]), -1, 1))
        print(' ', round(math.degrees(lx[j]), 2), round(math.degrees(L[i]), 2), f(m[i, j]), [c[0] for c in sorted(city, key=lambda c: d(math.radians(c[2]), math.radians(c[1])))[:3]]); m[d(L[:, None], lx[None]) < sep] = -1e9
if 'stats' in sys.argv:
    la = disk(g, 150); mt = np.where(la > .5 * math.pi * 150 ** 2, disk(MAT * g, 150) / np.maximum(la, 1), np.nan)
    print('熱'); top(np.nan_to_num(mt, nan=-1e9), 9, 700, lambda v: round(v, 1)); print('冷'); top(np.nan_to_num(-mt, nan=-1e9), 8, 900, lambda v: round(-v, 1))
f = 'raw/climate/tree_2022_1km.tif'
if os.path.getsize(f) < 130e6 or 'notree' in sys.argv: print('森林檔未完成，略過'); sys.exit()
im = Image.open(f); nx, ny = im.size; d = 360 / nx; top_ = 87.36999412; F = np.zeros((ny // 5, nx // 5), np.float32); ST = 1280
for y in range(0, ny // 5 * 5, ST):
    b = np.asarray(im.crop((0, y, nx, min(y + ST, ny // 5 * 5))), np.float32); b[b > 100] = 0; F[y // 5:y // 5 + b.shape[0] // 5] = b.reshape(b.shape[0] // 5, 5, nx // 5, 5).mean((1, 3))
Y, X = np.meshgrid((top_ - lat) / (d * 5) - .5, lon / (d * 5) - .5, indexing='ij'); F = ndi.map_coordinates(F, [np.clip(Y, 0, F.shape[0] - 1), X], order=1, mode='grid-wrap'); F[(lat < -56)] = 0
G = np.clip(np.round(F * 2.55), 0, 255); print('forest Mkm2', (F * g / 100).sum() / 1e6, 'max', F.max(), round(time.time() - t0, 1), 's')
b = io.BytesIO(); Image.fromarray(np.dstack([R, C * 8, G]).astype(np.uint8)).save(b, 'PNG', optimize=True); open('data/climate.js', 'w').write('window.CLIMATE="data:image/png;base64,' + base64.b64encode(b.getvalue()).decode() + '";'); print('MB', len(b.getvalue()) / 1e6)
if 'stats' in sys.argv:
    for n_, x, y in [('台灣中央', 121.2, 23.9), ('亞馬遜', -62, -4), ('撒哈拉', 10, 24), ('剛果', 23, 0), ('芬蘭', 27, 63), ('愛荷華', -94, 42)]: print(n_, round(float(F[at(x, y)])), end='; ')
    print(); top(disk(F * g / 100, 250), 18, 900, lambda v: round(v / 1e4, 1))
print(round(time.time() - t0, 1), 's')

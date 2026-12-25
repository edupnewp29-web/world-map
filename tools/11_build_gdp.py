"""Kummu 等人 GDP 網格 → data/gdp.js（raw/gdp/ 由 10_fetch_gdp.py 下載）
PNG 通道：R = GDP 密度 12×log2(1+萬美元/km²)、G = 人均 GDP 24×log2(1+千美元)（0 = 無資料）、B = 0
皆為 2024 年、購買力平價、2021 年不變價國際元。加參數 stats 列出核對數字。"""
import sqlite3, struct, os, sys, math, json, io, base64, zlib, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); t0 = time.time()
Z = np.load('raw/density/grid.npz'); LA = Z['LA'].astype(np.float32); H, W = LA.shape; mil = lambda d: 1.25 * np.log(np.tan(math.pi / 4 + .4 * np.radians(d))); YN, YS = mil(84.), mil(-80.)
lat = np.degrees(2.5 * (np.arctan(np.exp(.8 * (YN - (np.arange(H) + .5) / H * (YN - YS)))) - math.pi / 4)); lon = ((np.arange(W) + .5) / W * 360 - 27 + 180) % 360
# 人均 GDP：縣市／省多邊形直接畫到本圖投影
db = sqlite3.connect('raw/gdp/polyg_adm2_gdp_perCapita_1990_2024.gpkg'); vals = [np.nan]; im = Image.new('I', (W, H), 0); dr = ImageDraw.Draw(im); im2 = Image.new('I', (W, H), 0); names = {}
def rings(b):
    k = (b[3] >> 1) & 7; o = 8 + [0, 32, 48, 48, 64][k]
    def poly(o):
        e = '<' if b[o] else '>'; n = struct.unpack_from(e + 'I', b, o + 5)[0]; o += 9; R = []
        for _ in range(n): m = struct.unpack_from(e + 'I', b, o)[0]; R.append(np.frombuffer(b, e + 'f8', m * 2, o + 4).reshape(-1, 2)); o += 4 + m * 16
        return R, o
    if struct.unpack_from('<I', b, o + 1)[0] % 1000 == 3: yield poly(o)[0]; return
    n = struct.unpack_from('<I', b, o + 5)[0]; o += 9
    for _ in range(n): R, o = poly(o); yield R
rows = db.execute('select geom,"2024",iso3,NAME_2 from polyg_adm2_gdp_perCapita_1990_2024 where "2024" is not null').fetchall()
def bbox(b): a = struct.unpack_from('<4d', b, 8) if (b[3] >> 1) & 7 else (0, 9, 0, 9); return -(a[1] - a[0]) * (a[3] - a[2])
rows.sort(key=lambda r: bbox(r[0]))   # 大的先畫，小的（含飛地）蓋在上面，因此不需處理內環
for g, v, iso, nm in rows:
    vals.append(v); i = len(vals) - 1; names[i] = (iso, nm)
    for R in rings(g):
        p = R[0]; x = ((p[:, 0] + 27) % 360) / 360 * W; y = (YN - mil(np.clip(p[:, 1], -80, 84))) / (YN - YS) * H
        if x.max() - x.min() > W / 2: x = np.where(x < W / 2, x + W, x)
        for s in ((0,) if x.max() <= W else (0, -W)): dr.polygon(list(zip((x + s).tolist(), y.tolist())), fill=i)
I = np.asarray(im); vals = np.array(vals, np.float32); print('adm2', len(vals), round(time.time() - t0, 1), 's')
def near(mask, val, maxd):
    d, j = ndi.distance_transform_edt(~mask, return_indices=True); return np.where(d <= maxd, val[tuple(j)], 0)
I = near(I > 0, I, 6); PC = np.where(I > 0, vals[I], 0)
K = I.copy(); PCs = ndi.gaussian_filter(PC, .6); PC = np.where(PC > 0, np.maximum(PCs, 1), 0)
# GDP 總額：5 角分網格，讀最後一個波段（2024）
def tiff_last(f):
    b = open(f, 'rb').read(); o = struct.unpack_from('<I', b, 4)[0]; n = struct.unpack_from('<H', b, o)[0]; T = {}
    sz = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8, 16: 8}; ch = {1: 'B', 3: 'H', 4: 'I', 12: 'd', 16: 'Q'}
    for k in range(n):
        tg, ty, c = struct.unpack_from('<HHI', b, o + 2 + k * 12); q = o + 10 + k * 12
        if c * sz.get(ty, 1) > 4: q = struct.unpack_from('<I', b, q)[0]
        T[tg] = b[q:q + c] if ty == 2 else struct.unpack_from(f'<{c}{ch[ty]}', b, q) if ty in ch else None
    w, h, spp = T[256][0], T[257][0], T[277][0]; tile = 322 in T; tw, tl = (T[322][0], T[323][0]) if tile else (w, T[278][0]); off, cnt = (T[324], T[325]) if tile else (T[273], T[279])
    planar = T.get(284, (1,))[0]; pred = T.get(317, (1,))[0]; comp = T[259][0]; typ = {(3, 32): 'f4', (3, 64): 'f8', (1, 32): 'u4', (2, 32): 'i4'}[(T.get(339, (1,))[0], T[258][0])]; bps = int(typ[1]); nx, ny = -(-w // tw), -(-h // tl); print('tif', w, h, 'spp', spp, 'planar', planar, 'comp', comp, 'pred', pred, typ, 'tile', tw, tl, 'scale', T.get(33550), 'org', T.get(33922), 'nodata', T.get(42113)); s0 = (spp - 1) * nx * ny if planar == 2 else 0; m = 1 if planar == 2 else spp; out = np.zeros((h, w), typ)
    for t in range(nx * ny):
        d = b[off[s0 + t]:off[s0 + t] + cnt[s0 + t]]; ty_, tx = divmod(t, nx); rl = tl if tile else min(tl, h - ty_ * tl)
        if not d: continue
        d = zlib.decompress(d) if comp in (8, 32946) else lzw(d) if comp == 5 else d; a = np.frombuffer(d, np.uint8)[:rl * tw * m * bps].reshape(rl, tw * m * bps)
        if pred == 3: a = a.copy(); [np.add.accumulate(a[:, c::m], axis=1, out=a[:, c::m]) for c in range(m)]; a = a.reshape(rl, bps, tw * m)[:, ::-1].transpose(0, 2, 1).reshape(rl, tw * m * bps)
        v = np.frombuffer(np.ascontiguousarray(a).tobytes(), '<' + typ).reshape(rl, tw, m)
        if pred == 2: v = np.cumsum(np.frombuffer(np.ascontiguousarray(a).tobytes(), '<u4').reshape(rl, tw, m), axis=1, dtype=np.uint32).view('<' + typ)
        v = v[:, :, -1]; q = out[ty_ * tl:(ty_ + 1) * tl, tx * tw:(tx + 1) * tw]; q[:] = v[:q.shape[0], :q.shape[1]]
    return out, T
def lzw(d):
    o = bytearray(); tab = [bytes([i]) for i in range(256)] + [b'', b'']; base = tab[:]; nb = 9; acc = cnt = 0; prev = None
    for c in d:
        acc = (acc << 8 | c) & 0xffffffff; cnt += 8
        while cnt >= nb:
            k = acc >> (cnt - nb) & ((1 << nb) - 1); cnt -= nb
            if k == 256: tab = base[:]; nb = 9; prev = None; continue
            if k == 257: return bytes(o)
            if prev is None: s = tab[k]
            else: s = tab[k] if k < len(tab) else prev + prev[:1]; tab.append(prev + s[:1])
            o += s; prev = s; n = len(tab); nb = 9 if n < 511 else 10 if n < 1023 else 11 if n < 2047 else 12
    return bytes(o)
if __name__ == '__main__':
    f = 'raw/gdp/rast_gdpTot_1990_2024_5arcmin.tif'
    if not os.path.exists(f): print('總額檔未完成'); sys.exit()
    G, T = tiff_last(f); G = np.where(np.isfinite(G) & (G > 0) & (G < 1e15), G, 0).astype(np.float64); print('world GDP', G.sum() / 1e12, 'T', round(time.time() - t0, 1), 's'); h, w = G.shape; st = 360 / w; top = T[33922][4]
    ed = np.radians(np.clip(top - np.arange(h + 1) * st, -90, 90)); ar = 6371. ** 2 * (np.sin(ed[:-1]) - np.sin(ed[1:])) * math.radians(st); S = ndi.gaussian_filter(G, .7, mode=('nearest', 'wrap'))
    Y, X = np.meshgrid((top - lat) / st - .5, lon / st - .5, indexing='ij'); D = ndi.map_coordinates(S / ar[:, None], [np.clip(Y, 0, h - 1), X], order=1, mode='grid-wrap')
    KM = (6371. ** 2 * np.diff(-np.sin(2.5 * (np.arctan(np.exp(.8 * (YN - np.arange(H + 1) / H * (YN - YS)))) - math.pi / 4))) * 2 * math.pi / W)[:, None]; frac = np.clip(ndi.gaussian_filter(LA / KM, 1.1), .15, 1); print('sum on grid', (D * KM).sum() / 1e12); D2 = D / frac
    R = np.clip(np.round(12 * np.log2(1 + D2 / 1e4)), 0, 255); Gc = np.where(PC > 0, np.clip(np.round(24 * np.log2(1 + PC / 1e3)), 1, 255), 0); b = io.BytesIO(); Image.fromarray(np.dstack([R, Gc, Gc * 0]).astype(np.uint8)).save(b, 'PNG', optimize=True)
    open('data/gdp.js', 'w').write('window.GDPG="data:image/png;base64,' + base64.b64encode(b.getvalue()).decode() + '";'); print('MB', len(b.getvalue()) / 1e6, 'max', D2.max(), PC.max(), round(time.time() - t0, 1), 's')
    if 'stats' not in sys.argv: sys.exit()
    at = lambda x, y: (int((YN - mil(y)) / (YN - YS) * H), int(((x + 27) % 360) / 360 * W))
    for n, x, y in [('台北', 121.5, 25.03), ('上海', 121.45, 31.2), ('蘭州', 103.8, 36.05), ('東京', 139.7, 35.7), ('紐約', -74, 40.75), ('奧斯陸', 10.75, 59.9), ('巴特那', 85.1, 25.6), ('孟買', 72.9, 19.1), ('金夏沙', 15.3, -4.35), ('撒哈拉', 10, 24)]: i = at(x, y); print(n, round(D2[i] / 1e4), '萬/km²', round(float(PC[i])), names.get(int(K[i])), end='; ')
    print(); Lr = np.radians(lat); lx = np.radians(((np.arange(W) + .5) / W * 360 - 27 + 180) % 360 - 180); txt = open('data/countries.js', encoding='utf8').read(); city = json.JSONDecoder().raw_decode(txt, txt.index('[', txt.index('window.CITIES')))[0]; A = D * KM; RR = 100 / 6371
    cs = np.concatenate([np.zeros((H, 1)), np.cumsum(np.hstack([A] * 3), 1)], 1); m = np.zeros((H, W)); c = np.arange(W) + W
    for i in range(0, H, 2):
        if abs(Lr[i]) > 1.2: continue
        for j in np.nonzero(abs(Lr - Lr[i]) < RR)[0]:
            q = (math.cos(RR) - math.sin(Lr[i]) * math.sin(Lr[j])) / (math.cos(Lr[i]) * math.cos(Lr[j]))
            if q < 1: u = int(math.acos(q) / (2 * math.pi) * W); m[i] += cs[j, c + u + 1] - cs[j, c - u]
    for _ in range(16):
        i, j = np.unravel_index(m.argmax(), m.shape); dd = lambda y, x: 6371 * np.arccos(np.clip(np.sin(y) * np.sin(Lr[i]) + np.cos(y) * np.cos(Lr[i]) * np.cos(x - lx[j]), -1, 1)); print(' ', round(math.degrees(lx[j]), 2), round(math.degrees(Lr[i]), 2), round(m[i, j] / 1e12, 2), '兆', [k[0] for k in sorted(city, key=lambda k: dd(math.radians(k[2]), math.radians(k[1])))[:3]]); m[dd(Lr[:, None], lx[None]) < 260] = 0
    print(round(time.time() - t0, 1), 's')

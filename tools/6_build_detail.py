"""產生放大用資料：data/vector.js（國界、湖泊、河流向量）與 data/detail/（1/16384 圖寬的分塊高度）"""
import json, math, os, re, io, base64, sys, time
from collections import defaultdict, Counter
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
Image.MAX_IMAGE_PIXELS = None
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + .4 * math.radians(d))); YN, YS = mil(84), mil(-80)
W, CH = 16384, 512; ids = np.load('raw/ids.npy'); HP, WP = ids.shape; H = HP * 4; Q = 1 << 20; YQ = H / W * Q
load = lambda n: json.load(open(f'raw/ne_{n}.geojson', encoding='utf8'))['features']
polys = lambda g: g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
def proj(r): return [((p[0] + 27) / 360 * Q, (YN - mil(max(-89, min(89, p[1])))) / (YN - YS) * YQ) for p in r]

def vector():
    C = sorted(load('50m_admin_0_countries'), key=lambda f: f['properties']['ADM0_A3']); idx = {f['properties']['ADM0_A3']: i + 1 for i, f in enumerate(C)}
    ALIAS = {'ESB': 'CYP', 'WSB': 'CYP', 'CNM': 'CYP', 'USG': 'CUB', 'KAB': 'KAZ', 'SPI': 'ARG'}
    meta, st = [], []
    def add(kind, a, pts, tol=9):
        q = [tuple(map(round, pts[0]))]
        for x, y in pts[1:-1]:
            if abs(x - q[-1][0]) + abs(y - q[-1][1]) >= tol: q.append((round(x), round(y)))
        q.append(tuple(map(round, pts[-1]))); o = [q[0]]
        for x, y in q[1:]:   # 差值必須放得進 16 位元
            n = max(1, math.ceil(max(abs(x - o[-1][0]), abs(y - o[-1][1])) / 30000)); a0, b0 = o[-1]
            for k in range(1, n + 1): o.append((round(a0 + (x - a0) * k / n), round(b0 + (y - b0) * k / n)))
        meta.append([kind, a, len(o), *o[0]])
        for p, r in zip(o, o[1:]): st.extend((r[0] - p[0], r[1] - p[1]))
    big = Image.new('L', (W, H)); d = ImageDraw.Draw(big); P = []
    for f in load('10m_admin_0_countries'):
        a = f['properties']['ADM0_A3']; i = idx.get(a) or idx.get(ALIAS.get(a), 0)
        for p in polys(f['geometry']): P.append((np.ptp([q[0] for q in p[0]]) * np.ptp([q[1] for q in p[0]]), i, p))
    for _, i, p in sorted(P, key=lambda t: -t[0]):
        for k, r in enumerate(p):
            xy = proj(r)
            if len(xy) < 4: continue
            cut = any(abs(q[0]) > 179.99 for q in r); add(1 if k else 0, i, xy)
            if not cut: meta[-1][0] += 10          # 10、11：外框線可直接描邊
            else:
                run = []
                for q, t in zip(r, xy):
                    if abs(q[0]) > 179.99 or q[1] < -89:
                        if len(run) > 1: add(2, i, run)
                        run = []
                    else: run.append(t)
                if len(run) > 1: add(2, i, run)
            for off in (0, Q): d.polygon([((x + off) / Q * W, y / Q * W) for x, y in xy], fill=0 if k else 255)
    big.save('raw/land16.png')
    for f in load('10m_lakes'):
        if f['geometry']:
            for p in polys(f['geometry']):
                for k, r in enumerate(p): add(4 if k else 3, int(f['properties']['scalerank']), proj(r))
    # 河流：同名且相鄰的線段合成一條
    T = {}; nz = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^\x00-\x7f]', '', s)).strip()
    for x in open('tools/zh_terms.txt', encoding='utf8').read().split('\n')[12].split('|') + open('tools/zh_rivers.txt', encoding='utf8').read().replace('\n', '|').split('|'):
        if '=' in x: k, v = x.split('=', 1); T[k] = v; T.setdefault(nz(k), v)
    seg = defaultdict(list); un = []
    for f in load('10m_rivers_lake_centerlines'):
        g, p = f['geometry'], f['properties']; n = p['name']
        if not g: continue
        for l in (g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]):
            # 同名異河：依位置區分
            m = l[len(l) // 2]; o = {'Ou': '甌江' if m[0] > 115 else None, 'Min': '閩江' if m[0] > 115 else None, 'Zi': '子曲（瀾滄江上游）' if m[0] < 100 else None, 'Buh': '布哈河', 'Han': '漢水' if m[0] < 115 else '韓江' if m[0] < 120 else None, 'Red': '紅河（美國）'}.get(n)
            if n == 'Drau' and m[0] < 0: n = None
            if n: seg[o or T.get(n) or T.get(nz(n)) or n].append((l, int(p['scalerank']), n))
            else: un.append((l, int(p['scalerank'])))
    R = []; zh = 0
    for name, L in seg.items():
        g = list(range(len(L))); E = [np.array([l[0][0][:2], l[0][len(l[0]) // 2][:2], l[0][-1][:2]]) for l in L]
        def root(i):
            while g[i] != i: i = g[i]
            return i
        for i in range(len(L)):
            for j in range(i):
                if np.abs(E[i][:, None] - E[j][None]).max(-1).min() < 8: g[root(i)] = root(j)
        for r in {root(i) for i in range(len(L))}:
            m = [L[i] for i in range(len(L)) if root(i) == r]; cn = Counter()
            for l, *_ in m:
                for q in l[::3]:
                    k = ids[min(HP - 1, max(0, int((YN - mil(max(-79.9, min(83.9, q[1])))) / (YN - YS) * HP))), int(((q[0] + 27) % 360) / 360 * WP)]
                    if k: cn[int(k)] += 1
            tot = sum(cn.values()) or 1; R.append([name, m[0][2], min(x[1] for x in m), [k for k, v in cn.most_common(9) if v / tot > .02]]); zh += bool(re.search('[\u4e00-\u9fff]', name))
            for l, s, _ in m: add(20 + s, len(R), proj(l), 7)
    for l, s in un: add(20 + s, 0, proj(l), 7)
    pal = ['#ffffff', '#f7d678', '#9ccb86', '#f0a0b2', '#baa0d6', '#f4b27a', '#8ec4c8', '#e2c4a0', '#ced678', '#e88c80']
    col = {i + 1: '#f0f5fa' if f['properties']['ADM0_A3'] in ('ATA', 'GRL') else pal[int(f['properties']['MAPCOLOR9'])] for i, f in enumerate(C)}
    return dict(q=Q, col=col, riv=R, meta=meta, d=base64.b64encode(np.array(st, '<i2').tobytes()).decode()), zh

def init():
    global land, m4; land = np.asarray(Image.open('raw/land16.png')); m4 = np.load('raw/merc4.npy', mmap_mode='r')
def chunk(c):
    cx, cy = c; h = min(CH, H - cy * CH); L = land[cy * CH:cy * CH + h, cx * CH:cx * CH + CH]
    if not L.any(): return None
    P = 4; yy = YN - (np.arange(cy * CH - P, cy * CH + h + P) + .5) / H * (YN - YS); lat = 2.5 * (np.arctan(np.exp(.8 * yy)) - math.pi / 4)
    if math.degrees(lat[P]) < -58: return None
    my = (1 - np.log(np.tan(math.pi / 4 + lat / 2)) / math.pi) / 2 * W - .5; mx = (np.arange(cx * CH - P, cx * CH + CH + P) + .5) / W * W + (180 - 27) / 360 * W - .5
    y0, y1, x0, x1 = int(my[0]) - 2, int(my[-1]) + 4, int(mx[0]) - 2, int(mx[-1]) + 4
    b = np.empty((y1 - y0, x1 - x0), np.float32)
    for ty in range(y0 // 256, (y1 - 1) // 256 + 1):
        for tx in range(x0 // 256, (x1 - 1) // 256 + 1):
            f = f'raw/tiles6/{tx % 64}_{ty}.png'; ys, xs = max(y0, ty * 256), max(x0, tx * 256); ye, xe = min(y1, ty * 256 + 256), min(x1, tx * 256 + 256)
            if os.path.exists(f):
                t = np.asarray(Image.open(f).convert('RGB'), np.float32); t = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768; b[ys - y0:ye - y0, xs - x0:xe - x0] = t[ys - ty * 256:ye - ty * 256, xs - tx * 256:xe - tx * 256]
            else:
                Y, X = np.meshgrid((np.arange(ys, ye) + .5) / 4 - .5, (np.arange(xs, xe) + .5) / 4 - .5, indexing='ij'); b[ys - y0:ye - y0, xs - x0:xe - x0] = ndi.map_coordinates(m4, [np.clip(Y, 0, 4095), X % 4096], order=1, mode='grid-wrap')
    Y, X = np.meshgrid(my - y0, mx - x0, indexing='ij'); e = ndi.gaussian_filter(ndi.map_coordinates(b, [Y, X], order=1), .7)[P:-P, P:-P]
    v = np.clip(np.where(L > 0, np.round(e / 2) * 2, np.round(e / 16) * 16) + 12000, 0, 65535).astype(np.uint32)
    o = np.zeros((CH, CH, 3), np.uint8); o[:h] = np.stack([v >> 8, v & 255, L], -1); bio = io.BytesIO(); Image.fromarray(o).save(bio, 'WEBP', lossless=True, quality=40, method=3)
    s = f'window.HCH("{cx}_{cy}","data:image/webp;base64,{base64.b64encode(bio.getvalue()).decode()}");'; open(f'data/detail/{cx}_{cy}.js', 'w').write(s); return f'{cx}_{cy}', len(s)
if __name__ == '__main__':
    t = time.time(); V, zh = vector(); print('items', len(V['meta']), 'rivers', len(V['riv']), '中文名', zh, 'MB', len(V['d']) / 1e6, round(time.time() - t), 's', flush=True)
    m = np.zeros((4096, 4096), np.float32)
    for x in range(16):
        for y in range(16): q = np.asarray(Image.open(f'raw/tiles/{x}_{y}.png').convert('RGB'), np.float32); m[y * 256:y * 256 + 256, x * 256:x * 256 + 256] = q[..., 0] * 256 + q[..., 1] + q[..., 2] / 256 - 32768
    np.save('raw/merc4.npy', m); del m; os.makedirs('data/detail', exist_ok=True)
    with Pool(4, init) as p: r = [a for a in p.imap_unordered(chunk, [(x, y) for y in range(math.ceil(H / CH)) for x in range(W // CH)], 4) if a]
    V['ch'] = {a[0]: 1 for a in r}; open('data/vector.js', 'w', encoding='utf8').write('window.VEC=' + json.dumps(V, ensure_ascii=False, separators=(',', ':')) + ';')
    print('chunks', len(r), 'MB', sum(a[1] for a in r) / 1e6, 'max', max(a[1] for a in r) / 1e6, 'vector MB', os.path.getsize('data/vector.js') / 1e6, round(time.time() - t), 's')

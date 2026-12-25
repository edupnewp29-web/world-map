"""把資料檔重新壓縮並產生快速開啟用的小檔（在其他步驟之後執行）
 1. density／rain／climate／gdp／extra／map 的 PNG 改存無失真 WebP（像素完全相同）
 2. data/start.js：開啟畫面用的小地圖；data/mid.js：手機用的中解析地圖
 3. data/spot/欄_列.js：點選地點時才載入的分塊（五組圖層直向疊放，每塊 512 像素）
"""
import base64, io, os, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
D = Path(__file__).resolve().parent.parent / 'data'
LAY = ['density', 'rain', 'climate', 'gdp', 'extra']
RX = r'(data:image/(?:png|webp);base64,)([^"]+)'

def dec(b): return Image.open(io.BytesIO(base64.b64decode(b))).convert('RGB')
def uri(im, **k):
    b = io.BytesIO(); im.save(b, 'WEBP', **k); return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
def lossless(im, m=4): return uri(im, lossless=True, quality=60, method=m)

def shrink(f):
    s = (D / f'{f}.js').read_text('utf-8')
    def go(m):
        if 'webp' in m[1]: return m[0]
        a = dec(m[2]); u = lossless(a)
        assert np.array_equal(np.asarray(a), np.asarray(dec(u.split(',')[1]))), f
        return u if len(u) < len(m[0]) else m[0]
    t = re.sub(RX, go, s)
    (D / f'{f}.js').write_text(t, 'utf-8', newline='')
    return f, len(s), len(t)

def height(h, w, hh, q):
    """高度與陸地比例縮圖；q 為高度捨入單位（公尺）"""
    a = np.asarray(h).astype(np.float32); e = a[..., 0] * 256 + a[..., 1] - 12000
    r = lambda x: np.asarray(Image.fromarray(x).resize((w, hh), Image.BOX))
    e = (np.round(r(e) / q) * q + 12000).astype(np.uint16); l = np.round(r(a[..., 2]) / 5) * 5
    return Image.fromarray(np.dstack([e >> 8, e & 255, l]).astype(np.uint8))

def maps():
    s = (D / 'map.js').read_text('utf-8'); g = lambda k: re.search(rf'"{k}": "data:image/\w+;base64,([^"]+)"', s)[1]
    head = s[:s.index('"tex"')].split('=', 1)[1]; t, h, i = dec(g('tex')), dec(g('height')), dec(g('ids'))
    for n, tw, hw, q, tq in (('start', 2048, 1024, 20, 72), ('mid', 4096, 2048, 4, 78)):
        o = f'"tex": "{uri(t.resize((tw, round(tw * t.height / t.width)), Image.LANCZOS), quality=tq, method=5)}", "height": "{lossless(height(h, hw, round(hw * h.height / h.width), q), 5)}"'
        o = f'window.MAP={head}{o}, "ids": "{lossless(i, 6)}"}};' if n == 'start' else f'window.MAPX({{{o}}});'
        (D / f'{n}.js').write_text(o, 'utf-8', newline='')
    # 原尺寸檔改為載入後呼叫，國家編號已在 start.js
    (D / 'full.js').write_text(f'window.MAPX({{"tex": "data:image/jpeg;base64,{g("tex")}", "height": "{re.search(chr(34) + "height" + chr(34) + ": " + chr(34) + "([^" + chr(34) + "]+)", s)[1]}"}});', 'utf-8', newline='')

def spot(k):
    c, r = k; A = [np.load(D / f'_{f}.npy', mmap_mode='r')[r * 512:r * 512 + 512, c * 512:c * 512 + 512] for f in LAY]
    o = np.zeros((2560, 512, 3), np.uint8)
    for i, a in enumerate(A): o[i * 512:i * 512 + a.shape[0]] = a
    p = D / 'spot' / f'{c}_{r}.js'; p.write_text(f'window.SPOT("{c}_{r}","{lossless(Image.fromarray(o))}");', 'utf-8', newline=''); return p.stat().st_size

if __name__ == '__main__':
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as ex:
        for f, a, b in ex.map(shrink, LAY + ['map']): print(f'{f}: {a / 1e6:.2f} -> {b / 1e6:.2f} MB', flush=True)
        maps()
        for f in LAY: np.save(D / f'_{f}.npy', np.asarray(dec(re.search(RX, (D / f'{f}.js').read_text('utf-8'))[2])))
        (D / 'spot').mkdir(exist_ok=True); z = list(ex.map(spot, [(c, r) for c in range(8) for r in range(5)]))
        for f in LAY: (D / f'_{f}.npy').unlink()
    print('spot', len(z), 'max', max(z), 'sum', sum(z)); print({n: (D / f'{n}.js').stat().st_size for n in ('start', 'mid', 'full')})

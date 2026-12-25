"""raw/sat/ → data/sat/（1/32768 圖寬、2048 像素分塊 JPEG）與 data/sat/base.js（8192 寬全圖）"""
import os, math, io, base64, time
import numpy as np
from PIL import Image
from multiprocessing import Pool
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); W = 32768; CH = 2048
H = np.load('raw/ids.npy', mmap_mode='r').shape[0] * W // np.load('raw/ids.npy', mmap_mode='r').shape[1]; mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + .4 * math.radians(d))); YN, YS = mil(84), mil(-80)
T = {}
def tile(x, y):
    if (x, y) not in T:
        while len(T) > 5: T.pop(next(iter(T)))
        T[x, y] = np.asarray(Image.open(f'raw/sat/{x}_{y}.jpg').convert('RGB'))
    return T[x, y]
def block(r0, r1, cols):   # 讀取連續列、任意欄
    o = np.empty((r1 - r0, len(cols), 3), np.uint8)
    for ty in range(r0 // 4096, (r1 - 1) // 4096 + 1):
        a, b = max(r0, ty * 4096), min(r1, ty * 4096 + 4096)
        for tx in np.unique(cols // 4096): m = np.nonzero(cols // 4096 == tx)[0]; c = cols[m] % 4096; o[a - r0:b - r0, m[0]:m[-1] + 1] = tile(tx, ty)[a - ty * 4096:b - ty * 4096, c[0]:c[-1] + 1]
    return o
def row(cy):
    h = min(CH, H - cy * CH); y = YN - (cy * CH + np.arange(h) + .5) / H * (YN - YS); la = np.degrees(2.5 * (np.arctan(np.exp(.8 * y)) - math.pi / 4)); s = np.clip((90 - la) / 180 * 16384 - .5, 0, 16382.99); r0 = int(s[0]); r1 = min(16384, int(s[-1]) + 2); out = []
    for cx in range(W // CH):
        x = ((cx * CH + np.arange(CH) + .5) / W * 360 - 27 + 180) % 360 / 360 * W - .5; f = (x - np.floor(x))[None, :, None]; c = np.floor(x).astype(int) % W
        parts = np.split(np.arange(CH), np.nonzero(np.diff(c) < 0)[0] + 1); get = lambda c: np.concatenate([block(r0, r1, c[p]) for p in np.split(np.arange(CH), np.nonzero(np.diff(c) < 0)[0] + 1)], 1)
        A = get(c).astype(np.float32); A += (get((c + 1) % W).astype(np.float32) - A) * f.astype(np.float32); i = s.astype(int) - r0; q = (s - np.floor(s))[:, None, None].astype(np.float32); D = A[i] * (1 - q) + A[np.minimum(i + 1, r1 - r0 - 1)] * q; D = np.clip(D + .5, 0, 255).astype(np.uint8)
        im = Image.new('RGB', (CH, CH)); im.paste(Image.fromarray(D)); b = io.BytesIO(); im.save(b, 'JPEG', quality=80, optimize=True); open(f'data/sat/{cx}_{cy}.js', 'w').write(f'SATC("{cx}_{cy}","data:image/jpeg;base64,{base64.b64encode(b.getvalue()).decode()}")'); out.append((cx, np.asarray(im.resize((CH // 4, CH // 4), Image.BOX))))
    return cy, out
if __name__ == '__main__':
    t0 = time.time(); os.makedirs('data/sat', exist_ok=True); n = -(-H // CH); B = np.zeros((n * CH // 4, W // 4, 3), np.uint8)
    with Pool(4) as p:
        for cy, o in p.imap_unordered(row, range(n)):
            for cx, a in o: B[cy * 512:cy * 512 + 512, cx * 512:cx * 512 + 512] = a
    b = io.BytesIO(); Image.fromarray(B[:H // 4]).save(b, 'JPEG', quality=86, optimize=True); open('data/sat/base.js', 'w').write('SATC("base","data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode() + '")')
    print(H, n, 'base MB', len(b.getvalue()) / 1e6, 'all MB', sum(os.path.getsize('data/sat/' + f) for f in os.listdir('data/sat')) / 1e6, round(time.time() - t0, 1), 's')

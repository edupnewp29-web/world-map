"""下載放大用的細資料：陸地範圍的 6 級地形圖磚、Natural Earth 1:10m 國界／河流／湖泊（已存在的會略過）"""
import urllib.request, os, math, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
os.makedirs('raw/tiles6', exist_ok=True); ids = np.load('raw/ids.npy'); H, W = ids.shape
mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + .4 * math.radians(d))); YN, YS = mil(84), mil(-80); n = 64; jobs = []
for y in range(n):
    la = [math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * k / n)))) for k in (y, y + 1)]
    if la[0] < -60: continue
    r = [min(H - 1, max(0, int((YN - mil(max(-79.9, min(83.9, a)))) / (YN - YS) * H))) for a in la]
    for x in range(n):
        c = int(((x / n * 360 - 180 + 27) % 360) / 360 * W)
        if ids[r[0]:r[1] + 1, np.arange(c, c + W // n) % W].any(): jobs.append((f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/6/{x}/{y}.png', f'raw/tiles6/{x}_{y}.png'))
NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
jobs = [(NE + f, 'raw/' + f) for f in ('ne_10m_admin_0_countries.geojson', 'ne_10m_rivers_lake_centerlines.geojson', 'ne_10m_lakes.geojson')] + jobs
def get(j):
    if os.path.exists(j[1]): return 0
    for i in range(5):
        try: d = urllib.request.urlopen(urllib.request.Request(j[0], headers={'User-Agent': 'world-map-builder'}), timeout=60).read(); open(j[1], 'wb').write(d); return 0
        except Exception as e: err = e; time.sleep(1)
    print('FAIL', j[0], err); return 1
t = time.time()
with ThreadPoolExecutor(16) as ex: bad = sum(ex.map(get, jobs))
print(len(jobs), 'files', bad, 'failed', round(time.time() - t), 's')

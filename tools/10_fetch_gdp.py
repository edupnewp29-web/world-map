"""下載 Kummu 等人的 GDP 網格（Zenodo 18429133，CC BY 4.0）到 raw/gdp/，分段下載，可重跑續傳"""
import subprocess, os, time
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'raw')); os.makedirs('gdp', exist_ok=True); os.chdir('gdp')
def job(f):
    if os.path.exists(f): return
    u = f'https://zenodo.org/api/records/18429133/files/{f}/content'
    h = subprocess.run(['curl', '-sL', '-r', '0-0', '-D', '-', '-o', os.devnull, u], capture_output=True, text=True).stdout.lower()
    n = int([l for l in h.splitlines() if l.startswith('content-range')][-1].split('/')[1]); st = 24 << 20; P = []
    def g(i):
        a, b = i * st, min(n, (i + 1) * st) - 1; p = f'{f}.{i}'
        for k in range(12):   # 斷線就從已收到的位置接著抓
            h_ = os.path.getsize(p) if os.path.exists(p) else 0
            if h_ >= b - a + 1: break
            if k: time.sleep(4)
            r = subprocess.run(['curl', '-sfL', '-r', f'{a + h_}-{b}', u], capture_output=True)
            if r.stdout: open(p, 'ab').write(r.stdout)
        assert os.path.getsize(p) == b - a + 1; return p
    with ThreadPoolExecutor(2) as ex: P = list(ex.map(g, range((n + st - 1) // st)))
    with open(f + '.tmp', 'wb') as o:
        for p in P: o.write(open(p, 'rb').read())
    os.rename(f + '.tmp', f); [os.remove(p) for p in P]; print(f, n)
with ThreadPoolExecutor(2) as ex: list(ex.map(job, ['polyg_adm2_gdp_perCapita_1990_2024.gpkg', 'rast_gdpTot_1990_2024_5arcmin.tif']))

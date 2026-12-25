"""下載 NASA Blue Marble Next Generation（2004 年 8 月）32 張到 raw/sat/，可重跑續傳"""
import subprocess, os, time
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'raw')); os.makedirs('sat', exist_ok=True); os.chdir('sat')
W = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&FORMAT=image/jpeg&LAYERS=BlueMarble_NextGeneration&TIME=2004-08-01&WIDTH=4096&HEIGHT=4096'
def g(j):
    x, y = j; f = f'{x}_{y}.jpg'; a, b = -180 + x * 45, 90 - y * 45
    for k in range(6):
        if os.path.exists(f): return
        time.sleep(k * 3); r = subprocess.run(['curl', '-sfL', '-m', '90', f'{W}&BBOX={a},{b - 45},{a + 45},{b}'], capture_output=True).stdout
        if r[:2] == b'\xff\xd8' and r[-2:] == b'\xff\xd9': open(f, 'wb').write(r); return
    print('失敗', f)
with ThreadPoolExecutor(4) as ex: list(ex.map(g, [(x, y) for y in range(4) for x in range(8)]))
print(len(os.listdir('.')), sum(os.path.getsize(f) for f in os.listdir('.')) / 1e6, 'MB')

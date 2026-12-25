"""下載夜間燈光、礦場、積雪、冰川、土壤的原始檔到 raw/extra/，可重跑續傳"""
import subprocess, os, time
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'raw')); os.makedirs('extra/snow', exist_ok=True); os.chdir('extra')
W = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&BBOX=-180,-90,180,90&FORMAT=image/png'
S = 'MODIS_Terra_L3_Snow_Cover_Monthly_Average_Pct'; NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
J = [('lights.png', W + '&LAYERS=VIIRS_Black_Marble&TIME=2016-01-01&WIDTH=4096&HEIGHT=2048'), ('mines.zip', 'https://zenodo.org/api/records/7369478/files/open_database_mine_production.zip/content'),
     ('glaciers.geojson', NE + 'ne_10m_glaciated_areas.geojson'), ('shelves.geojson', NE + 'ne_10m_antarctic_ice_shelves_polys.geojson'),
     ('DSMW.zip', 'https://storage.googleapis.com/fao-maps-catalog-data/uuid/446ed430-8383-11db-b9b2-000d939bc5d8/resources/DSMW.zip')]
J += [(f'snow/{y}-{m:02d}.png', W + f'&LAYERS={S}&TIME={y}-{m:02d}-01&WIDTH=2048&HEIGHT=1024') for y in range(2011, 2021) for m in range(1, 13)]
def g(j):
    f, u = j
    for k in range(5):
        if os.path.exists(f) and os.path.getsize(f) > 500: return
        time.sleep(k * 2); r = subprocess.run(['curl', '-sfL', '-m', '60', u], capture_output=True)
        if len(r.stdout) > 500 and not (f.endswith('png') and r.stdout[:4] != b'\x89PNG'): open(f, 'wb').write(r.stdout); return
    print('失敗', f)
with ThreadPoolExecutor(4) as ex: list(ex.map(g, J))
print(len(os.listdir('snow')), sum(os.path.getsize(os.path.join(d, f)) for d, _, F in os.walk('.') for f in F) / 1e6, 'MB')

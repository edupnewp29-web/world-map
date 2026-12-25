"""下載公開資料到 raw/（已存在的檔案會略過）"""
import urllib.request, os, sys, io, tarfile, zipfile, json, time
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
def get(url, path):
    if os.path.exists(path): return
    for i in range(4):
        try:
            d = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'world-map-builder'}), timeout=120).read()
            open(path, 'wb').write(d); return
        except Exception as e:
            err = e; time.sleep(2)
    print('FAIL', url, err)
NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
WB = '''SP.POP.TOTL SP.POP.GROW EN.POP.DNST SP.URB.TOTL.IN.ZS SP.DYN.LE00.IN SP.DYN.TFRT.IN SP.POP.65UP.TO.ZS SP.POP.0014.TO.ZS SP.DYN.IMRT.IN
NY.GDP.MKTP.CD NY.GDP.PCAP.CD NY.GDP.PCAP.PP.CD NY.GDP.MKTP.KD.ZG FP.CPI.TOTL.ZG SL.UEM.TOTL.ZS NE.EXP.GNFS.ZS NE.IMP.GNFS.ZS SI.POV.GINI NV.SRV.TOTL.ZS
NV.AGR.TOTL.ZS AG.LND.AGRI.ZS AG.LND.ARBL.ZS AG.YLD.CREL.KG AG.PRD.CREL.MT SL.AGR.EMPL.ZS AG.LND.FRST.ZS
NV.IND.TOTL.ZS NV.IND.MANF.ZS SL.IND.EMPL.ZS SL.SRV.EMPL.ZS TX.VAL.TECH.MF.ZS EG.USE.ELEC.KH.PC EG.ELC.RNEW.ZS EN.GHG.CO2.PC.CE.AR5 IT.NET.USER.ZS
ER.H2O.INTR.K3 ER.H2O.INTR.PC ER.H2O.FWTL.K3 ER.H2O.FWAG.ZS ER.H2O.FWIN.ZS ER.H2O.FWDM.ZS AG.LND.PRCP.MM SH.H2O.BASW.ZS'''.split()
jobs = [(NE + f, 'raw/' + f) for f in ['ne_50m_admin_0_countries.geojson', 'ne_50m_rivers_lake_centerlines.geojson', 'ne_50m_lakes.geojson', 'ne_50m_populated_places.geojson']]
jobs += [(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/4/{x}/{y}.png', f'raw/tiles/{x}_{y}.png') for x in range(16) for y in range(16)]
jobs += [(f'https://api.worldbank.org/v2/country/all/indicator/{i}?format=json&mrnev=1&per_page=500', f'raw/wb_{i}.json') for i in WB]
jobs += [('https://codeload.github.com/factbook/factbook.json/zip/refs/heads/master', 'raw/factbook.zip'),
         ('https://registry.npmjs.org/three/-/three-0.160.0.tgz', 'raw/three.tgz')]
with ThreadPoolExecutor(8) as ex: list(ex.map(lambda j: get(*j), jobs))
open('lib/three.min.js', 'wb').write(tarfile.open('raw/three.tgz').extractfile('package/build/three.min.js').read())

"""整合世界銀行、CIA World Factbook、Natural Earth → data/countries.js"""
import json, os, re, html, zipfile, math
from collections import Counter, defaultdict
import numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
T, sec = {}, None
for ln in open('tools/zh_terms.txt', encoding='utf8'):
    ln = ln.strip()
    if not ln or ln[0] == '#': continue
    if ln[0] == '@': sec = T.setdefault(ln[1:], {}); continue
    for kv in ln.split('|'):
        if '=' in kv: k, v = kv.rsplit('=', 1); sec[k] = v
CL = {l[:2]: l.strip().split('|')[1:] for l in open('tools/zh_climate.txt', encoding='utf8') if l.strip()}
load = lambda n: json.load(open(f'raw/ne_50m_{n}.geojson', encoding='utf8'))['features']
C = sorted(load('admin_0_countries'), key=lambda f: f['properties']['ADM0_A3'])   # 順序需與編號圖一致
z = zipfile.ZipFile('raw/factbook.zip')
FB = {n[-7:-5]: json.loads(z.read(n)) for n in z.namelist() if n.endswith('.json') and '/meta' not in n}
FIX = dict(NOR='no', SDS='od', ISR='is', PSX='we', CUW='uc', SXM='nn', ALD=None, CYN=None, SOL=None, KAS=None, IOA=None)
cl = lambda s: re.sub(r'\s+', ' ', re.sub('<[^>]+>', ' ', html.unescape(html.unescape(s)))).strip()
MUL = dict(thousand=1e3, million=1e6, billion=1e9, trillion=1e12)
def num(t):
    if not t: return None
    m = re.search(r'(-?)\$?(-?[\d,]*\.?\d+)\s*(thousand|million|billion|trillion)?', t)
    if not m: return None
    v = float(m[2].replace(',', '')) * MUL.get(m[3], 1) * (-1 if m[1] else 1)
    y = re.search(r'\((?:FY)?(\d{4})(?:[-/]\d+)?(?: est\.)?\)', t)
    return [v, int(y[1]) if y else None]
def path(d, *ks):
    for k in ks:
        d = d.get(k) if isinstance(d, dict) else None
    return cl(d['text']) if isinstance(d, dict) and 'text' in d else None
def latest(d, s, k):   # "Exports 2024" 之類的多年份欄位
    o = d.get(s, {}).get(k, {})
    if 'text' in o: return num(cl(o['text']))
    ys = sorted((x for x in o if re.search(r'\d{4}$', x) and isinstance(o[x], dict)), reverse=True)
    for y in ys:
        r = num(cl(o[y].get('text', '')))
        if r: r[1] = r[1] or int(y[-4:]); return r
WB = defaultdict(dict)
for f in os.listdir('raw'):
    if f.startswith('wb_'):
        for r in json.load(open('raw/' + f, encoding='utf8'))[1]:
            if r['value'] is not None: WB[r['countryiso3code']][f[3:-5]] = [r['value'], int(r['date'])]
miss = {k: Counter() for k in ('farm', 'res', 'ind', 'com', 'river', 'lake')}
def terms(t, kind, cap=99):
    if not t: return []
    out = []
    t = re.sub(r'\((?:19|20)\d\d\)', '', t)
    if kind == 'com': t = re.sub(r'\(.*?\)', '', t)
    for w in re.split('[,;]', t):
        w = re.sub(r'\s*(note:|note \d|top ten).*', '', w.strip().lower()).strip(' .')
        if not w: continue
        v = T[kind].get(w) or T[kind].get(re.sub(r'^and ', '', w))
        if v is None: miss[kind][w] += 1
        elif v not in out: out.append(v)
    return out[:cap]
def water(t, kind):
    out = []
    for a in (t or '').split(';'):
        m = re.search(r'([\d,]+(?:\.\d+)?)\s*(?:sq )?km', a)
        if not m: continue
        n = re.split(r'\s[-–]\s', re.sub(r'\([^)]*\)+', '', a))[0]
        n = re.sub(r'\s+(river\b.*|source.*)$', '', n).replace('*', '').strip()
        n = re.sub(r'\s*[\d,]+ sq km.*', '', n)
        v = T[kind].get(n)
        if v is None: miss[kind][n] += 1; continue
        out.append([v, float(m[1].replace(',', ''))])
    return out
GOV = [('Antarctic Treaty', '依《南極條約》共同管理'), ('sovereignty unresolved', '主權未定地區'), ('Taliban', '神權統治（塔利班政權）'), ('theocratic', '神權共和制'), ('ecclesiastical', '選舉制神權君主國'), ('special administrative region', '中國特別行政區'),
 ('dictatorship, single-party', '一黨專政'), ('communist', '共產黨一黨執政'), ('free association with the US', '與美國自由聯合的共和制'), ('commonwealth in political union', '美國自由邦領地'), ('erritory of the US', '美國海外領地'), ('of France', '法國海外集體'), ('of the UK', '英國海外領地'), ('of Australia', '澳洲海外領地'), ('Kingdom of Denmark', '丹麥王國自治領'), ('Greenland', '丹麥王國自治領'), ('part of the Kingdom of the Netherlands', '荷蘭王國構成國'), ('Norway', '挪威領地'), ('Tynwald', '英國皇家屬地'), ('Jersey', '英國皇家屬地'), ('States of Deliberation', '英國皇家屬地'), ('Republic of Cyprus', '總統制共和國'),
 ('military', '軍政府'), ('in transition', '過渡政府'), ('transitional', '過渡期總統制共和國'), ('federation of monarchies', '聯邦君主制'), ('absolute monarchy', '絕對君主制'), ('federal parliamentary', '聯邦議會制'), ('federal presidential', '聯邦總統制共和國'), ('constitutional federal', '聯邦總統制共和國'), ('formally a confederation', '聯邦制共和國'), ('semi-presidential', '半總統制'), ('co-principality', '議會制共治公國'), ('constitutional monarchy', '君主立憲制'), ('realm', '君主立憲制（大英國協王國）'), ('presidential', '總統制共和國'), ('parliamentary', '議會制共和國'), ('authoritarian', '威權體制')]
ids = np.load('raw/ids.npy'); HP, WP = ids.shape
mil = lambda d: 1.25 * math.log(math.tan(math.pi / 4 + .4 * math.radians(d))); YN, YS = mil(84), mil(-80)
def pick(lon, lat):
    x = int(((lon + 27) % 360) / 360 * WP); y = int((YN - mil(max(-79.9, min(83.9, lat)))) / (YN - YS) * HP); return int(ids[min(y, HP - 1), x])
rc = defaultdict(Counter)
for f in load('rivers_lake_centerlines'):
    n = f['properties']['name']
    if not n or not f['geometry']: continue
    g = f['geometry']
    v = T['river'].get(n)
    if v is None: miss['river'][n] += 1; continue
    for l in (g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]):
        for a, b in zip(l, l[1:]):
            km = math.hypot((b[0] - a[0]) * math.cos(math.radians(a[1])), b[1] - a[1]) * 111
            i = pick(*a[:2])
            if i: rc[i][v] += km
idx = {f['properties']['ADM0_A3']: i + 1 for i, f in enumerate(C)}
S2T = str.maketrans('凯苏玛丽马萨罗尔内尼兰军将爱华总统国维达楼顿钦乌连鲁纳泽库亚诺宝颜琼乔麦湾兹给图温圣奥准显来刚东乐兴岛县车陈长门问间东风龙韩节边远运近进选还这达迁过迈违连迟适选递逻遗里裏冧寳势势贝负贡财责败货质贩贪贫购贮贯贰贱贴贵贷贸费贺贼贾贿赁资赋赌赎赏赐赔赖赛赞赠赢赵阶阴阵阳际陆陇险随隐隶难雏雾韦顶顷项顺须顽顾预领颇颈频颗题额颠风飞饥饭饮饰饱饲饶馆驶驻驼骄验骑骚黄龟尔卢'.replace(' ',''), '凱蘇瑪麗馬薩羅爾內尼蘭軍將愛華總統國維達樓頓欽烏連魯納澤庫亞諾寶顏瓊喬麥灣茲給圖溫聖奧準顯來剛東樂興島縣車陳長門問間東風龍韓節邊遠運近進選還這達遷過邁違連遲適選遞邏遺里里磡寶勢勢貝負貢財責敗貨質販貪貧購貯貫貳賤貼貴貸貿費賀賊賈賄賃資賦賭贖賞賜賠賴賽贊贈贏趙階陰陣陽際陸隴險隨隱隸難雛霧韋頂頃項順須頑顧預領頗頸頻顆題額顛風飛飢飯飲飾飽飼饒館駛駐駝驕驗騎騷黃龜爾盧')
cities = []; byc = defaultdict(list); cap = {}
for f in load('populated_places'):
    p = f['properties']; lon, lat = f['geometry']['coordinates'][:2]
    i = idx.get(p['ADM0_A3']) or pick(lon, lat); n = (p['NAME_ZHT'] or p['NAME_ZH'] or p['NAME']).translate(S2T)
    c = [n, round(lon, 2), round(lat, 2), int(p['POP_MAX']), 1 if p['FEATURECLA'] == 'Admin-0 capital' else 0, i, int(p['SCALERANK'])]
    cities.append(c); byc[i].append(c)
    if c[4]: cap.setdefault(i, n)
out = []; lac = []
for i, f in enumerate(C, 1):
    p = f['properties']; a = p['ADM0_A3']; fips = FIX.get(a, (p['FIPS_10'] or '').lower())
    d = FB.get(fips) or {}
    if not d: lac.append(a)
    iso = {'KOS': 'XKX', 'PSX': 'PSE', 'SDS': 'SSD'}.get(a, p['ISO_A3_EH'])
    w = dict(WB.get(iso, {})) if a not in ('IOA', 'ATC', 'CYN', 'SOL', 'KAS', 'ALD') else {}
    w = {k: v + ['W'] for k, v in w.items()}
    def put(k, v, scale=1):
        if k not in w and v and v[0] is not None: w[k] = [v[0] * scale, v[1], 'C']
    E, P, G, EN, N = 'Economy', 'People and Society', 'Geography', 'Energy', 'Environment'
    q = lambda *k: num(path(d, *k))
    pop = q(P, 'Population', 'total') or num(path(d, P, 'Population'))
    if pop and pop[0] < 30 and not re.match(r'[\d,.]+', path(d, P, 'Population', 'total') or path(d, P, 'Population') or ''): pop = None
    put('SP.POP.TOTL', pop)
    put('SP.POP.GROW', q(P, 'Population growth rate')); put('SP.URB.TOTL.IN.ZS', q(P, 'Urbanization', 'urban population'))
    put('SP.DYN.LE00.IN', q(P, 'Life expectancy at birth', 'total population')); put('SP.DYN.TFRT.IN', q(P, 'Total fertility rate')); put('SP.DYN.IMRT.IN', q(P, 'Infant mortality rate', 'total'))
    put('SP.POP.0014.TO.ZS', q(P, 'Age structure', '0-14 years')); put('SP.POP.65UP.TO.ZS', q(P, 'Age structure', '65 years and over'))
    gdp = q(E, 'GDP (official exchange rate)'); put('NY.GDP.MKTP.CD', gdp)
    if gdp and pop and pop[0]: put('NY.GDP.PCAP.CD', [gdp[0] / pop[0], gdp[1]])
    put('NY.GDP.PCAP.PP.CD', latest(d, E, 'Real GDP per capita')); put('NY.GDP.MKTP.KD.ZG', latest(d, E, 'Real GDP growth rate'))
    put('FP.CPI.TOTL.ZG', latest(d, E, 'Inflation rate (consumer prices)')); put('SL.UEM.TOTL.ZS', latest(d, E, 'Unemployment rate')); put('SI.POV.GINI', latest(d, E, 'Gini Index coefficient - distribution of family income'))
    S = 'GDP - composition, by sector of origin'
    for k, s in (('NV.AGR.TOTL.ZS', 'agriculture'), ('NV.IND.TOTL.ZS', 'industry'), ('NV.SRV.TOTL.ZS', 'services')): put(k, q(E, S, s))
    put('NE.EXP.GNFS.ZS', q(E, 'GDP - composition, by end use', 'exports of goods and services'))
    v = q(E, 'GDP - composition, by end use', 'imports of goods and services'); put('NE.IMP.GNFS.ZS', v and [abs(v[0]), v[1]])
    put('AG.LND.AGRI.ZS', q(G, 'Land use', 'agricultural land')); 
    v = q(G, 'Land use', 'agricultural land: arable land'); put('AG.LND.ARBL.ZS', v)
    v = q(G, 'Land use', 'forest'); put('AG.LND.FRST.ZS', v if a != 'TWN' else [60.7, 2014])
    el = q(EN, 'Electricity', 'consumption')
    if el and pop and pop[0]: put('EG.USE.ELEC.KH.PC', [el[0] / pop[0], el[1]])
    put('IT.NET.USER.ZS', q('Communications', 'Internet users', 'percent of population'))
    wd = [q(N, 'Total water withdrawal', s) for s in ('municipal', 'industrial', 'agricultural')]
    if all(wd) and sum(x[0] for x in wd):
        s = sum(x[0] for x in wd); put('ER.H2O.FWTL.K3', [s / 1e9, wd[0][1]])
        for k, x in zip(('ER.H2O.FWDM.ZS', 'ER.H2O.FWIN.ZS', 'ER.H2O.FWAG.ZS'), wd): put(k, [x[0] / s * 100, x[1]])
    put('SH.H2O.BASW.ZS', q(P, 'Drinking water source', 'improved: total'))
    # Factbook 專屬數值
    F = dict(area=q(G, 'Area', 'total') or q(G, 'Area', 'total '), waterArea=q(G, 'Area', 'water'), coast=q(G, 'Coastline'), hi=q(G, 'Elevation', 'highest point'), mean=q(G, 'Elevation', 'mean elevation'),
             irr=q(G, 'Irrigated land'), renew=q(N, 'Total renewable water resources'), age=q(P, 'Median age', 'total'), birth=q(P, 'Birth rate'), death=q(P, 'Death rate'),
             exp=latest(d, E, 'Exports'), imp=latest(d, E, 'Imports'), debt=latest(d, E, 'Public debt'), labor=q(E, 'Labor force'), indg=q(E, 'Industrial production growth rate'), cap=q(EN, 'Electricity', 'installed generating capacity'), elec=el,
             oil=q(EN, 'Petroleum', 'total petroleum production'), coal=q(EN, 'Coal', 'production'), gas=q(EN, 'Natural gas', 'production'), co2=q(N, 'Carbon dioxide emissions', 'total emissions'), rail=q('Transportation', 'Railways', 'total'), air=q('Transportation', 'Airports'))
    for k, lab in (('hi', 'highest point'), ('mean', 'mean elevation')):  # 取「m」前的數字
        t = path(d, G, 'Elevation', lab) or ''; m = re.findall(r'(-?[\d,]+(?:\.\d+)?)\s*m\b', t); F[k] = [float(m[-1 if k == 'mean' else 0].replace(',', '')), None] if m else None
    gen = {k: q(EN, 'Electricity generation sources', s) for k, s in dict(火力='fossil fuels', 核能='nuclear', 太陽能='solar', 風力='wind', 水力='hydroelectricity', 地熱='geothermal', 生質能='biomass and waste', 潮汐='tide and wave').items()}
    gen = {k: v for k, v in gen.items() if v and v[0] > 0}
    fr = {}
    for t in (path(d, G, 'Major rivers (by length in km)'),):
        for n, km in water(t, 'river'): fr[n] = km
    rv = [[n, km] for n, km in fr.items()]
    for n, km in rc[i].most_common(12):
        core = re.sub('（.*', '', n)
        if km > 25 and not any(core in x[0] or re.sub('（.*', '', x[0]) in n for x in rv): rv.append([n, None])
    lk = []
    for k in ('fresh water lake(s)', 'salt water lake(s)'):
        lk += [[n, km, k[0]] for n, km in water(path(d, G, 'Major lakes (area sq km)', k), 'lake')]
    hz = (path(d, G, 'Natural hazards') or '').lower(); haz = list(dict.fromkeys(v for k, v in T['haz'].items() if k in hz))
    gt = path(d, 'Government', 'Government type') or ''; gov = next((v for k, v in GOV if k in gt), None) if gt else None
    if a == 'TWN':
        rv = [['濁水溪', 187], ['高屏溪', 171], ['淡水河', 159]]; lk = [['日月潭', 8, 'f']]; w['AG.LND.PRCP.MM'] = [2500, None, 'L']; w['AG.LND.FRST.ZS'][2] = 'L'; haz = ['地震', '颱風'] + [h for h in haz if h not in ('地震', '颱風')]
    if a == 'TWN' and F['renew'] and F['renew'][0] < 1e6: F['renew'][0] *= 1e9   # 原始資料漏了 billion
    if a == 'VAT': F['area'] = [0.49, None]
    if F['area'] and F['area'][0] and 'SP.POP.TOTL' in w and 'EN.POP.DNST' not in w: w['EN.POP.DNST'] = [w['SP.POP.TOTL'][0] / F['area'][0], w['SP.POP.TOTL'][1], w['SP.POP.TOTL'][2]]
    c = CL.get(fips, ['', '']) if fips else ['', '']
    out.append(dict(id=i, a3=a, zh=T['names'].get(a) or p['NAME_ZHT'], en=p['NAME_LONG'], cont=p['CONTINENT'], sub=p['SUBREGION'], lx=round(p['LABEL_X'], 2), ly=round(p['LABEL_Y'], 2), rank=p['LABELRANK'], minz=p['MIN_LABEL'],
        cap=cap.get(i), gov=gov, clim=c[0], terr=c[1], w={k: [float('%.5g' % v[0]) if k != 'SP.POP.TOTL' else round(v[0]), v[1], v[2]] for k, v in w.items()}, f={k: [float('%.6g' % v[0]), v[1]] for k, v in F.items() if v}, gen={k: v[0] for k, v in gen.items()},
        farm=terms(path(d, E, 'Agricultural products'), 'farm'), ind=terms(path(d, E, 'Industries'), 'ind'), res=terms(path(d, G, 'Natural resources'), 'res'), ex=terms(path(d, E, 'Exports - commodities'), 'com'), im=terms(path(d, E, 'Imports - commodities'), 'com'),
        riv=rv, lake=lk, haz=haz, city=[[c[0], c[3]] for c in sorted(byc[i], key=lambda c: -c[3])[:6]]))
json.dump(out, open('raw/countries.json', 'w', encoding='utf8'), ensure_ascii=False)
with open('data/countries.js', 'w', encoding='utf8') as f:
    f.write('window.COUNTRIES=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\nwindow.CITIES=' + json.dumps(cities, ensure_ascii=False, separators=(',', ':')) + ';')
print('無百科:', lac)
for k, c in miss.items(): print(k, len(c), list(c.items())[:45])
print('無氣候:', [c['zh'] for c in out if not c['clim']]); print('無人口:', [c['zh'] for c in out if 'SP.POP.TOTL' not in c['w']])
print('空工業:', [c['zh'] for c in out if not c['ind']]); print('空農:', [c['zh'] for c in out if not c['farm']]); print('無政體:', [c['zh'] for c in out if not c['gov']])
print('非中文城市', [c[0] for c in cities if re.match('[A-Za-z]', c[0])][:40])
for a in ('TWN', 'BRA'): print(json.dumps(next(c for c in out if c['a3'] == a), ensure_ascii=False))

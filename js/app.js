/* 3D 浮雕地圖：地形網格、鏡頭操作、點選、標籤 */
(async () => {
const $ = i => document.getElementById(i), T = THREE, M = window.MAP, C = window.COUNTRIES;
const gl = $('gl'), lab = $('labels'), ctx = lab.getContext('2d'), panel = $('panel');
const RG = 20 / (2 * Math.PI), RAD = Math.PI / 180; // 球半徑：赤道長度等於平面地圖寬度
const WX = 20, DZ = WX * M.h / M.w, BASE = .045, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const fail = m => { $('load').querySelector('span').textContent = m; };
const img = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; });
const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
// 投影（米勒）
const mil = d => 1.25 * Math.log(Math.tan(Math.PI / 4 + .4 * d * Math.PI / 180));
const toXZ = (lon, lat) => [(((lon - M.lon0) % 360 + 360) % 360 / 360 - .5) * WX, ((M.yn - mil(lat)) / (M.yn - M.ys) - .5) * DZ];
const toLL = (x, z) => { let lon = (x / WX + .5) * 360 + M.lon0; if (lon > 180) lon -= 360; const y = M.yn - (z / DZ + .5) * (M.yn - M.ys); return [lon, 2.5 * (Math.atan(Math.exp(.8 * y)) - Math.PI / 4) * 180 / Math.PI]; };

let R; try { R = new T.WebGLRenderer({canvas: gl, antialias: true}); } catch { return fail('這個瀏覽器無法使用 WebGL 3D 繪圖，請改用最新版 Chrome 或 Edge。'); }
T.ColorManagement.enabled = false; R.outputColorSpace = T.LinearSRGBColorSpace;
// 先用小地圖開啟，較細的地圖、向量線與圖層之後才載入
const js = src => new Promise((ok, no) => { const t = document.createElement('script'); t.src = src; t.onload = () => { t.remove(); ok(); }; t.onerror = () => { t.remove(); no(new Error(src)); }; document.head.append(t); });
let jobs = 0; const load = async (f, n = 3) => { $('busy').hidden = !++jobs; try { for (;;) try { return await f(); } catch (e) { if (!--n) throw e; await new Promise(r => setTimeout(r, 2500)); } } finally { $('busy').hidden = !--jobs; } };
const [ti, ii, h0] = await Promise.all([img(M.tex), img(M.ids), img(M.height)]);
const ID = (() => { const d = px(ii), o = new Uint8Array(d.length / 4); for (let i = 0; i < o.length; i++) o[i] = d[i * 4]; return o; })(), IW = ii.width, IH = ii.height;
let HW, HH, EL, LD, HU; // LD：陸地比例 0–255；HU：顯示高度
const setH = hi => { HW = hi.width; HH = hi.height; EL = new Int16Array(HW * HH); LD = new Uint8Array(HW * HH); HU = new Float32Array(HW * HH); const d = px(hi); for (let i = 0; i < EL.length; i++) { EL[i] = d[i * 4] * 256 + d[i * 4 + 1] - 12000; LD[i] = d[i * 4 + 2]; HU[i] = huv(EL[i], LD[i] / 255); } };
// 高度 → 顯示高度：陸地凸起、海床微凹
const huv = (e, l) => l * .000052 * Math.max(e, 0) + (1 - l) * -.0000085 * Math.min(8000, Math.max(-e, 0)); setH(h0);
M.tex = M.ids = M.height = null;
// 密集區網格：R 人口密度（16·log2(1+人/km²)）、G 農地 %、B 都市用地 %
const DW = 4096, DH = 2498, LF = {density: 'DENSITY', rain: 'RAIN', climate: 'CLIMATE', gdp: 'GDPG', extra: 'EXTRA'}, LN = Object.keys(LF), LY = {}, SP = new Map();
const lazy = f => { let v; return () => v ??= f(); };
// 整張圖層：選用時才載入
const layer = f => LY[f]?.p || (LY[f] = {p: load(() => js(`data/${f}.js`)).then(() => img(window[LF[f]])).then(im => { window[LF[f]] = null; const t = tex(im); t.anisotropy = 4; Object.assign(LY[f], {t, d: lazy(() => px(im))}); }, e => { delete LY[f]; throw e; })}).p;
const lfile = k => k === 'kop' ? 'climate' : k === 'soil' ? 'extra' : !k || k === 'mine' || k === 'sat' || k === 'topo' ? '' : k === 'rain' ? 'rain' : {g: 'gdp', e: 'extra', c: 'climate'}[DEN[k].t] || 'density';
// 單點數值：由 512 像素分塊讀取，不必載入整張
window.SPOT = async (k, src) => { try { const d = px(await img(src)); SP.get(k).d = d; if (SP.size > 12) SP.delete(SP.keys().next().value); } finally { SP.get(k)?.ok(); } };
const spotTile = (a, b) => { const k = (a >> 9) + '_' + (b >> 9); let s = SP.get(k); if (!s) { SP.set(k, s = {}); s.p = new Promise(ok => s.ok = ok); s.w = load(() => js(`data/spot/${k}.js`)).then(() => s.p, () => { SP.delete(k); }); } return s; };
const val = (f, a, b, c) => { const s = SP.get((a >> 9) + '_' + (b >> 9)); if (s?.d) return s.d[((LN.indexOf(f) * 512 + (b & 511)) * 512 + (a & 511)) * 4 + c]; return LY[f]?.d ? LY[f].d()[(b * DW + a) * 4 + c] : null; };
const KC = ' Af Am Aw BWh BWk BSh BSk Csa Csb Csc Cwa Cwb Cwc Cfa Cfb Cfc Dsa Dsb Dsc Dsd Dwa Dwb Dwc Dwd Dfa Dfb Dfc Dfd ET EF'.split(' ');
// 柯本分類合併為 12 類：名稱、顏色、代碼、占陸地 %（不含南極洲）
const KG = [['熱帶雨林', '#1f4fa3', /^Af/, 4.1], ['熱帶季風', '#3f86d8', /^Am/, 4], ['熱帶莽原', '#8fc3ee', /^Aw/, 14.2], ['沙漠', '#dc5a3e', /^BW/, 18.3], ['半乾燥草原', '#f3b25f', /^BS/, 13.4], ['地中海型', '#e6d934', /^Cs/, 2.1], ['副熱帶濕潤', '#58a844', /^C[fw]a/, 7.9], ['溫帶海洋性與高地', '#b4dc7f', /^C[fw][bc]/, 3.2], ['溫帶大陸性', '#2aa79b', /^D.[ab]/, 11.9], ['副極地針葉林', '#7d6cb5', /^D.[cd]/, 14.2], ['苔原', '#b3acbd', /^ET/, 5.6], ['冰原', '#f2f6f9', /^EF/, 1.2]], KI = KC.map(c => KG.findIndex(g => g[2].test(c)) + 1);
// 土壤 16 類（FAO 1974 分類合併）：名稱、顏色、占陸地 %
const SG = [['紅土與磚紅壤', '#c8472e', 9.4], ['熱帶酸性紅黃壤', '#f0a05a', 6.2], ['淋溶土', '#8fb84a', 7.8], ['黑土與栗鈣土', '#3a3530', 6.5], ['灰化土', '#a9a3c4', 5.4], ['始成土', '#c79a62', 5.3], ['石質薄土', '#b9b4aa', 16.8], ['沙土', '#f6e39a', 10.3], ['荒漠土', '#e9bf78', 11.9], ['鹽鹼土', '#ee86b7', 2.3], ['沖積土', '#2f9fd6', 2.4], ['濕土', '#3b62b0', 3.4], ['泥炭土', '#1f6b4c', 1.6], ['火山灰土', '#8d2f6e', .8], ['黏裂土', '#6a4aa8', 2.3], ['永凍土', '#a5dfe6', 5.1]];
const MG = [['煤', '#2e2e33'], ['鐵', '#b23a2c'], ['銅', '#ee7f1b'], ['金', '#f5cb1b'], ['銀', '#8ea3b8'], ['鋅、鉛', '#2f66cf'], ['鎳', '#24935a'], ['鋁', '#e070ae'], ['其他', '#8457c4']];
const DEN = {
 topo: {n: '地形', ch: 0, u: '公尺', lv: [-500, 200, 500, 1000, 2000, 4000], enc: v => v, col: ['#6fae6a', '#b5d18a', '#f4e6a0', '#dfb06a', '#a9713f', '#ece6e2'], cut: ['0', '200', '500', '1000', '2000', '4000'], km: 150, note: '依海拔分色，海域依水深分藍。', low: '等高線間距 <b id="civ"></b>。', what: v => `平均海拔約 ${v.toLocaleString()} 公尺`,
  top: [['青藏高原（羌塘）', 87, 33.5], ['玻利維亞高原', -67.8, -19], ['帕米爾高原', 73.2, 38.3], ['衣索比亞高原', 38.8, 11.5], ['伊朗高原', 55.5, 31.5], ['蒙古高原', 103, 47], ['德干高原', 76.5, 18], ['亞馬遜平原', -63, -4], ['西西伯利亞平原', 74, 61], ['吐魯番盆地', 89.3, 42.8], ['裏海低地', 48.5, 47], ['死海谷地', 35.5, 31.4]]},
 tree: {n: '森林', ch: 2, t: 'c', u: '%', lv: [10, 25, 40, 55, 70, 85], enc: v => v * 2.55, dec: b => b / 2.55, col: ['#e2eed3', '#b8d8a4', '#82ba79', '#48965a', '#1d6e40', '#0a4022'], km: 250, note: '2022 年樹木覆蓋占土地的比例，含人工林。', what: v => `森林約 ${v} 萬 km²`, top: [['圭亞那地盾（蘇利南、法屬圭亞那）', -53.32, 1.99, 19.5], ['剛果盆地西部（加彭、喀麥隆）', 13.56, 1.99, 19.5], ['亞馬遜北部（委內瑞拉、巴西）', -63.87, 3.04, 19.4], ['亞馬遜西南（秘魯、巴西）', -71.6, -9.85, 19.4], ['婆羅洲中部', 114.72, 1.73, 19.3], ['亞馬遜西北（哥倫比亞）', -71.52, .14, 19.1], ['剛果盆地東部（基桑加尼）', 26.57, .67, 19], ['新幾內亞', 140.74, -4.87, 18.8], ['亞馬遜南部（馬代拉河）', -59.04, -6.97, 18], ['大興安嶺北部', 122.02, 53.64, 17], ['西伯利亞中部（連斯克）', 109.1, 60.98, 16.9]]},
 tmp: {n: '氣溫', ch: 0, t: 'c', u: '°C', lv: [-20, -10, 0, 10, 20, 25], enc: v => (v + 32) * 4, dec: b => b / 4 - 32, col: ['#3b5fb5', '#7fa6dc', '#cfe2f2', '#fbe3a8', '#f39a55', '#cf3d2b'], km: 150, note: '1991–2020 年平均氣溫。', low: '灰色為低於 -20° 或無資料。', what: v => `年均溫約 ${v}°C`,
  top: [['最熱：茅利塔尼亞與馬利邊界', -8.67, 17.13, 30.8], ['最熱：馬利東部（加奧）', -.06, 15.58, 30.5], ['最熱：查德中部', 19.01, 14.04, 29.9], ['最熱：蘇丹（喀土穆以北）', 33.51, 18.15, 29.9], ['最熱：衣索比亞東北（阿法爾）', 41.51, 14.04, 29.8], ['最熱：印度東南岸', 80.36, 15.07, 29.3], ['最冷：格陵蘭冰原', -39.52, 73.93, -29.4], ['最冷：加拿大埃爾斯米爾島一帶', -78.64, 77.31, -19.2], ['最冷：西伯利亞（上揚斯克）', 139.77, 65.5, -17.4], ['最冷：加拿大西北群島', -113.79, 75.92, -17.4]]},
 gdp: {n: 'GDP', ch: 0, t: 'g', u: '萬美元／km²', lv: [5, 50, 500, 2000, 10000, 50000], cut: ['5萬', '50萬', '500萬', '2千萬', '1億', '5億'], enc: v => 12 * Math.log2(1 + v), dec: b => 2 ** (b / 12) - 1, col: ['#b4e2c9', '#6cc7a7', '#2a9f8d', '#13747b', '#144c69', '#0a2440'], km: 150, note: '2024 年每平方公里產值（美元），已按各國物價調整。', low: '灰色為低於 5 萬。', what: v => ` GDP 約 ${v} 兆美元`,
  top: [['長江三角洲（上海、蘇州、無錫）', 120.79, 31.44, 3.96], ['珠江三角洲（廣州、深圳、香港）', 113.58, 22.79, 3.42], ['紐約、費城', -74.59, 40.53, 2.87], ['東京都市圈', 139.6, 35.83, 2.34], ['北京、天津', 117.1, 39.63, 2.34], ['首爾、仁川、大田', 127.29, 37.06, 1.88], ['莫斯科', 37.73, 55.61, 1.67], ['倫敦、伯明罕', -.85, 52.02, 1.64], ['洛杉磯', -117.75, 33.81, 1.58], ['荷蘭、比利時', 5.56, 51.62, 1.56], ['舊金山灣區', -121.79, 37.98, 1.54], ['伊斯坦堡', 29.38, 40.53, 1.47], ['巴黎', 2.05, 49.21, 1.42], ['大阪、京都、名古屋', 136.17, 34.9, 1.36], ['雅加達、萬隆', 107.17, -6.71, 1.35], ['開羅', 30.7, 30.65, 1.26]].map(t => (t.km = 100, t))},
 gpc: {n: '人均 GDP', ch: 1, t: 'g', u: '千美元', lv: [2, 5, 10, 20, 40, 70], ln: .4, cut: ['2千', '5千', '1萬', '2萬', '4萬', '7萬'], enc: v => 24 * Math.log2(1 + v), dec: b => 2 ** (b / 24) - 1, col: ['#fbe6c8', '#f7c4a0', '#ee9384', '#d15d80', '#94367f', '#4d1a66'], km: 40, note: '2024 年每人平均產值（美元），已按各國物價調整，細到縣市層級。', low: '灰色為無資料或低於 2 千。', own: 1, ttl: '代表城市', what: v => v,
  top: [['倫敦市中心', -.12, 51.5], ['都柏林', -6.26, 53.34], ['蘇黎世', 8.54, 47.37], ['紐約', -74, 40.75], ['盧森堡', 6.13, 49.61], ['舊金山灣區', -122.1, 37.4], ['新加坡', 103.85, 1.35], ['東京', 139.7, 35.68], ['首爾', 127, 37.55], ['臺北', 121.5, 25.03], ['上海', 121.45, 31.2], ['墨西哥城', -99.1, 19.4], ['聖保羅', -46.6, -23.5], ['德里', 77.2, 28.6], ['奈洛比', 36.8, -1.28], ['金夏沙', 15.3, -4.35]]},
 light: {n: '燈光', ch: 0, t: 'e', u: '%', ln: 0, lv: [2, 6, 15, 30, 50, 80], enc: v => v * 2.55, dec: b => b / 2.55, lowc: '#10162e', night: 1, col: ['#4d3a5c', '#96503f', '#dc7f2f', '#ffb52e', '#ffe06a', '#fffdf0'], km: 100, note: '2016 年衛星夜間合成影像，數字為相對亮度。', low: '深藍為幾乎沒有燈光。', what: v => `明亮區約 ${v.toLocaleString()} km²`,
  top: [['尼羅河三角洲（開羅）', 31.23, 30.73, 22700], ['長江三角洲（上海、蘇州）', 120.79, 31.36, 18100], ['珠江三角洲（廣州、深圳）', 113.49, 22.87, 16800], ['以色列與約旦', 35.36, 32.24, 15400], ['印度比哈爾（巴特那）', 85.28, 25.28, 12600], ['紐約、費城', -74.77, 40.3, 12200], ['伊拉克南部油田（巴斯拉）', 47.58, 30.57, 11800], ['聖保羅', -46.82, -23.35, 11400], ['墨西哥城', -99.03, 19.42, 11400], ['亞特蘭大', -84.26, 33.81, 11000], ['德里', 77.37, 28.71, 11000], ['曼谷', 100.49, 13.78, 10700], ['佛羅里達中部', -81.98, 28.31, 10400], ['東京', 139.68, 35.91, 9400]]},
 snow: {n: '冰雪', ch: 1, t: 'e', u: '%', lv: [5, 20, 40, 60, 80, 108], ln: .3, cut: ['5%', '20%', '40%', '60%', '80%', '冰川'], enc: v => v * 2, dec: b => b / 2, col: ['#dcecf8', '#afd0ec', '#74a9dc', '#3d79bf', '#1c4687', '#6ff3f0'], km: 250, note: '2011–2020 年平均，全年地面被雪蓋住的比例；青色為冰川與冰蓋。', low: '灰色為很少積雪。', what: v => `冰川約 ${v} 萬 km²`,
  top: [['南極大陸東部', 80, -76, 19.6], ['格陵蘭冰原', -41, 73, 19.6], ['加拿大埃爾斯米爾島', -76, 80.5, 6.6], ['喀喇崑崙山脈', 76.5, 35.8, 6.2], ['阿拉斯加聖伊萊亞斯山', -140.5, 60.4, 4.7], ['斯瓦巴群島', 18, 78.8, 3.8], ['新地島', 62, 75.8, 2.6], ['喜馬拉雅東段', 87, 28, 2], ['巴塔哥尼亞南冰原', -73.4, -49.5, 1.8], ['冰島瓦特納冰原', -16.8, 64.4, 1.3], ['阿爾卑斯山', 8, 46.4, .8]]},
 kop: {n: '氣候分區', km: 0}, soil: {n: '土壤', km: 0}, mine: {n: '礦產', km: 0, ch: 0, u: '', lv: [900, 900, 900, 900, 900, 900], enc: v => v, col: Array(6).fill('#dddddd')}, sat: {n: '衛星', km: 0},
 pop: {n: '人口', ch: 0, u: '人／km²', lv: [10, 50, 200, 500, 1500, 5000], enc: v => 16 * Math.log2(1 + v), dec: b => 2 ** (b / 16) - 1, col: ['#fde3c0', '#fcc084', '#f6934a', '#dd6420', '#a93c0b', '#641f04'], km: 250, note: '每平方公里人數。線越密，人口變化越急。', what: v => `約 ${v} 億人`,
  top: [['恆河三角洲（孟加拉、加爾各答）', 88.62, 24.29, 2.56], ['恆河平原中段（比哈爾）', 83.96, 25.94, 2.09], ['恆河平原上段（德里）', 78.78, 27.9, 1.86], ['長江三角洲（上海、南京）', 119.12, 31.92, 1.57], ['華北平原南部（鄭州、徐州）', 115.25, 35.06, 1.51], ['旁遮普（拉合爾）', 73.24, 32.4, 1.51], ['印度南端（邦加羅爾）', 77.72, 11.53, 1.16], ['珠江三角洲與粵東', 114.46, 24.12, 1.14], ['印度西岸（孟買）', 74.21, 20.61, 1.08], ['京津冀（北京、天津）', 116.31, 39.48, 1.01], ['爪哇島西部與中部', 108.66, -6.88, 1.01], ['尼羅河下游（開羅）', 31.14, 29.36, .95], ['四川盆地（成都、重慶）', 105.93, 30, .95], ['長江中游（武漢、長沙）', 113.67, 28.88, .91], ['幾內亞灣岸（拉哥斯）', 5.48, 6.29, .84]]},
 crop: {n: '農地', ch: 1, u: '%', lv: [10, 25, 40, 55, 70, 85], enc: v => v * 2.55, dec: b => b / 2.55, col: ['#e3f0c4', '#bfdf90', '#8fc65c', '#5aa337', '#2f7a22', '#124d14'], km: 250, note: '農作物田地占土地的比例，不含牧場與果園。', what: v => `農地約 ${v} 萬 km²`,
  top: [['美國玉米帶西部（愛荷華）', -94.98, 42.73, 17.4], ['印度德里周邊', 76.32, 28.39, 16.2], ['阿根廷彭巴草原', -62.64, -34.34, 15.4], ['恆河平原（勒克瑙）', 80.8, 26.27, 15], ['華北平原南部', 116.04, 34.13, 14.6], ['美國玉米帶東部（伊利諾）', -89.62, 40.68, 14.3], ['烏克蘭中南部黑土區', 33.78, 48.39, 14.3], ['印度德干高原', 76.49, 17.55, 13.7], ['奈及利亞北部與尼日南部', 8.64, 12.57, 13.6], ['中國東北平原', 124.92, 46.17, 13.5], ['俄羅斯南部（頓河流域）', 40.98, 47.14, 13.1], ['旁遮普（印巴）', 72.62, 31.6, 12.9], ['泰國東北部', 101.98, 15.5, 11.9], ['美加北部大平原', -98.94, 47.98, 11.9], ['俄羅斯黑土區（沃羅涅日）', 40.28, 51.62, 11.8]]},
 urb: {n: '城市', ch: 2, u: '%', lv: [1, 5, 15, 30, 50, 75], enc: v => v * 2.55, dec: b => b / 2.55, col: ['#e9dcf5', '#cfb2e8', '#ae82d6', '#8a52bd', '#642f96', '#3b1463'], km: 100, note: '周圍約 25 公里內，都市用地占陸地的比例。', what: v => `都市居民約 ${v.toLocaleString()} 萬人`,
  top: [['珠江三角洲（廣州、深圳、香港）', 113.58, 22.79, 5460], ['長江三角洲（上海、蘇州、杭州）', 120.7, 30.97, 4710], ['東京都市圈', 139.6, 35.83, 4070], ['德里都市圈', 77.46, 29.2, 3360], ['北京、天津', 117.1, 39.63, 3350], ['雅加達、萬隆', 107.34, -6.18, 3310], ['孟買、浦那', 73.68, 19.25, 3050], ['開羅、尼羅河三角洲', 30.7, 30.65, 2970], ['首爾、仁川、大田', 127.29, 37.06, 2910], ['聖保羅都市圈', -46.64, -23.18, 2460], ['大阪、京都、名古屋', 136.17, 34.9, 2320], ['達卡都市圈', 89.67, 23.62, 2280], ['拉合爾、古吉蘭瓦拉', 73.68, 32.08, 2240], ['馬尼拉都市圈', 120.79, 14.64, 2240], ['墨西哥城、普埃布拉', -98.85, 19.59, 2130]]},
 rain: {n: '降雨', ch: 0, u: '毫米', lv: [100, 250, 500, 1000, 2000, 4000], enc: v => 2.3 * Math.sqrt(v), dec: b => (b / 2.3) ** 2, col: ['#dcf3e4', '#a9e0c6', '#66c4a5', '#2a9d84', '#0c6e62', '#043f3b'], km: 150, note: '1991–2020 年平均，每年毫米數。', what: v => `年平均降雨約 ${v.toLocaleString()} 毫米`,
  top: [['哥倫比亞太平洋岸（喬科）', -77.49, 5.77, 5720], ['緬甸西岸（若開）', 93.37, 19.59, 4700], ['新幾內亞南坡', 136.7, -4.95, 4450], ['蘇門答臘西北岸', 99.17, .32, 4310], ['婆羅洲西北部', 113.49, 1.02, 4300], ['巴布亞紐幾內亞高地南側', 141.53, -6.18, 3930], ['印度東北（乞拉朋吉一帶）', 91.87, 25.11, 3820], ['柬埔寨與泰國東南沿海', 102.68, 11.7, 3700], ['喀麥隆火山沿岸', 10.4, 4.01, 3680], ['獅子山與幾內亞沿海', -12.89, 8.04, 3510], ['哥倫比亞亞馬遜（卡克塔）', -75.74, .32, 3440], ['法屬圭亞那東部', -51.57, 4.36, 3300], ['蘇拉威西中部', 120.88, -2.85, 3280], ['印度西南岸（西高止山）', 74.91, 12.57, 3240], ['蘇門答臘西南部', 102.51, -4.25, 3220]]}};
const denAt = (x, z, k) => { const lf = lfile(k); if (lf && val(lf, Math.min(DW - 1, Math.max(0, (x / WX + .5) * DW | 0)), Math.min(DH - 1, Math.max(0, (z / DZ + .5) * DH | 0)), 0) === null) return '…'; if (k === 'kop') { const a = Math.min(DW - 1, Math.max(0, (x / WX + .5) * DW | 0)), b = Math.min(DH - 1, Math.max(0, (z / DZ + .5) * DH | 0)), i = Math.round(val('climate', a, b, 1) / 8); return `${KG[KI[i] - 1][0]}（${KC[i]}）`; } if (k === 'topo') return `海拔約 ${Math.round(samp(EL, x / WX + .5, z / DZ + .5)).toLocaleString()} 公尺`; if (k === 'mine' || k === 'sat') return ''; if (k !== 'pop' && k !== 'snow' && toLL(x, z)[1] < -60) return '無資料'; if (k === 'soil') { const i = Math.round(val('extra', Math.min(DW - 1, Math.max(0, (x / WX + .5) * DW | 0)), Math.min(DH - 1, Math.max(0, (z / DZ + .5) * DH | 0)), 2) / 8); return i ? SG[i - 1][0] : '無資料'; } const D = DEN[k], a = Math.min(DW - 1, Math.max(0, (x / WX + .5) * DW | 0)), b = Math.min(DH - 1, Math.max(0, (z / DZ + .5) * DH | 0)), v = D.dec(val(lf, a, b, k === 'rain' ? 0 : D.ch)); if (k === 'rain') { const m = v < 100 ? 5 : v < 1000 ? 10 : 50; return `約 ${(Math.round(v / m) * m).toLocaleString()} 毫米`; }
 if (k === 'gdp') { if (v < 1) return '幾乎沒有'; const r = q => { const m = 10 ** (Math.floor(Math.log10(q)) - 1); return +(Math.round(q / m) * m).toPrecision(3); }; return v < 9950 ? `約 ${r(v).toLocaleString()} 萬美元／km²` : `約 ${r(v / 1e4)} 億美元／km²`; }
 if (k === 'gpc') return v < .1 ? '無資料' : v < 9.95 ? `約 ${(Math.round(v * 10) * 100).toLocaleString()} 美元` : `約 ${+(v / 10).toFixed(1)} 萬美元`;
 if (k === 'snow') return v > 108 ? '冰川或冰蓋' : v < 1 ? '幾乎沒有積雪' : `積雪 ${Math.round(v)}%`;
 if (k === 'light') return v < 2 ? '幾乎沒有' : Math.round(v) + '%';
 if (k === 'tmp') return `約 ${v.toFixed(1)}°C`;
 if (k !== 'pop') return v < .5 ? '幾乎沒有' : Math.round(v) + '%'; if (v < 1) return '不到 1 人／km²'; const m = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return '約 ' + (Math.round(v / m) * m).toLocaleString() + ' 人／km²'; };
const area = new Uint32Array(256); for (const v of ID) area[v]++;
const tex = i => { const t = new T.Texture(i); t.colorSpace = T.NoColorSpace; t.needsUpdate = true; return t; };
let map = tex(ti); map.anisotropy = R.capabilities.getMaxAnisotropy();
const idt = tex(ii); idt.minFilter = idt.magFilter = T.NearestFilter; idt.generateMipmaps = false;
const noT = new T.DataTexture(new Uint8Array(4), 1, 1); noT.needsUpdate = true;
let topC; const topt = () => { if (topC) return topC; const topD = new Uint16Array(HW * HH); for (let i = 0; i < topD.length; i++) topD[i] = T.DataUtils.toHalfFloat(EL[(HH - 1 - (i / HW | 0)) * HW + i % HW] / 255); const t = topC = new T.DataTexture(topD, HW, HH, T.RedFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = T.RepeatWrapping; t.needsUpdate = true; return t; };
const topTop = () => { for (const t of DEN.topo.top) { const [x, z] = toXZ(t[1], t[2]), r = 150 / 40030 * WX / Math.cos(t[2] * Math.PI / 180); let s = 0, n = 0; for (let i = -9; i < 10; i++) for (let j = -9; j < 10; j++) if (i * i + j * j < 82) { const X = Math.min(HW - 1, ((x + i / 9 * r) / WX + .5) * HW | 0), Y = ((z + j / 9 * r) / DZ + .5) * HH | 0; s += EL[Y * HW + X]; n++; } t[3] = Math.round(s / n / 10) * 10; } };
const kopt = lazy(() => { const kopD = new Uint8Array(DW * DH), e = LY.climate.d(); for (let i = 0; i < kopD.length; i++) kopD[i] = KI[Math.round(e[i * 4 + 1] / 8)]; const t = new T.DataTexture(kopD, DW, DH, T.RedFormat); t.unpackAlignment = 1; t.wrapS = T.RepeatWrapping; t.needsUpdate = true; return t; });
const soilt = lazy(() => { const d = new Uint8Array(DW * DH), e = LY.extra.d(); for (let i = 0; i < d.length; i++) d[i] = Math.round(e[i * 4 + 2] / 8); const t = new T.DataTexture(d, DW, DH, T.RedFormat); t.unpackAlignment = 1; t.wrapS = T.RepeatWrapping; t.needsUpdate = true; return t; });
const hex = c => { const h = parseInt(c.slice(1), 16); return new T.Vector3((h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255); }, pals = g => Array.from({length: 17}, (_, i) => hex(i && g[i - 1] ? g[i - 1][1] : '#dddddd'));
const lutD = new Uint8Array(1024), lut = new T.DataTexture(lutD, 256, 1); lut.needsUpdate = true;

const small = Math.min(innerWidth, innerHeight) < 600, GX = small ? 640 : 1024, GZ = Math.round(GX * DZ / WX);
const n = (GX + 1) * (GZ + 1), pos = new Float32Array(n * 3), aH = new Float32Array(n), aL = new Float32Array(n), aS = new Float32Array(n * 2), aI = new Float32Array(n);
const samp = (A, u, v) => { const x = Math.min(HW - 1.001, Math.max(0, u * HW - .5)), y = Math.min(HH - 1.001, Math.max(0, v * HH - .5)), a = x | 0, b = y | 0, p = x - a, q = y - b, k = b * HW + a; return (A[k] * (1 - p) + A[k + 1] * p) * (1 - q) + (A[k + HW] * (1 - p) + A[k + HW + 1] * p) * q; };
const idAt = (u, v) => u < 0 || v < 0 || u >= 1 || v >= 1 ? 0 : ID[(v * IH | 0) * IW + (u * IW | 0)];
const relief = () => { for (let j = 0, k = 0; j <= GZ; j++) for (let i = 0; i <= GX; i++, k++) { const u = i / GX, v = j / GZ, d = 1 / GX, e = 1 / GZ;
  pos[k * 3] = (u - .5) * WX; pos[k * 3 + 2] = (v - .5) * DZ; aH[k] = samp(HU, u, v); aL[k] = samp(LD, u, v) / 255; aI[k] = idAt(Math.min(u, .99999), Math.min(v, .99999));
  aS[k * 2] = (samp(HU, u + d, v) - samp(HU, u - d, v)) / (2 * d * WX); aS[k * 2 + 1] = (samp(HU, u, v + e) - samp(HU, u, v - e)) / (2 * e * DZ); }
for (let j = 0; j <= GZ; j++) { const a = j * (GX + 1), b = a + GX; aH[a] = aH[b] = (aH[a] + aH[b]) / 2; aL[a] = aL[b] = (aL[a] + aL[b]) / 2; } }; relief();
const ix = new Uint32Array(GX * GZ * 6); for (let j = 0, k = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const a = j * (GX + 1) + i, b = a + GX + 1; ix.set([a, b, a + 1, b, b + 1, a + 1], k); k += 6; }
const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('aH', new T.BufferAttribute(aH, 1)); geo.setAttribute('aL', new T.BufferAttribute(aL, 1)); geo.setAttribute('aS', new T.BufferAttribute(aS, 2)); geo.setAttribute('aI', new T.BufferAttribute(aI, 1)); geo.setIndex(new T.BufferAttribute(ix, 1));
const U = {civ: {value: 0}, ct: {value: noT}, cls: {value: 0}, kh: {value: 0}, pal: {value: pals(KG)}, low: {value: hex('#e6e6e0')}, nite: {value: 0}, lnk: {value: 1}, sat: {value: 0}, bd: {value: 1}, gr: {value: 0}, den: {value: noT}, dsz: {value: new T.Vector2(DW, DH)}, don: {value: 0}, dch: {value: new T.Vector3()}, dlv: {value: new Float32Array(6)}, dco: {value: [0, 1, 2, 3, 4, 5].map(() => new T.Vector3())}, cut: {value: new T.Vector4(9, 9, -9, -9)}, br: {value: 0}, map: {value: map}, idt: {value: idt}, lut: {value: lut}, ex: {value: 1.6}, sel: {value: -1}, hov: {value: -1}, lift: {value: 0}, th: {value: 0}, sz: {value: new T.Vector2(IW, IH)}, dim: {value: new T.Vector2(WX, DZ)}, gm: {value: 0}, cc: {value: new T.Vector3()}, org: {value: new T.Vector2()}};
// 球面座標：以目前注視點為頂端，平面與球面可連續變形
const GLSL = `uniform float gm; uniform vec3 cc; uniform vec2 org;
 vec3 sph(float lo,float la){ float d=lo-cc.x; return vec3(cos(la)*sin(d), cc.y*sin(la)+cc.z*cos(la)*cos(d), -(cc.z*sin(la)-cc.y*cos(la)*cos(d))); }
 vec3 ball(vec3 g,float h){ return vec3(org.x,-${RG.toFixed(6)},org.y)+g*(${RG.toFixed(6)}+h); }`;
const LIMB = `c*=mix(1.,.42+.66*pow(max(dot(normalize(vG),normalize(cameraPosition-vP)),0.),.55),gm);`;
const mat = new T.ShaderMaterial({uniforms: U, side: T.DoubleSide, vertexShader: `
 attribute float aH,aL,aI; attribute vec2 aS; uniform float ex,sel,lift; uniform vec2 dim; varying vec2 vU; varying vec3 vN,vG,vP; ${GLSL}
 void main(){ vU=position.xz/dim+.5; vec3 p=position; p.y=aH*ex+aL*${BASE}+(abs(aI-sel)<.5?lift:0.); vN=vec3(-aS.x*ex,1.,-aS.y*ex); float my=${M.yn.toFixed(7)}-vU.y*${(M.yn - M.ys).toFixed(7)}; vG=sph(vU.x*6.2831853+${(M.lon0 * RAD).toFixed(7)},2.5*(atan(exp(.8*my))-.78539816)); if(gm>0.) p=mix(p,ball(vG,p.y),gm); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
 fragmentShader: `
 precision highp float; uniform sampler2D map,idt,lut,den,ct; uniform vec3 pal[17],low; uniform float nite,lnk,sat,bd,gr,cls,kh,civ,don,dlv[6]; uniform vec2 dsz; uniform vec3 dch,dco[6]; uniform float sel,hov,th; uniform vec2 sz; uniform float gm,br; uniform vec4 cut; varying vec2 vU; varying vec3 vN,vG,vP;
#ifdef PATCH
 uniform sampler2D ht,cv,sv; uniform vec4 box;
 vec3 seac(float d){ vec3 c=vec3(150.,222.,240.); c=mix(c,vec3(118.,205.,235.),clamp(d/120.,0.,1.)); c=mix(c,vec3(92.,186.,228.),clamp((d-120.)/80.,0.,1.)); c=mix(c,vec3(52.,150.,212.),clamp((d-200.)/1300.,0.,1.)); c=mix(c,vec3(28.,118.,190.),clamp((d-1500.)/2000.,0.,1.)); c=mix(c,vec3(16.,90.,164.),clamp((d-3500.)/2000.,0.,1.)); return mix(c,vec3(8.,50.,112.),clamp((d-5500.)/3500.,0.,1.))/255.; }
 float hsh(vec2 g,float z){ vec2 n=-g*.0048828*z; return (-.5*n.x-.5*n.y+.707)/sqrt(dot(n,n)+1.); }
#endif
 float gid(vec2 c){ return floor(texture2D(idt,vec2((c.x+.5)/sz.x,1.-(c.y+.5)/sz.y)).r*255.+.5); }
 float kc(vec2 c){ return floor(texture2D(ct,(c+.5)/dsz).r*255.+.5); }
 vec3 pc(float i){ vec3 c=pal[0]; for(int j=1;j<17;j++) if(abs(float(j)-i)<.5) c=pal[j]; return c; }
 // 三次 B 樣條取樣，讓等值線平滑
 float dv(vec2 u){ vec2 p=u*dsz-.5, b=floor(p), f=p-b, f2=f*f, f3=f2*f; vec2 w0=(1.-f)*(1.-f)*(1.-f)/6., w1=(4.-6.*f2+3.*f3)/6., w3=f3/6., w2=1.-w0-w1-w3, s0=w0+w1, s1=w2+w3; vec2 a=(b-.5+w1/s0)/dsz, c=(b+1.5+w3/s1)/dsz;
  a.y=1.-a.y; c.y=1.-c.y; return 255.*dot(dch,s0.y*(s0.x*texture2D(den,a).rgb+s1.x*texture2D(den,vec2(c.x,a.y)).rgb)+s1.y*(s0.x*texture2D(den,vec2(a.x,c.y)).rgb+s1.x*texture2D(den,c).rgb)); }
 void main(){ if(vU.x>cut.x&&vU.y>cut.y&&vU.x<cut.z&&vU.y<cut.w) discard; vec3 c=texture2D(map,vec2(vU.x,1.-vU.y)).rgb; vec3 n=normalize(vN); float la=1.;
#ifdef PATCH
  vec2 r=(vU-box.xy)/box.zw; vec4 e=texture2D(ht,r), a=texture2D(cv,vec2(r.x,1.-r.y)); vec3 cl=a.rgb/max(a.a,.004); la=a.a;
  float wt=smoothstep(.13,.2,cl.b-max(cl.r,cl.g)); vec3 tl=mix(cl,vec3(.588,.431,.314),clamp((e.z-900.)/4500.,0.,1.)*.38*(1.-don)); tl=mix(tl,vec3(1.),clamp((e.z-4700.)/1300.,0.,1.)*.75*(1.-don));
  tl=mix(tl*clamp(.52+.68*hsh(e.xy,1./980.),.5,1.2),cl,wt); vec3 sc=seac(max(0.,-e.z))*clamp(.5+.7*hsh(e.xy,1./2600.),.55,1.2);
  if(sat>.5){ sc=texture2D(sv,vec2(r.x,1.-r.y)).rgb; sc*=mix(1.,clamp(.45+.78*hsh(e.xy,1./980.),.6,1.22),e.w); tl=cl; }
  vec2 ed=min(r,1.-r); c=mix(c,mix(sc,tl,la),smoothstep(.004,.05,min(ed.x,ed.y)));
#endif

  if(sat>.5) c=pow(c,vec3(.68))*1.06;
  float li=dot(n,normalize(vec3(-.55,.9,-.55)))/.757; 
  vec2 q=vU*sz-.5, b=floor(q), f=q-b; vec4 I=vec4(gid(b),gid(b+vec2(1,0)),gid(b+vec2(0,1)),gid(b+vec2(1,1)));
  vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);
  #ifndef PATCH
  if(th>0.){ vec4 k=texture2D(lut,vec2((I.x+.5)/256.,.5))*w.x+texture2D(lut,vec2((I.y+.5)/256.,.5))*w.y+texture2D(lut,vec2((I.z+.5)/256.,.5))*w.z+texture2D(lut,vec2((I.w+.5)/256.,.5))*w.w;
   float l=clamp(dot(c,vec3(.3,.59,.11))/.76,.35,1.18); c=mix(c,k.rgb/max(k.a,.001)*l,k.a*th); }
#endif

  if(don>0.){ float ld=dot(w,step(vec4(.5),I)), ln=0.; vec3 k=low; c*=1.-.62*nite; vec2 kq=vU*dsz-.5; float kw=length(fwidth(kq));
   if(cls>.5){ vec2 kb=floor(kq), kf=kq-kb; vec4 C=vec4(kc(kb),kc(kb+vec2(1,0)),kc(kb+vec2(0,1)),kc(kb+vec2(1,1))), W=vec4((1.-kf.x)*(1.-kf.y),kf.x*(1.-kf.y),(1.-kf.x)*kf.y,kf.x*kf.y);
    vec4 S=vec4(dot(W,vec4(lessThan(abs(C-C.x),vec4(.5)))),dot(W,vec4(lessThan(abs(C-C.y),vec4(.5)))),dot(W,vec4(lessThan(abs(C-C.z),vec4(.5)))),dot(W,vec4(lessThan(abs(C-C.w),vec4(.5)))));
    float m=S.x, i=C.x; if(S.y>m){m=S.y;i=C.y;} if(S.z>m){m=S.z;i=C.z;} if(S.w>m){m=S.w;i=C.w;}
    vec4 O=S*step(vec4(.5),abs(C-i)); float o=max(max(O.x,O.y),max(O.z,O.w)); k=pc(i); if(kh>.5&&abs(i-kh)>.5) k=mix(k,vec3(.88),.85);
    ln=(1.-smoothstep(kw*.7,kw*2.2,m-o))*step(.001,o)*(1.-smoothstep(.25,.7,kw)); }
   else { float v=dv(vU);
#ifdef PATCH
    if(civ>0.) v=mix(v,e.z,smoothstep(.004,.05,min(ed.x,ed.y)));
#endif
    float fw=max(fwidth(v),.02);
    if(civ>0.){ float t=abs(fract(v/civ+.5)-.5)*civ; ln=.55*(1.-smoothstep(.4,1.2,t/fw))*(1.-smoothstep(.12,.4,fw/civ))*step(5.,v); }
   for(int i=0;i<6;i++){ k=mix(k,dco[i],smoothstep(-.7,.7,(v-dlv[i])/fw)); float gap=i<5?dlv[i+1]-dlv[i]:dlv[5]-dlv[4]; ln=max(ln,(1.-smoothstep(.5,1.4,abs(v-dlv[i])/fw))*(1.-smoothstep(.2,.55,fw/gap))); } }
   
#ifdef PATCH
   ld=la; float l=clamp(dot(c,vec3(.3,.59,.11))/.9,.6,1.08); k=mix(k,vec3(.24,.56,.82),wt*.75);
#else
   float l=clamp(dot(c,vec3(.3,.59,.11))/.76,.6,1.08);
#endif
   k=mix(k,k*.42,ln*.8*lnk); c=mix(c,k*mix(1.,l,.6),ld*don); }
  // 國界：遠看以 1 像素間隔取樣，近看用雙線性邊界；放大區塊用向量線
  if(bd>.5){ float g=0.;
#ifdef PATCH
   if(sat<.5) g=texture2D(sv,vec2(r.x,1.-r.y)).a*smoothstep(.004,.02,min(ed.x,ed.y));
#else
   vec2 fx=vec2(length(vec2(dFdx(q.x),dFdy(q.x))),length(vec2(dFdx(q.y),dFdy(q.y)))); float kw=length(fx);
   if(kw>.9){ float o=gid(floor(q+.5)); if(o>.5) for(int j=0;j<8;j++){ float a=float(j)*.7853982; float t=gid(floor(q+.5+vec2(cos(a),sin(a))*max(fx,vec2(.75)))); g+=step(.5,t)*step(.5,abs(t-o)); } g=smoothstep(0.,3.,g); }
   else { vec4 S=vec4(dot(w,vec4(lessThan(abs(I-I.x),vec4(.5)))),dot(w,vec4(lessThan(abs(I-I.y),vec4(.5)))),dot(w,vec4(lessThan(abs(I-I.z),vec4(.5)))),dot(w,vec4(lessThan(abs(I-I.w),vec4(.5)))));
    float m=S.x, i=I.x; if(S.y>m){m=S.y;i=I.y;} if(S.z>m){m=S.z;i=I.z;} if(S.w>m){m=S.w;i=I.w;}
    vec4 O=S*step(vec4(.5),abs(I-i))*step(vec4(.5),I); float o=max(max(O.x,O.y),max(O.z,O.w)); g=step(.5,i)*step(.001,o)*(1.-smoothstep(kw*.9,kw*2.,m-o)); }
#endif
   c=mix(c,nite+sat>.5?vec3(.86,.89,.95):vec3(.2,.07,.13),g*(nite+sat>.5?.7:.78)); }
  float ms=dot(w,vec4(lessThan(abs(I-sel),vec4(.5)))), mh=dot(w,vec4(lessThan(abs(I-hov),vec4(.5))));
  
#ifdef PATCH
  c*=mix(clamp(.55+.45*li,.72,1.2),clamp(.7+.3*li,.86,1.1),don);
#else
  c*=mix(clamp(.35+.65*li,.55,1.35),clamp(.6+.4*li,.8,1.12),don);
#endif
   c=pow(c,vec3(1.-.3*br));
  c=mix(c,vec3(1.),mh*.18+ms*.1); 
#ifndef PATCH
  c=mix(c,vec3(1.,.97,.75),smoothstep(.25,1.,4.*ms*(1.-ms))*.95);
#endif
 ${LIMB}
  // 經緯線：依底色深淺選用深色或白色，赤道加粗
  if(gr>0.){ float my=${M.yn.toFixed(7)}-vU.y*${(M.yn - M.ys).toFixed(7)}, gl=143.2394488*(atan(exp(.8*my))-.78539816); vec2 g=vec2(vU.x*360.+${M.lon0.toFixed(5)},gl)/gr, fg=max(fwidth(g),vec2(1e-6)), e=abs(fract(g+.5)-.5)/fg; float s=1.-smoothstep(.35,1.15,min(e.x,abs(gl)<gr*.5?e.y*.55:e.y)); float L=dot(c,vec3(.3,.59,.11)); c=mix(c,mix(vec3(1.),vec3(.04,.12,.28),smoothstep(.42,.55,L)),s*.5); }
  gl_FragColor=vec4(c,1.); }`});
// 向量資料：國界（kind 0/1，可描邊者 +10；2 為只描邊線段）、湖泊 3/4、河流 20+級別
let VC = {ch: {}, col: {}, riv: []}, LANDV = [], LAKEV = [], RIVV = [], fine = false;
const vecs = () => { VC = window.VEC; window.VEC = null; const QX = WX / VC.q, VI = (() => { const b = atob(VC.d), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); const D = new Int16Array(u.buffer); let o = 0;
  return VC.meta.map(([k, a, n, X, Y]) => { const p = new Float32Array(n * 2); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { if (i) { X += D[o++]; Y += D[o++]; } const x = p[i * 2] = X * QX - WX / 2, z = p[i * 2 + 1] = Y * QX - DZ / 2; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } return {k, a, p, x0, x1, z0, z1}; }); })(); VC.d = VC.meta = null;
 LANDV = VI.filter(v => v.k % 10 < 3 && v.k < 20); LAKEV = VI.filter(v => v.k === 3 || v.k === 4); RIVV = VI.filter(v => v.k >= 20); };
// 精確國家判定：由向量多邊形計算，海岸線與畫面一致
const inRing = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
const idVec = (x, z) => { let id = 0, on = false; for (const v of LANDV) { const k = v.k % 10; if (k === 2) continue; if (!k) { if (on) return id; on = false; } else if (!on) continue; for (const o of [0, WX]) if (x >= v.x0 + o && x <= v.x1 + o && z >= v.z0 && z <= v.z1 && inRing(v.p, x - o, z)) { on = !k; id = v.a; } } return on ? id : 0; };
// 高解析地形分塊：需要時才載入
const HC = new Map(), hcv = document.createElement('canvas'), hcx = hcv.getContext('2d', {willReadFrequently: true}); hcv.width = hcv.height = 512; let hcT = 0;
window.HCH = async (k, src) => { const im = await img(src); hcx.drawImage(im, 0, 0); const d = hcx.getImageData(0, 0, 512, 512).data, e = new Int16Array(262144), l = new Uint8Array(262144); for (let i = 0; i < e.length; i++) { e[i] = d[i * 4] * 256 + d[i * 4 + 1] - 12000; l[i] = d[i * 4 + 2]; } HC.set(k, {e, l}); clearTimeout(hcT); hcT = setTimeout(() => { if (reg) { terrain(); dirty = true; } }, 60); };
const need = k => { const c = HC.get(k); if (c) { HC.delete(k); HC.set(k, c); return c.e ? c : null; } if (!VC.ch[k]) return null; HC.set(k, {}); const t = document.createElement('script'); t.src = `data/detail/${k}.js`; t.onload = () => t.remove(); t.onerror = () => { t.remove(); HC.delete(k); }; document.head.append(t); return null; };
// 近看區塊：地形取自分塊，國土／河流／國界由向量即時繪製
const PN = 512, CW = small ? 2048 : Math.min(4096, R.capabilities.maxTextureSize), pg = new T.BufferGeometry(), pn = (PN + 1) ** 2, pP = new Float32Array(pn * 3), pH = new Float32Array(pn), pL = new Float32Array(pn), pS = new Float32Array(pn * 2), pI = new Float32Array(pn);
{ const q = new Uint32Array(PN * PN * 6); for (let j = 0, k = 0; j < PN; j++) for (let i = 0; i < PN; i++) { const a = j * (PN + 1) + i, b = a + PN + 1; q.set([a, b, a + 1, b, b + 1, a + 1], k); k += 6; } pg.setIndex(new T.BufferAttribute(q, 1)); for (const [n, a, z] of [['position', pP, 3], ['aH', pH, 1], ['aL', pL, 1], ['aS', pS, 2], ['aI', pI, 1]]) pg.setAttribute(n, new T.BufferAttribute(a, z)); }
const cvs = document.createElement('canvas'), cx2 = cvs.getContext('2d'); cvs.width = cvs.height = CW; const cvt = new T.CanvasTexture(cvs); cvt.colorSpace = T.NoColorSpace; cvt.premultiplyAlpha = true; cvt.anisotropy = 8; cvt.minFilter = T.LinearMipmapLinearFilter; R.extensions.get('OES_texture_float_linear');
const svs = document.createElement('canvas'), sx2 = svs.getContext('2d'); svs.width = svs.height = 1; const svt = new T.CanvasTexture(svs); svt.colorSpace = T.NoColorSpace; svt.anisotropy = 8; svt.minFilter = T.LinearMipmapLinearFilter;
const PU = {sv: {value: svt}, cut: {value: new T.Vector4(9, 9, -9, -9)}, box: {value: new T.Vector4(0, 0, 1, 1)}, ht: {value: null}, cv: {value: cvt}};
const patch = new T.Mesh(pg, new T.ShaderMaterial({defines: {PATCH: 1}, uniforms: {...U, ...PU}, side: T.DoubleSide, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader})); patch.frustumCulled = false; patch.visible = false;
const coarse = (A, u, v) => { const x = Math.min(GX - .001, u * GX), y = Math.min(GZ - .001, v * GZ), a = x | 0, b = y | 0, p = x - a, q = y - b, k = b * (GX + 1) + a, m = k + GX + 1; return (A[k] * (1 - p) + A[k + 1] * p) * (1 - q) + (A[m] * (1 - p) + A[m + 1] * p) * q; };
let reg = null, pk = '';
const rs = (A, x, z) => { const u = Math.min(reg.n - 1.001, Math.max(0, (x - reg.x) / reg.w * reg.n - .5)), v = Math.min(reg.n - 1.001, Math.max(0, (z - reg.z) / reg.w * reg.n - .5)), a = u | 0, b = v | 0, p = u - a, q = v - b, k = b * reg.n + a; return (A[k] * (1 - p) + A[k + 1] * p) * (1 - q) + (A[k + reg.n] * (1 - p) + A[k + reg.n + 1] * p) * q; };
const terrain = () => { const {n, g, st, px: X0, py: Y0} = reg, E = reg.E, L = reg.L, F = reg.F, fine = g > HW, up = g / HW;
  if (!fine) for (let j = 0, k = 0; j < n; j++) for (let i = 0, q = (Y0 + j) * HW + X0; i < n; i++, k++, q++) { E[k] = EL[q]; L[k] = LD[q] / 255; }
  else { const c0 = X0 >> 9, c1 = X0 + n * st - 1 >> 9, r0 = Y0 >> 9, r1 = Y0 + n * st - 1 >> 9;
   for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const t = need(c + '_' + r), i0 = Math.max(0, Math.ceil(((c << 9) - X0) / st)), i1 = Math.min(n, Math.ceil(((c + 1 << 9) - X0) / st)), j0 = Math.max(0, Math.ceil(((r << 9) - Y0) / st)), j1 = Math.min(n, Math.ceil(((r + 1 << 9) - Y0) / st));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const X = X0 + i * st, Y = Y0 + j * st, k = j * n + i;
     if (t) { const a = (Y & 511) * 512 + (X & 511); if (st === 1) { E[k] = t.e[a]; L[k] = t.l[a] / 255; } else { const b = (X & 511) < 511 ? 1 : 0, d = (Y & 511) < 511 ? 512 : 0; E[k] = (t.e[a] + t.e[a + b] + t.e[a + d] + t.e[a + b + d]) / 4; L[k] = (t.l[a] + t.l[a + b] + t.l[a + d] + t.l[a + b + d]) / 1020; } }
     else { const u = (X + st / 2) / g, v = (Y + st / 2) / (g * HH / HW); E[k] = samp(EL, u, v); L[k] = samp(LD, u, v) / 255; } } } }
  while (HC.size > 90) HC.delete(HC.keys().next().value);
  const s = n / reg.w / 2; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const a = i ? k - 1 : k, b = i < n - 1 ? k + 1 : k, c = j ? k - n : k, d = j < n - 1 ? k + n : k; F[k * 4] = (E[b] - E[a]) * s; F[k * 4 + 1] = (E[d] - E[c]) * s; F[k * 4 + 2] = E[k]; F[k * 4 + 3] = L[k]; }
  reg.t.needsUpdate = true; const N = PN + 1, q = reg.w / PN;
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const x = reg.x + i * q, z = reg.z + j * q, u = Math.min(.99999, Math.max(0, x / WX + .5)), v = Math.min(.99999, Math.max(0, z / DZ + .5)), e = Math.min(1, Math.min(i, j, PN - i, PN - j) / 24); pP[k * 3] = x; pP[k * 3 + 2] = z; let l = rs(L, x, z), h = huv(rs(E, x, z), l); if (e < 1) { h = h * e + coarse(aH, u, v) * (1 - e); l = l * e + coarse(aL, u, v) * (1 - e); } pH[k] = h; pL[k] = l; pI[k] = idAt(u, v); }
  for (let t = 0; t < 2; t++) { for (let j = 0; j < N; j++) { let a = pH[j * N]; for (let i = 1; i < PN; i++) { const k = j * N + i, b = pH[k]; pH[k] = (a + 2 * b + pH[k + 1]) / 4; a = b; } } for (let i = 0; i < N; i++) { let a = pH[i]; for (let j = 1; j < PN; j++) { const k = j * N + i, b = pH[k]; pH[k] = (a + 2 * b + pH[k + N]) / 4; a = b; } } } // 立體形狀略為平滑，細節由陰影呈現
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const a = Math.max(0, i - 1), b = Math.min(PN, i + 1), c = Math.max(0, j - 1), d = Math.min(PN, j + 1); pS[k * 2] = (pH[j * N + b] - pH[j * N + a]) / ((b - a) * q); pS[k * 2 + 1] = (pH[d * N + i] - pH[c * N + i]) / ((d - c) * q); }
  for (const n in pg.attributes) pg.attributes[n].needsUpdate = true; };
// 衛星影像：全圖 base 與 2048 像素分塊（1/32768 圖寬），用到才載入
const SC = new Map(), SW = 32768, SH = Math.round(SW * DZ / WX), SN = 2048; let satb = null, satw = 0, sT = 0;
const sload = k => { if (SC.has(k)) { const v = SC.get(k); SC.delete(k); SC.set(k, v); return v; } SC.set(k, null); const t = document.createElement('script'); t.src = `data/sat/${k}.js`; t.onload = () => t.remove(); t.onerror = () => { t.remove(); SC.delete(k); }; document.head.append(t); return null; };
window.SATC = async (k, src) => { const im = await img(src); if (k === 'base') { satb = tex(im); satb.anisotropy = R.capabilities.getMaxAnisotropy(); if (dk === 'sat') { U.map.value = satb; U.sat.value = 1; if (reg) paint(); dirty = true; } return; } SC.set(k, im); clearTimeout(sT); sT = setTimeout(() => { if (dk === 'sat' && reg) { spaint(); dirty = true; } }, 80); };
const spaint = () => { if (!satb) return; if (svs.width !== CW) { svs.width = svs.height = CW; svt.dispose(); } const c = sx2, b = satb.image, k = SW / WX, X = (reg.x + WX / 2) * k, Y = (reg.z + DZ / 2) * k, w = reg.w * k, s = CW / w, q = b.width / SW; c.imageSmoothingQuality = 'high'; c.drawImage(b, X * q, Y * q, w * q, w * q, 0, 0, CW, CW);
  for (let j = Math.floor(Y / SN); j * SN < Math.min(Y + w, SH); j++) for (let i = Math.floor(X / SN); i * SN < Math.min(X + w, SW); i++) { if (i < 0 || j < 0) continue; const m = sload(i + '_' + j), h = Math.min(SN, SH - j * SN); if (m) c.drawImage(m, 0, 0, SN, h, (i * SN - X) * s, (j * SN - Y) * s, SN * s, h * s); }
  for (const [k, v] of SC) { if (SC.size <= 40) break; if (v) SC.delete(k); } svt.needsUpdate = true; };
const rmax = () => reg && patch.visible ? (reg.w > 3 ? 27 : reg.w > 2 ? 29 : 32) : 26;
const paint = () => { const c = cx2, k = CW / reg.w, x1 = reg.x + reg.w, z1 = reg.z + reg.w, vis = (v, o) => v.x1 + o > reg.x && v.x0 + o < x1 && v.z1 > reg.z && v.z0 < z1, sel = U.sel.value, f = CW / 4096; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, CW, CW); c.lineJoin = c.lineCap = 'round';
  const path = (v, o) => { const p = v.p, a = o - reg.x, b = -reg.z; c.moveTo((p[0] + a) * k, (p[1] + b) * k); for (let i = 2; i < p.length; i += 2) c.lineTo((p[i] + a) * k, (p[i + 1] + b) * k); };
  // 衛星圖只畫陸上國界，略過海岸線
  const inland = (v, o, c = cx2) => { const p = v.p, a = o - reg.x, b = -reg.z; if (!v.f) { v.f = new Uint8Array(p.length / 2); for (let i = 0; i < p.length; i += 2) v.f[i / 2] = +(samp(LD, ((p[i] / WX + .5) % 1 + 1) % 1, p[i + 1] / DZ + .5) > 250); } for (let i = 0; i < p.length; i += 2) i && v.f[i / 2] && v.f[i / 2 - 1] ? c.lineTo((p[i] + a) * k, (p[i + 1] + b) * k) : c.moveTo((p[i] + a) * k, (p[i + 1] + b) * k); };
  const color = id => key && lutD[id * 4 + 3] ? `rgb(${lutD[id * 4]},${lutD[id * 4 + 1]},${lutD[id * 4 + 2]})` : dk ? '#e6e6e0' : VC.col[id] || '#e2c4a0';
  const SA = dk === 'sat'; if (SA) spaint(); for (const o of [0, WX]) { let open = 0, id = 0; if (!SA) { const end = () => { if (open) { c.fillStyle = c.strokeStyle = color(id); c.fill('evenodd'); c.lineWidth = 1; c.stroke(); } open = 0; };
   for (const v of LANDV) { const t = v.k % 10; if (t === 2) continue; if (!t) { end(); if (vis(v, o)) { open = 1; id = v.a; c.beginPath(); path(v, o); } } else if (open && vis(v, o)) path(v, o); } end();
   for (let l = 32; l >= 20; l--) { if (l > rmax()) continue; c.beginPath(); for (const v of RIVV) if (v.k === l && vis(v, o)) path(v, o); c.strokeStyle = '#3e8ed0'; c.lineWidth = Math.max(1.6, 8 - (l - 20) * .62) * f; c.stroke(); }
   c.beginPath(); for (const v of LAKEV) if (vis(v, o)) path(v, o); c.fillStyle = '#54ace2'; c.fill('evenodd'); }
   const bl = v => v.k >= 10 && v.k < 20 || v.k === 2; c.beginPath(); if (NM.land) for (const v of LANDV) if (bl(v) && vis(v, o)) (SA ? inland : path)(v, o); c.strokeStyle = SA ? 'rgba(235,240,250,.8)' : 'rgba(70,48,60,.5)'; c.lineWidth = (SA ? 5 : 2.6) * f; c.stroke();
   if (sel > 0) { c.beginPath(); for (const v of LANDV) if (v.a === sel && bl(v) && vis(v, o)) path(v, o); c.strokeStyle = '#fff3b0'; c.lineWidth = 7 * f; c.stroke(); } }
  if (!SA && NM.land) { if (svs.width !== CW) { svs.width = svs.height = CW; svt.dispose(); } const b = sx2; b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, CW, CW); b.lineJoin = b.lineCap = 'round'; b.strokeStyle = '#000'; b.lineWidth = 5 * f; for (const o of [0, WX]) { b.beginPath(); for (const v of LANDV) if ((v.k >= 10 && v.k < 20 || v.k === 2) && vis(v, o)) inland(v, o, b); b.stroke(); } svt.needsUpdate = true; }
  cvt.needsUpdate = true; pk = `${sel}|${key}|${dk}|${NM.land}`; };
let lateT = 0; const detail = () => { if (!fine) return; const d = G.d; if (V.d > 3.6 || d > 3.6) { if (patch.visible && V.d > 3.6) { patch.visible = false; U.cut.value.set(9, 9, -9, -9); } return; }
  const w = d < 1.25 ? 1.6 : d < 2.3 ? 2.5 : 4, h = w / 2, cl = (v, m) => Math.min(m / 2 - h, Math.max(h - m / 2, v)), f = Math.min(w * .24, d * Math.sin(G.t) * .4), gx = ((G.x + WX / 2) % WX + WX) % WX - WX / 2, X = cl(G.x === WX / 2 ? G.x : gx, WX) , cx = cl(X - Math.sin(G.a) * f, WX), cz = cl(G.z - Math.cos(G.a) * f, DZ);
  const off = reg ? Math.hypot(reg.cx - cx, reg.cz - cz) / w : 9, same = reg && reg.s === w; if (!same || off > .1) { if (!same || off > .3 || !P.size && !hold) { clearTimeout(lateT); lateT = 0; build(cx, cz, w); } else if (!lateT) lateT = setTimeout(() => { lateT = 0; dirty = true; }, 250); }
  if (pk !== `${U.sel.value}|${key}|${dk}|${NM.land}`) paint(); if (!patch.visible) { patch.visible = true; setCut(); } };
const setCut = () => { const g = reg.w * .005; U.cut.value.set((reg.x + g) / WX + .5, (reg.z + g) / DZ + .5, (reg.x + reg.w - g) / WX + .5, (reg.z + reg.w - g) / DZ + .5); };
const build = (cx, cz, w) => { const g = w > 3 ? HW : 16384, st = w === 2.5 ? 2 : 1, k = g / WX, gh = HH * g / HW, n = Math.round(w * k / st), px = Math.max(0, Math.min(g - n * st, Math.round((cx - w / 2 + WX / 2) * k))), py = Math.max(0, Math.min(gh - n * st, Math.round((cz - w / 2 + DZ / 2) * k)));
  const old = reg; reg = {s: w, cx, cz, n, g, st, px, py, x: px / k - WX / 2, z: py / k - DZ / 2, w: n * st / k}; if (old && old.n === n) Object.assign(reg, {E: old.E, L: old.L, F: old.F, t: old.t}); else { old?.t.dispose(); reg.E = new Float32Array(n * n); reg.L = new Float32Array(n * n); reg.F = new Float32Array(n * n * 4); reg.t = new T.DataTexture(reg.F, n, n, T.RGBAFormat, T.FloatType); reg.t.minFilter = reg.t.magFilter = T.LinearFilter; }
  PU.ht.value = reg.t; PU.box.value.set(reg.x / WX + .5, reg.z / DZ + .5, reg.w / WX, reg.w / DZ); terrain(); paint(); setCut(); };
const scene = new T.Scene(); scene.background = new T.Color('#0b2f5e');
const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh); scene.add(patch);
// 極區封蓋（貼圖只到北緯 84°、南緯 80°），顏色取自貼圖邊緣
const caps = [84, -80].map((la, s) => { const N = 128, K = 8, c = document.createElement('canvas'); c.width = N; c.height = 1; const x = c.getContext('2d'); x.drawImage(ti, 0, s ? ti.height - 6 : 0, ti.width, 6, 0, 0, N, 1); const q = x.getImageData(0, 0, N, 1).data, P = [], Q = [], H = [], I = []; let ah = 0, av = [0, 0, 0];
  const hh = i => { const k = (s ? GZ : 0) * (GX + 1) + Math.round((i % N) / N * GX); return [aH[k], aL[k]]; }, lift = () => { let a = 0; for (let i = 0; i < N; i++) a += hh(i)[0] / N; const o = []; for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const e = Math.min(1, k / K * (s ? 4 : 1.6)), h = hh(i); o.push(h[0] * (1 - e) + a * e, h[1] * (1 - e) + s * e); } return new T.Float32BufferAttribute(o, 2); }; for (let i = 0; i < N; i++) { for (let j = 0; j < 3; j++) av[j] += q[i * 4 + j] / N; ah += hh(i)[0] / N; }
  if (s) av = [236, 240, 245]; // 南極內陸為冰原
  for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const t = k / K, e = Math.min(1, t * (s ? 4 : 1.6)), h = hh(i); P.push((i / N * 360 + M.lon0) * RAD, (la + ((s ? -90 : 90) - la) * t) * RAD, 0); for (let j = 0; j < 3; j++) Q.push((q[(i % N) * 4 + j] * (1 - e) + av[j] * e) / 255); H.push(h[0] * (1 - e) + ah * e, h[1] * (1 - e) + s * e); if (k < K && i < N) { const a = k * (N + 1) + i, b = a + N + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('col', new T.Float32BufferAttribute(Q, 3)); g.setAttribute('ht', new T.Float32BufferAttribute(H, 2)); g.setIndex(I);
  const m = new T.Mesh(g, new T.ShaderMaterial({uniforms: U, side: T.DoubleSide, vertexShader: `attribute vec3 col; attribute vec2 ht; uniform float ex; varying vec3 vC,vG,vP; ${GLSL} void main(){ vC=col; vG=sph(position.x,position.y); vP=ball(vG,ht.x*ex+ht.y*${BASE}); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`, fragmentShader: `precision highp float; uniform float gm; varying vec3 vC,vG,vP; void main(){ vec3 c=vC; ${LIMB} gl_FragColor=vec4(c,1.); }`})); m.frustumCulled = false; m.visible = false; m.lift = () => g.setAttribute('ht', lift()); scene.add(m); return m; });
// 大氣光暈
const air = new T.Mesh(new T.SphereGeometry(RG * 1.09, 96, 64), new T.ShaderMaterial({uniforms: U, side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: `varying vec3 n,p; void main(){ n=normalize(position); p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `uniform float gm; varying vec3 n,p; void main(){ float k=clamp(dot(normalize(n),normalize(p-cameraPosition)),0.,1.); gl_FragColor=vec4(vec3(.35,.65,1.)*pow(k/.42,2.2)*.75*gm,1.); }`})); air.visible = false; scene.add(air);
const frameParts = [], BG0 = new T.Color('#0b2f5e'), BG1 = new T.Color('#04142c');
// 外框：白底藍線，像掛圖
const slab = (w, d, y, h, c) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({color: c})); m.position.y = y; scene.add(m); frameParts.push(m); };
slab(WX + .02, DZ + .02, -.36, .2, '#0a3a72'); slab(WX + .26, DZ + .26, -.42, .3, '#ffffff'); slab(WX + .36, DZ + .36, -.45, .3, '#1757ac'); slab(WX + .62, DZ + .62, -.5, .34, '#f3f5f7');
{ const g = new T.PlaneGeometry(1, 1), m = new T.MeshBasicMaterial({color: '#0a3a72', side: T.DoubleSide}); for (const [x, z, w, r] of [[0, DZ / 2, WX, 0], [0, -DZ / 2, WX, 0], [WX / 2, 0, DZ, 1], [-WX / 2, 0, DZ, 1]]) { const s = new T.Mesh(g, m); s.scale.set(w, .22, 1); s.position.set(x, -.17, z); s.rotation.y = r * Math.PI / 2; scene.add(s); frameParts.push(s); } }

// 鏡頭：目標點、距離、傾角、方位
// 名稱顯示開關（記住上次的選擇）
const NM = {land: 1, city: 1, riv: 1, mt: 1, sea: 1, comp: 1, grid: 1}; try { Object.assign(NM, JSON.parse(localStorage.getItem('names') || '{}')); } catch {} U.bd.value = NM.land; const aids = () => { $('comp').hidden = !NM.comp; $('ll').hidden = !NM.grid; }; aids();
for (const b of document.querySelectorAll('#names button,#aids button')) { const k = b.dataset.n; b.setAttribute('aria-pressed', !!NM[k]); b.onclick = () => { NM[k] = +!NM[k]; U.bd.value = NM.land; aids(); b.setAttribute('aria-pressed', !!NM[k]); try { localStorage.setItem('names', JSON.stringify(NM)); } catch {} dirty = true; }; }
const cam = new T.PerspectiveCamera(38, 1, .02, 200), V = {x: 0, z: 0, d: 20, t: .62, a: 0, m: 0, b: 0, e: .36}, G = {...V}; let dirty = true, anim = false, vw = 0, vh = 0, side = 0, lft = 0, lowP = 0, topP = 0, topL = 0; // topP：工具列占用高度，地球儀往下讓開
// 全圖視角：電腦上讓地圖左右填滿畫面，上下以北緯 78° 到南緯 56° 為主（南極可往下移動）
const NZ = 6.45, SZ = 3.6; // 平面預設範圍：約北緯 84 度到南緯 57 度
const TF = Math.tan(19 * RAD), wideV = () => vw > 760, span = t => { const g = TF * (1 - 2 * topP / vh), c = Math.cos(t), q = Math.sin(t); return [g / (c - g * q), TF / (c + TF * q)]; };
const homeZ = (d, t) => { if (!wideV()) return .1; const [u, n] = span(t), up = d * u, dn = d * n; return up + dn > DZ ? (up - dn) / 2 : Math.min(DZ / 2 - dn, up - NZ); };
const homeD = (t = G.t) => { const a = (vw - side - lft) / vh, f = TF; if (!G.m && wideV()) { const [u, n] = span(t); return Math.min(34, Math.max((NZ + SZ) / (u + n), WX * .49 / f / a * (Math.cos(t) - f * Math.sin(t)) / Math.cos(t))); } if (G.m) return Math.min(21, RG * 1.13 / Math.sin(Math.atan(f * Math.min(1 - topP / vh, a))) - RG); return Math.min(34, Math.max((WX + .8) / 2 / f / a, (DZ + .4) / 2 / f) * 1.17); };
let CLo = 0, CS = 0, CC = 1; // 注視點經度、緯度正弦與餘弦
const CIV = [[.9, 100], [1.8, 200], [3.5, 500], [99, 1000]]; const place = () => { if (dk === 'topo') { const c = CIV.find(q => V.d < q[0])[1]; if (U.civ.value !== c) { U.civ.value = c; const e = $('civ'); if (e) e.textContent = c + ' 公尺'; } } const bt = G.t > .05 ? '俯視' : '立體視角'; if ($('b3d').textContent !== bt) $('b3d').textContent = bt;
  U.gr.value = NM.grid ? V.d > 9 ? 30 : V.d > 5 ? 15 : V.d > 3 ? 10 : V.d > 1.4 ? 5 : 2 : 0; $('rose').setAttribute('transform', `rotate(${(V.a / RAD).toFixed(1)} 32 32)`);
  const m = V.m, near = .25 + .75 * V.d / 13; U.ex.value = +$('ex').value * Math.min(1, near + (V.e - near) * V.b); U.br.value = V.b; detail();
  const [lo, la] = toLL(V.x, V.z); CLo = lo * RAD; CS = Math.sin(la * RAD); CC = Math.cos(la * RAD); U.gm.value = m; U.cc.value.set(CLo, CS, CC); U.org.value.set(V.x, V.z);
  for (const c of caps) c.visible = m > .97; air.visible = m > .02; air.position.set(V.x, -RG, V.z); for (const f of frameParts) f.visible = m < .02; scene.background.copy(BG0).lerp(BG1, m);
  // 遠看時繞球心，近看時繞地面注視點
  const k = m * Math.min(1, Math.max(0, (V.d - 2.5) / 3.5)), ty = -RG * k, D = V.d + RG * k, st = Math.sin(V.t), ct = Math.cos(V.t), sa = Math.sin(V.a), ca = Math.cos(V.a);
  cam.position.set(V.x + D * st * sa, ty + D * ct, V.z + D * st * ca); cam.up.set(-sa * ct, st, -ca * ct); cam.lookAt(V.x, ty, V.z); cam.near = Math.max(.02, V.d * .02); cam.setViewOffset(vw, vh, (side - lft) / 2, (lowP - topP * m) / 2, vw, vh); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
const wrap = () => { if (G.m) { const s = V.x > WX / 2 ? -WX : V.x < -WX / 2 ? WX : 0; V.x += s; G.x += s; } };
const clamp = () => { G.d = Math.min(G.m ? 22 : 36, Math.max(.7, G.d)); G.t = Math.min(1.25, Math.max(0, G.t)); if (!G.m) G.x = Math.min(WX / 2, Math.max(-WX / 2, G.x)); G.z = Math.min(DZ / 2 * .999, Math.max(-DZ / 2 * .999, G.z)); };
const move = o => { Object.assign(G, o); if (G.m && 'x' in o) { while (G.x - V.x > WX / 2) G.x -= WX; while (V.x - G.x > WX / 2) G.x += WX; } clamp(); if (still) Object.assign(V, G); anim = true; dirty = true; };
// 面板位置：記錄離最近邊緣的距離，改變視窗大小或開啟資料面板時仍留在畫面內
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify(v)); } catch { return {}; } };
const POS = store('pos'), FS = Object.assign({m: 100, p: 100}, store('fs'));
const placeUI = () => { for (const id of ['top', 'ctl', 'pad', 'geo']) { const e = $(id), s = e.style, p = POS[id]; s.left = s.right = s.top = s.bottom = s.maxHeight = ''; if (id === 'top') e.classList.toggle('up', !!p?.b && vw > 760); if (!p || vw <= 760) continue;
  const W = vw - side, y = Math.max(0, Math.min(p.y, vh - (id === 'ctl' ? 150 : e.offsetHeight))); s.left = '0px'; s.right = 'auto'; const w = e.offsetWidth; s.left = Math.max(0, Math.min(p.r ? W - w - p.x : p.x, W - w)) + 'px'; s[p.b ? 'bottom' : 'top'] = y + 'px'; s[p.b ? 'top' : 'bottom'] = 'auto'; if (id === 'ctl') s.maxHeight = vh - y - 6 + 'px'; } };
const relay = () => { const h = atHome(); size(); if (h) { goHome(); lastS = snap(); } };
const putAt = (id, x, y) => { const e = $(id), w = e.offsetWidth, h = e.offsetHeight, W = vw - side; x = Math.max(0, Math.min(x, W - w)); y = Math.max(0, Math.min(y, vh - h)); const r = x + w / 2 > W / 2, b = y + h / 2 > vh / 2; POS[id] = {r, b, x: r ? W - w - x : x, y: b ? vh - h - y : y}; };
for (const g of [...document.querySelectorAll('.grip'), document.querySelector('.brand'), $('comp'), $('ll')]) { const id = g.dataset.p || 'top', e = $(id); let d = null; g.style.touchAction = 'none';
  g.onpointerdown = v => { delete g.dataset.mv; if (v.button || vw <= 760) return; const q = e.getBoundingClientRect(); d = {x: v.clientX - q.left, y: v.clientY - q.top, a: v.clientX, b: v.clientY, on: false}; g.setPointerCapture(v.pointerId); };
  g.onpointermove = v => { if (!d || !d.on && Math.hypot(v.clientX - d.a, v.clientY - d.b) < 4) return; d.on = true; g.dataset.mv = 1; putAt(id, v.clientX - d.x, v.clientY - d.y); placeUI(); };
  g.onpointerup = g.onpointercancel = () => { if (d?.on) { store('pos', POS); relay(); } d = null; };
  g.ondblclick = () => { delete POS[id]; store('pos', POS); relay(); };
  g.onkeydown = v => { const k = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[v.key]; if (!k) return; v.preventDefault(); v.stopPropagation(); const q = e.getBoundingClientRect(); putAt(id, q.left + k[0] * 20, q.top + k[1] * 20); store('pos', POS); relay(); }; }
// 字體大小：地圖文字與面板文字分開調整
for (const [id, k] of [['fm', 'm'], ['fp', 'p']]) { const e = $(id), set = () => { FS[k] = +e.value; $(id + 'v').value = FS[k] + '%'; if (k === 'p') document.documentElement.style.setProperty('--fs', FS.p / 100), document.body.classList.toggle('big', FS.p > 100); dirty = true; }; e.value = FS[k]; set(); e.oninput = () => { set(); store('fs', FS); if (k === 'p') relay(); }; e.ondblclick = () => { e.value = 100; e.oninput(); }; }
const size = () => { vw = gl.clientWidth || innerWidth; vh = gl.clientHeight || innerHeight; const open = !panel.hidden, wide = vw > 760; side = open && wide ? 420 : 0; lft = 0; document.body.classList.toggle('open', open); const low = open && !wide ? vh * .56 : 0;
  const r = Math.min(devicePixelRatio, 2); R.setPixelRatio(r); R.setSize(vw, vh, false); cam.aspect = vw / vh; lowP = low; placeUI(); const tr = $('top').getBoundingClientRect(); topP = wide && tr.top < 60 ? tr.bottom : 0; topL = tr.top < 60 ? tr.bottom : 0; document.documentElement.style.setProperty('--gt', (tr.top < 60 && (!wide || tr.right > vw - side - 130 * FS.p / 100) ? tr.bottom + 8 : 10) + 'px'); lab.width = vw * r; lab.height = vh * r; ctx.setTransform(r, 0, 0, r, 0, 0); dirty = true; };
addEventListener('resize', () => { const h = atHome(); size(); if (h) { goHome(); lastS = snap(); } });

// 點選：沿視線步進，與地形高度比較
const ray = new T.Raycaster(), hAt = (x, z) => { const u = x / WX + .5, v = z / DZ + .5; if (u < 0 || v < 0 || u > 1 || v > 1) return -9; const f = reg && patch.visible && x > reg.x + reg.w * .05 && x < reg.x + reg.w * .95 && z > reg.z + reg.w * .05 && z < reg.z + reg.w * .95, l = f ? rs(reg.L, x, z) : samp(LD, u, v) / 255; return (f ? huv(rs(reg.E, x, z), l) : samp(HU, u, v)) * U.ex.value + l * BASE + (idAt(u, v) === U.sel.value ? U.lift.value : 0); };
const unball = (x, y, z) => { const l = Math.hypot(x, y, z), e = x / l, u = y / l, n = -z / l, la = Math.asin(Math.min(1, Math.max(-1, n * CC + u * CS))) / RAD; let lo = (CLo + Math.atan2(e, u * CC - n * CS)) / RAD; lo = ((lo + 180) % 360 + 360) % 360 - 180; const [X, Z] = toXZ(lo, Math.min(83.95, Math.max(-79.95, la))); return {x: X, z: Z, ll: [lo, la], l}; };
const hitBall = (o, d) => { const x = o.x - V.x, y = o.y + RG, z = o.z - V.z, b = x * d.x + y * d.y + z * d.z, c = x * x + y * y + z * z, out = RG + .5 * U.ex.value + .2, q = b * b - c + out * out; if (q < 0) return null;
  const at = t => { const p = unball(x + d.x * t, y + d.y * t, z + d.z * t); p.in = p.l <= RG + hAt(p.x, p.z); return p; }; const t0 = Math.max(0, -b - Math.sqrt(q)), t1 = -b; let a = t0; if (t1 <= t0) return null;
  for (let i = 1; i <= 300; i++) { const t = t0 + (t1 - t0) * i / 300; if (at(t).in) { let lo = a, hi = t; for (let k = 0; k < 11; k++) { const m = (lo + hi) / 2; at(m).in ? hi = m : lo = m; } return at(hi); } a = t; } return null; };
const hit = (mx, my) => { ray.setFromCamera(new T.Vector2(mx / vw * 2 - 1, 1 - my / vh * 2), cam); const o = ray.ray.origin, d = ray.ray.direction; if (V.m > .5) return hitBall(o, d); if (d.y > -.001) return null;
  const top = .5 * U.ex.value + .2, t0 = Math.max(0, (top - o.y) / d.y), t1 = (-.25 - o.y) / d.y, N = 400; let a = t0;
  for (let i = 1; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; if (o.y + d.y * t <= hAt(o.x + d.x * t, o.z + d.z * t)) { let lo = a, hi = t; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; o.y + d.y * m <= hAt(o.x + d.x * m, o.z + d.z * m) ? hi = m : lo = m; } return {x: o.x + d.x * hi, z: o.z + d.z * hi}; } a = t; } return null; };
const ground = (mx, my) => { ray.setFromCamera(new T.Vector2(mx / vw * 2 - 1, 1 - my / vh * 2), cam); const o = ray.ray.origin, d = ray.ray.direction; const t = -o.y / Math.min(d.y, -.05); return [o.x + d.x * t, o.z + d.z * t]; };
const idHit = h => { const a = idAt(h.x / WX + .5, h.z / DZ + .5); if (V.d > 3.6) return a; const b = idVec(h.x, h.z); return b || (a && area[a] < 90 ? a : 0); };

// 海域
const SEAS = [['南海',114,13,10],['東海',125,29,5],['黃海',123,36,4],['日本海',135,40,6],['鄂霍次克海',150,54,8],['白令海',-178,58,10],['菲律賓海',133,18,11],['珊瑚海',155,-17,9],['塔斯曼海',160,-37,9],['阿拉斯加灣',-146,56,8],['孟加拉灣',88,14,8],['阿拉伯海',64,15,10],['紅海',38,20,6],['波斯灣',51,27,4],['地中海',18,35,9],['地中海',30,34,5],['地中海',4,39,5],['黑海',34,43,5],['裏海',51,41,5],['波羅的海',19,58,5],['北海',3,56,4],['挪威海',2,67,6],['巴倫支海',38,74,9],['喀拉海',72,75,8],['加勒比海',-75,15,8],['墨西哥灣',-90,25,7],['哈德遜灣',-85,59,7],['拉布拉多海',-53,58,6],['巴芬灣',-67,73,6],['爪哇海',111,-5,4],['班達海',127,-6,4],['西里伯斯海',122,3,3.5],['蘇祿海',120,8.5,3],['泰國灣',101.5,10,3],['安達曼海',96,10,4],['臺灣海峽',119.3,24.5,1.6],['莫三比克海峽',41,-18,5],['大澳洲灣',130,-34,6],['比斯開灣',-5,45.5,3.5],['幾內亞灣',2,2,6],['威德爾海',-45,-72,10],['羅斯海',-175,-75,8],['東西伯利亞海',163,73,8],['波弗特海',-140,73,7],['格陵蘭海',-6,76,6],['德瑞克海峽',-65,-59,5]];
const ang = (a, b, c, d) => { const r = Math.PI / 180; return Math.acos(Math.min(1, Math.max(-1, Math.sin(b * r) * Math.sin(d * r) + Math.cos(b * r) * Math.cos(d * r) * Math.cos((a - c) * r)))) / r; };
const seaOf = (lo, la) => { let b = null, m = 1; for (const s of SEAS) { const q = ang(lo, la, s[1], s[2]) / s[3]; if (q < m) { m = q; b = s[0]; } } return b; };
const ATL = new Set(['地中海', '黑海', '裏海', '波羅的海', '北海', '加勒比海', '墨西哥灣', '哈德遜灣', '拉布拉多海', '巴芬灣', '比斯開灣', '幾內亞灣']), IND = new Set(['安達曼海', '孟加拉灣', '阿拉伯海', '紅海', '波斯灣', '莫三比克海峽', '大澳洲灣']), PAC = new Set(['泰國灣', '爪哇海', '墨西哥外海', '南海', '班達海', '塔斯曼海']), ARC = new Set(['挪威海', '巴倫支海', '喀拉海', '東西伯利亞海', '波弗特海', '格陵蘭海']);
const oceanOf = (lo, la, s) => { if (la < -60) return '南冰洋'; if (ATL.has(s)) return '大西洋'; if (IND.has(s)) return '印度洋'; if (PAC.has(s)) return '太平洋'; if (ARC.has(s) || la > 66.5) return '北冰洋';
  if (lo > 20 && lo < (la < -10 ? 147 : la < 0 ? 105 : 99) && la < 31) return '印度洋'; 
  const west = la > 18 ? -100 : la > 9 ? -84 + (18 - la) * -1.5 : la > 8 ? -80 : -68; return lo > west && lo < 60 ? '大西洋' : '太平洋'; };
const CITY = window.CITIES, km = (a, b, c) => ang(a, b, c[1], c[2]) * 111.2;
const spotOf = (lo, la, h, land) => { let b = null, m = 1e9; for (const c of CITY) { const q = km(lo, la, c); if (q < m) { m = q; b = c; } }
  return {pos: `${Math.abs(la).toFixed(1)}°${la < 0 ? 'S' : 'N'} ${Math.abs(lo).toFixed(1)}°${lo < 0 ? 'W' : 'E'}`, h, land, city: b, km: m, den: land && la > -60 ? denOf(lo, la) : null}; };
const denOf = (lo, la) => (p => ({pop: denAt(...p, 'pop'), crop: denAt(...p, 'crop'), urb: denAt(...p, 'urb'), rain: denAt(...p, 'rain'), tree: denAt(...p, 'tree'), tmp: denAt(...p, 'tmp'), kop: denAt(...p, 'kop'), gdp: denAt(...p, 'gdp'), gpc: denAt(...p, 'gpc'), light: denAt(...p, 'light'), snow: denAt(...p, 'snow'), soil: denAt(...p, 'soil')}))(toXZ(lo, la));
let pin = null, liftGoal = 0, riv = 0;
// 河流：以格子索引找最近的線段
const RC = .15, RGD = new Map(), rivers = () => { for (const v of RIVV) if (v.a) for (const o of [0, WX]) for (let i = 0; i < v.p.length - 2; i += 2) { const x = v.p[i] + o; if (x > WX / 2 + .2 || x < -WX / 2 - .2) continue; const n = Math.max(1, Math.ceil(Math.hypot(v.p[i + 2] - v.p[i], v.p[i + 3] - v.p[i + 1]) / RC)); for (let t = 0; t < n; t++) { const k = Math.floor((x + (v.p[i + 2] - v.p[i]) * t / n) / RC) * 1000 + Math.floor((v.p[i + 1] + (v.p[i + 3] - v.p[i + 1]) * t / n) / RC); let a = RGD.get(k); if (!a) RGD.set(k, a = []); a.push(v, i, o); } } };
const ppw = () => vh / (2 * V.d * Math.tan(19 * RAD));
const riverAt = (x, z) => { const tol = Math.min(RC, 8 / ppw()), m = rmax(); let b = 0, bd = tol; const X = Math.floor(x / RC), Z = Math.floor(z / RC); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const a = RGD.get((X + i) * 1000 + Z + j); if (a) for (let k = 0; k < a.length; k += 3) { const v = a[k]; if (v.k > m) continue; const p = v.p, n = a[k + 1], ax = p[n] + a[k + 2], az = p[n + 1], dx = p[n + 2] - p[n], dz = p[n + 3] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; b = v.a; } } } return b; };
const PKS = window.PEAK.map(p => ({n: p[0], en: p[1], h: p[4], p: toXZ(p[2], p[3]), k: 4})), peakAt = (x, z) => { let b = null, m = 12 / ppw(); for (const p of PKS) { if (!peakOn(p)) continue; const d = Math.hypot(p.p[0] - x, p.p[1] - z); if (d < m) { m = d; b = p; } } return b; };
const peakOn = p => NM.mt && V.d < (p.h > 6900 || p.h > 5800 && p.p[0] > 3 ? 6 : p.h > 4000 ? 4.4 : 3) || V.b > .5;
const select = (id, p, noPan) => { const pk = id && peakAt(p.x, p.z); if (pk) p = {x: pk.p[0], z: pk.p[1]}; const mn = mpk; mpk = null; if (mn && id) p = {x: mn.p[0], z: mn.p[1]}; $('hint').classList.add('off'); const u = p.x / WX + .5, v = p.z / DZ + .5, [lo, la] = p.ll || toLL(p.x, p.z), h = reg && patch.visible && p.x > reg.x && p.x < reg.x + reg.w && p.z > reg.z && p.z < reg.z + reg.w ? rs(reg.E, p.x, p.z) : samp(EL, u, v); pin = p; riv = riverAt(p.x, p.z);
  if (id) { if (U.sel.value !== id) U.lift.value = 0; U.sel.value = id; liftGoal = 1; const sp = spotOf(lo, la, h, true); if (riv) { const q = VC.riv[riv - 1]; sp.riv = [q[0], q[1], BYID[id].riv.find(r => r[0] === q[0])?.[1], q[3].map(i => BYID[i].zh)]; } const m = peakAt(p.x, p.z); if (m) sp.peak = m; if (mn) sp.mine = [mn.n, MG[mn.c][0], mn.g]; showCountry(BYID[id], sp);
    if (sp.den) { const [X, Z] = toXZ(lo, la), s = spotTile(Math.min(DW - 1, Math.max(0, (X / WX + .5) * DW | 0)), Math.min(DH - 1, Math.max(0, (Z / DZ + .5) * DH | 0))); if (!s.d) s.w.then(() => { if (pin !== p || panel.hidden) return; sp.den = denOf(lo, la); panel.querySelector('.spot').outerHTML = spotHTML(sp); }); } }
  else { U.sel.value = -1; liftGoal = 0; U.lift.value = 0; const s = seaOf(lo, la); showOcean(oceanOf(lo, la, s), s, spotOf(lo, la, Math.min(h, 0), false)); }
  size(); if (!noPan && G.m) { place(); const q = proj(p.x, p.z), low = vw > 760 ? vh : vh * .44; if (q && (q[0] > vw - side - 60 || q[1] > low - 40)) move({x: p.x, z: p.z}); } else if (!noPan) { place(); const q = proj(p.x, p.z), low = vw > 760 ? vh : vh * .44, tx = Math.min(q[0], vw - side - 90), ty = Math.min(q[1], low - 60); if (tx !== q[0] || ty !== q[1]) { const a = ground(...q), b = ground(tx, ty); move({x: V.x + a[0] - b[0], z: V.z + a[1] - b[1]}); } } };
window.closePanel = () => { panel.hidden = true; U.sel.value = -1; U.lift.value = liftGoal = 0; pin = null; riv = 0; size(); };
const fly = (id, at) => { const c = BYID[id], [x, z] = toXZ(...(at || [c.lx, c.ly])); let d = at ? 2 : Math.min(15, Math.max(1.6, Math.sqrt(area[id] / (IW * IH)) * 48)); let p = {x, z}; if (idHit(p) !== id) { let m = 1e9; const cx = (x / WX + .5) * IW, cy = (z / DZ + .5) * IH; for (let j = 0, k = 0; j < IH; j++) for (let i = 0; i < IW; i++, k++) if (ID[k] === id) { const q = (i - cx) ** 2 + (j - cy) ** 2; if (q < m) { m = q; p = {x: ((i + .5) / IW - .5) * WX, z: ((j + .5) / IH - .5) * DZ}; } } } select(id, p, true); move({x, z, d, t: G.m ? Math.min(.6, G.t) : Math.max(.5, G.t), b: 0}); };

// 操作
// 量測：沿地球曲面（大圓）計算
const RE = 6371.0088; let mz = '', mp = [], mc = null;
const v3 = ([lo, la]) => { const a = lo * RAD, b = la * RAD; return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const gc = (a, b) => { const p = v3(a), q = v3(b); return Math.atan2(Math.hypot(...crs(p, q)), dot(p, q)); }, pathKm = (p, shut) => { let s = 0; for (let i = 1; i < p.length; i++) s += gc(p[i - 1], p[i]); if (shut && p.length > 2) s += gc(p.at(-1), p[0]); return s * RE; };
const areaKm = p => { const v = p.map(v3), a = v[0]; let s = 0; for (let i = 1; i < v.length - 1; i++) { const b = v[i], c = v[i + 1]; s += 2 * Math.atan2(dot(a, crs(b, c)), 1 + dot(a, b) + dot(b, c) + dot(c, a)); } s = Math.abs(s); return Math.min(s, 4 * Math.PI - s) * RE * RE; };
const fkm = v => (v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString()) + ' 公里', fkm2 = v => v < 1e4 ? Math.round(v).toLocaleString() + ' km²' : v < 1e8 ? (v / 1e4).toLocaleString('zh-TW', {maximumFractionDigits: v < 1e6 ? 2 : 1}) + ' 萬 km²' : (v / 1e8).toFixed(2) + ' 億 km²';
const mshow = () => { $('mbox').hidden = !mz; document.body.classList.toggle('mz', !!mz); for (const b of document.querySelectorAll('#mz button')) b.setAttribute('aria-pressed', b.dataset.z === mz); if (!mz) return; const n = mp.length; let t;
  if (mz === 'len') t = n < 2 ? (n ? '再點下一個點' : '在地圖上點起點') : `總距離<b>${fkm(pathKm(mp))}</b>${n > 2 ? `最後一段 ${fkm(gc(mp[n - 2], mp[n - 1]) * RE)}・共 ${n - 1} 段` : '兩點間最短的地表距離'}`;
  else if (n < 3) t = n ? `已點 ${n} 點，圍成區域至少要 3 點` : '在地圖上依序點出邊界'; else { const a = areaKm(mp), w = a / 36197; t = `面積<b>${fkm2(a)}</b>周長 ${fkm(pathKm(mp, true))}${w > .05 ? `・約 ${w < 10 ? w.toFixed(1) : Math.round(w).toLocaleString()} 個臺灣` : ''}`; }
  $('mres').innerHTML = t; dirty = true; };
const setMz = k => { mz = mz === k ? '' : k; mc = null; if (!mz) mp = []; else if (!panel.hidden) closePanel(); mshow(); dirty = true; };
for (const b of document.querySelectorAll('#mz button')) b.onclick = () => setMz(b.dataset.z);
$('mbox').onclick = e => { const a = e.target.dataset?.a; if (a === 'undo') mp.pop(); else if (a === 'clear') mp = []; else if (a === 'end') return setMz(mz); else return; mshow(); };
const mdraw = () => { const live = mc && !P.size ? [...mp, mc] : mp; if (!live.length) return; const seg = (a, b) => { const p = v3(a), q = v3(b), g = gc(a, b), n = Math.max(1, Math.ceil(g / RAD / (V.d < 3 ? .25 : 1))), o = []; for (let i = 0; i <= n; i++) { const t = i / n, s = Math.sin(g) || 1, u = g < 1e-7 ? 1 - t : Math.sin((1 - t) * g) / s, w = g < 1e-7 ? t : Math.sin(t * g) / s, x = p[0] * u + q[0] * w, y = p[1] * u + q[1] * w, z = p[2] * u + q[2] * w; o.push([Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD]); } return o; };
  const shut = mz === 'area' && live.length > 2, E = []; for (let i = 1; i < live.length; i++) E.push(seg(live[i - 1], live[i])); if (shut) E.push(seg(live.at(-1), live[0]));
  const xz = l => toXZ(l[0], Math.min(83.9, Math.max(-79.9, l[1]))), at = (l, h) => proj(...xz(l), h), S = E.map(e => { let x = null; const H = e.map(l => hAt(...xz(l))); for (let t = 0; t < 40; t++) for (let i = 1, a = H[0]; i < H.length - 1; i++) { const b = H[i]; H[i] = (a + 2 * b + H[i + 1]) / 4; a = b; } return e.map((l, i) => { const X = toXZ(...l)[0], p = at(l, H[i]), cut = V.m < .5 && x !== null && Math.abs(X - x) > WX / 2; x = X; return {p, cut}; }); });
  if (shut && S.every(e => e.every(q => q.p && !q.cut))) { ctx.beginPath(); S.flat().forEach((q, i) => i ? ctx.lineTo(...q.p) : ctx.moveTo(...q.p)); ctx.closePath(); ctx.fillStyle = '#ffd34d59'; ctx.fill(); }
  for (const [w, c] of [[6, '#191919'], [3, '#ffd34d']]) { ctx.beginPath(); for (const e of S) { let on = false; for (const q of e) { if (!q.p) { on = false; continue; } on && !q.cut ? ctx.lineTo(...q.p) : ctx.moveTo(...q.p); on = true; } } ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
  for (const l of mp) { const p = at(l); if (!p) continue; ctx.beginPath(); ctx.arc(...p, 5.5, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#191919'; ctx.stroke(); }
  ctx.font = `700 ${.13 * FS.m}px ${FF}`; for (const [i, e] of E.entries()) { if (shut && live !== mp && i === E.length - 1) continue; const p = at(e[e.length >> 1]), t = fkm(gc(e[0], e.at(-1)) * RE); const s0 = at(e[0]), s1 = at(e.at(-1)); if (!p || s0 && s1 && Math.hypot(s0[0] - s1[0], s0[1] - s1[1]) < 90) continue; ctx.lineWidth = 4; ctx.strokeStyle = '#ffffffee'; ctx.strokeText(t, p[0], p[1] - 13); ctx.fillStyle = '#191919'; ctx.fillText(t, p[0], p[1] - 13); } };
let dragRot = true; // 平面地圖：左鍵按住拖曳＝旋轉傾斜，右鍵＝移動（可用按鈕對調）；地球儀：左鍵轉動地球
const tips = () => G.m ? '點任一地方看資料・按住左鍵轉動地球・右鍵調整傾斜・滾輪縮放' : `點任一地方看資料・按住左鍵${dragRot ? '旋轉視角・按住右鍵移動' : '移動地圖・按住右鍵旋轉'}・滾輪縮放`;
for (const b of document.querySelectorAll('#dragm button')) b.onclick = () => { dragRot = b.dataset.m === 'rot'; for (const o of document.querySelectorAll('#dragm button')) o.setAttribute('aria-pressed', o === b); say(tips(), 6000); };
let mpk = null; const P = new Map(); let down = null, pinch = null, moved = false, hp = null;
gl.addEventListener('contextmenu', e => e.preventDefault());
gl.addEventListener('pointerdown', e => { gl.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); moved = P.size > 1; down = {x: e.clientX, y: e.clientY, g: ground(e.clientX, e.clientY), rot: (e.button > 0 || e.ctrlKey || e.shiftKey) !== (!G.m && dragRot && e.pointerType !== 'touch')}; pinch = null; $('tip').hidden = true; Object.assign(G, V); });
gl.addEventListener('pointermove', e => { if (!P.has(e.pointerId)) { hp = [e.clientX, e.clientY]; dirty = true; return; }
  const o = P.get(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]);
  if (P.size === 2) { const [a, b] = [...P.values()], q = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), r: Math.atan2(b[1] - a[1], b[0] - a[0]), y: (a[1] + b[1]) / 2}; if (pinch) { G.d *= pinch.d / q.d; let r = q.r - pinch.r; if (r > 3) r -= 6.283; if (r < -3) r += 6.283; G.a += r; G.t -= (q.y - pinch.y) * .005; clamp(); Object.assign(V, G); dirty = true; } pinch = q; return; }
  if (!moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) return; moved = true; gl.classList.add('drag');
  if (down.rot) { G.a -= (e.clientX - o[0]) * .006; G.t -= (e.clientY - o[1]) * .005; } else if (G.m) { const k = 2 * V.d * Math.tan(19 * RAD) / vh, dx = (e.clientX - o[0]) * k, dy = (e.clientY - o[1]) * k, c = Math.cos(V.a), n = Math.sin(V.a), la = Math.acos(CC); G.x -= (dx * c + dy * n) / Math.max(.25, CC); G.z -= (dy * c - dx * n) / Math.cos(.8 * la); } else { const g = ground(e.clientX, e.clientY); G.x += down.g[0] - g[0]; G.z += down.g[1] - g[1]; }
  clamp(); Object.assign(V, G); wrap(); place(); dirty = true; });
const up = e => { if (!P.delete(e.pointerId)) return; gl.classList.remove('drag'); pinch = null; if (P.size) { const q = [...P.values()][0]; down = {x: q[0], y: q[1], g: ground(...q), rot: false}; return; }
  if (!moved && e.type === 'pointerup') { const h = hit(e.clientX, e.clientY); mpk = mineAt(e.clientX, e.clientY); if (h && mz) { if (mp.length < 200) mp.push(h.ll || toLL(h.x, h.z)); mshow(); } else if (h) select(idHit(h), h); } };
gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up);
gl.addEventListener('pointerleave', () => { hp = null; dirty = true; });
gl.addEventListener('wheel', e => { e.preventDefault(); const k = Math.exp(Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * .0022), h = G.m ? hit(e.clientX, e.clientY) || G : 0, [x, z] = h ? [h === G ? G.x : h.x + Math.round((G.x - h.x) / WX) * WX, h.z] : ground(e.clientX, e.clientY), d = Math.min(G.m ? 22 : 36, Math.max(.7, G.d * k)), s = 1 - d / G.d; move({d, x: G.x + (x - G.x) * s, z: G.z + (z - G.z) * s}); }, {passive: false});
addEventListener('keydown', e => { if (e.target.closest('input,select,button')) return; const s = G.d * .08, m = {ArrowLeft: {x: G.x - s}, ArrowRight: {x: G.x + s}, ArrowUp: {z: G.z - s}, ArrowDown: {z: G.z + s}, '+': {d: G.d * .8}, '=': {d: G.d * .8}, '-': {d: G.d * 1.25}}[e.key]; if (m) { e.preventDefault(); move(m); } if (e.key === 'Escape') { if (mz) setMz(mz); else if (!panel.hidden) closePanel(); } });
const homeT = () => wideV() ? .32 : .5, atHome = () => !G.a && !G.b && Math.abs(G.d - homeD()) < .05, goHome = () => { ring = null; if (G.m) { const [x, z] = toXZ(121, 23.7); move({x, z, d: homeD(), t: 0, a: 0, b: 0}); } else { const t = 0, d = homeD(t); move({x: 0, z: homeZ(d, t), d, t, a: 0, b: 0}); } $('peak').value = ''; };
// 平面／地球儀
const mode = m => { if (G.m === m) return; const far = V.d > (m ? 9 : 6); $('mFlat').setAttribute('aria-pressed', !m); $('mBall').setAttribute('aria-pressed', !!m); G.m = m; $('dragm').hidden = !!m; say(tips(), 8000); if (far) goHome(); else move({}); };
$('mFlat').onclick = () => mode(0); $('mBall').onclick = () => mode(1);
// 山景：[名稱, 經度, 緯度, 距離, 傾角, 方位, 說明]
const PEAKS = [['喜馬拉雅山脈', 85.5, 27.6, 1.7, 1.12, 0, '由印度往北看・最高峰聖母峰 8,849 公尺'], ['安地斯山脈', -70.5, -31.5, 1.9, 1.1, -1.35, '由太平洋往東看・最高峰阿空加瓜山 6,961 公尺'], ['阿爾卑斯山脈', 9.8, 45.8, 1.0, 1.05, 0, '由地中海往北看・最高峰白朗峰 4,806 公尺', .26], ['洛磯山脈', -106.5, 39.5, 1.7, 1.08, 1.2, '由大平原往西看・最高峰艾伯特峰 4,401 公尺'], ['阿拉斯加山脈', -150.5, 62.3, 1.3, 1.08, 0, '由海岸往北看・最高峰德納利山 6,190 公尺'], ['高加索山脈', 43.5, 42.6, 1.0, 1.08, 3.14, '由北往南看・最高峰厄爾布魯士山 5,642 公尺', .28], ['東非高地', 37, -2.5, 1.5, 1.08, .6, '由東南往西北看・最高峰吉力馬札羅山 5,895 公尺'], ['臺灣中央山脈', 121.0, 23.7, .7, .98, 1.1, '由太平洋往西看・最高峰玉山 3,952 公尺', .15], ['紐西蘭南阿爾卑斯', 170.3, -43.6, .95, 1.05, -.9, '由西南往東北看・最高峰庫克山 3,724 公尺', .22]];
$('peak').innerHTML = '<option value="">山景視角…</option>' + PEAKS.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('');
let hintT = 0; const say = (t, ms) => { const h = $('hint'); h.textContent = t; h.classList.remove('off'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.add('off'), ms); };
$('peak').onchange = e => { const p = PEAKS[e.target.value]; if (!p) return; if (!panel.hidden) closePanel(); const [x, z] = toXZ(p[1], p[2]); move({x, z, d: p[3], t: p[4], a: p[5], b: 1, e: p[7] || .36}); say(`${p[0]}：${p[6]}`, 9000); };
// 旋轉／傾斜／縮放按鈕：按住連續動作，鍵盤按一下動一格
let hold = null; const ACT = {l: ['a', 1.1], r: ['a', -1.1], lo: ['t', .7], hi: ['t', -.7], in: ['d', -1], out: ['d', 1]};
const act = (k, dt) => { const [p, v] = ACT[k]; if (p === 'd') G.d *= Math.exp(v * dt * 1.3); else G[p] += v * dt; clamp(); anim = true; dirty = true; };
for (const b of document.querySelectorAll('#pad button[data-k]')) { b.onpointerdown = e => { b.setPointerCapture(e.pointerId); hold = b.dataset.k; act(hold, .12); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => hold = null; b.onclick = e => { if (!e.detail) act(b.dataset.k, .25); }; b.oncontextmenu = e => e.preventDefault(); }
$('comp').onclick = () => { if ($('comp').dataset.mv) return; G.a = Math.atan2(Math.sin(G.a), Math.cos(G.a)); V.a = Math.atan2(Math.sin(V.a), Math.cos(V.a)); move({a: 0}); }; $('home').onclick = $('def').onclick = goHome; $('b3d').onclick = () => { const f = G.t > .05; if (!G.m && atHome()) { const t = f ? 0 : homeT(), d = homeD(t); return move({t, d, x: 0, z: homeZ(d, t)}); } move({t: f ? 0 : .85, a: f ? 0 : G.a}); };
const ex = $('ex'), exf = () => { $('exv').value = (+ex.value).toFixed(1) + '×'; dirty = true; }; ex.oninput = exf; exf();

// 主題著色
const RAMP = ['#fff0dc', '#fdd3a6', '#fbb072', '#f2873f', '#d95f1a', '#a9430c', '#6e2705'], th = $('theme'); let key = '';
th.innerHTML = THEMES.map(t => `<option value="${t[0]}">${t[1]}</option>`).join('');
let dk = '', ring = null, mk = -1; const refit = f => { const h = atHome(); f(); size(); if (h && G.m) move({d: homeD()}); };
$('fold').onclick = () => { const m = $('ctl').classList.toggle('min'); $('fold').textContent = m ? '展開' : '收合'; $('fold').setAttribute('aria-expanded', !m); };
let want = ''; const setDen = k => { const f = lfile(k); want = ''; if (k && dk !== k && f && !LY[f]?.t) { // 圖層尚未下載：先取消目前圖層，載完再顯示
  if (dk) paintDen(dk); if (key) { th.value = ''; th.onchange(); } want = k; $('den').value = k; $('legend').innerHTML = '<p class="note msg">正在載入圖層…</p>';
  layer(f).then(() => { if (want === k) setDen(k); }, () => { if (want === k) { want = ''; $('den').value = ''; $('legend').innerHTML = '<p class="note msg">圖層載入失敗，請檢查網路後再選一次。</p>'; } }); return; } if (!k && !dk) { $('legend').innerHTML = ''; return; } paintDen(k); };
const paintDen = k => refit(() => { dk = dk === k ? '' : k; ring = null; $('den').value = dk; if (dk && key) { th.value = ''; key = ''; U.th.value = 0; } U.don.value = dk ? 1 : 0; U.map.value = map; U.sat.value = U.nite.value = 0; dirty = true; const L = $('legend'); if (!dk) { L.innerHTML = ''; return; }
  U.low.value = hex(DEN[dk].lowc || '#e6e6e0'); U.nite.value = +!!DEN[dk].night; U.lnk.value = DEN[dk].ln ?? 1; mk = -1; if (dk === 'topo') topTop();
  if (dk === 'sat') { U.don.value = 0; if (satb) { U.map.value = satb; U.sat.value = 1; } else sload('base'); L.innerHTML = '<p class="note">NASA 藍色彈珠（Blue Marble）衛星影像，2004 年 8 月無雲合成，不是即時畫面。放大會載入更細的影像，每點約 1.2 公里。</p>'; return; }
  U.cls.value = +(dk === 'kop' || dk === 'soil'); U.civ.value = 0; U.dsz.value.set(dk === 'topo' ? HW : DW, dk === 'topo' ? HH : DH); U.kh.value = 0; const cg = {kop: ['氣候分區（柯本分類），依 1991–2020 年月均溫與降雨算出。百分比為占陸地面積（不含南極洲）。', KG, g => g[3] + '%'], soil: ['各地最主要的土壤（FAO 世界土壤圖，1:500 萬）。百分比為占陸地面積（不含南極洲）。', SG, g => g[2] + '%'], mine: [`${MINE.length.toLocaleString()} 座有公開資料的礦場，依主要礦種上色。指到圓點看名稱。`, MG, (g, i) => MINE.filter(m => m.c === i).length]}[dk];
  if (cg) { if (dk !== 'mine') { U.ct.value = dk === 'soil' ? soilt() : kopt(); U.pal.value = pals(cg[1]); } L.innerHTML = `<p class="note">${cg[0]}點選可單獨顯示。</p><ol class="cl">${cg[1].map((g, i) => `<li><button type="button" data-i="${i + 1}" aria-pressed="false"><i style="background:${g[1]}${dk === 'mine' ? ';border-radius:50%' : ''}"></i><span>${g[0]}</span><b>${cg[2](g, i)}</b></button></li>`).join('')}</ol>`;
    L.querySelector('ol').onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i, on = dk === 'mine' ? mk === i - 1 : U.kh.value === i; if (dk === 'mine') mk = on ? -1 : i - 1; else U.kh.value = on ? 0 : i; for (const q of L.querySelectorAll('button')) q.setAttribute('aria-pressed', !on && q === b); dirty = true; }; if (dk !== 'mine') return; }
  const D = DEN[dk], S = D.u === '%' ? '%' : dk === 'tmp' ? '°' : ''; U.den.value = dk === 'topo' ? topt() : LY[lfile(dk)]?.t || noT; U.dch.value.set(+(D.ch === 0), +(D.ch === 1), +(D.ch === 2)); D.lv.forEach((v, i) => { U.dlv.value[i] = D.enc(v); const h = parseInt(D.col[i].slice(1), 16); U.dco.value[i].set((h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255); });
  if (cg) return; L.innerHTML = `<div class="steps">${D.col.map((c, i) => `<i style="background:${c}" title="${D.lv[i].toLocaleString()} ${D.u}以上"></i>`).join('')}</div><div class="cuts">${(D.cut || D.lv.map(v => v + S)).map(v => `<span>${v}</span>`).join('')}</div><p class="note">${D.note}${D.low || `灰色為低於 ${D.lv[0]}${S}。`}</p><ol title="${D.ttl || `以半徑 ${D.top[0].km || D.km} 公里的圓比較`}">${D.top.map((t, i) => `<li><button type="button" data-i="${i}"><span>${i + 1}</span><span>${t[0]}</span></button></li>`).join('')}</ol>`;
  L.querySelector('ol').onclick = e => { const b = e.target.closest('button'); if (!b) return; const t = D.top[b.dataset.i], [x, z] = toXZ(t[1], t[2]); if (!panel.hidden) closePanel(); const km = t.km || D.km; ring = [t[1], t[2], km]; move({x, z, d: D.km > 200 ? 2.6 : 1.5, t: Math.min(.45, G.t), a: 0, b: 0}); $('peak').value = ''; say(D.own ? `${t[0]}：${D.n} ${denAt(x, z, dk)}` : `${t[0]}：半徑 ${km} 公里內${D.what(t[3])}`, 9000); }; });
$('den').onchange = e => setDen(e.target.value || dk);
th.onchange = () => refit(() => { if (want) { want = ''; $('den').value = ''; } if (dk) { const q = th.value; setDen(dk); th.value = q; } key = th.value; const L = $('legend'); U.th.value = key ? 1 : 0; dirty = true; if (!key) { L.innerHTML = ''; return; }
  const v = C.map(c => [c, VAL(c, key)]).filter(x => x[1] != null && x[0].a3 !== 'ATA').sort((a, b) => a[1] - b[1]), cut = RAMP.map((_, i) => v[Math.floor(i * v.length / 7)][1]);
  lutD.fill(0); for (const c of C) lutD.set([205, 205, 205, 255], c.id * 4); for (const [c, x] of v) { let k = 0; while (k < 6 && x >= cut[k + 1]) k++; const h = parseInt(RAMP[k].slice(1), 16); lutD.set([h >> 16, h >> 8 & 255, h & 255, 255], c.id * 4); } lut.needsUpdate = true;
  L.innerHTML = `<div class="steps">${RAMP.map((c, i) => `<i style="background:${c}" title="${fmt(key, cut[i])} 起"></i>`).join('')}</div><div class="ends"><span>${fmt(key, v[0][1])}</span><span>${fmt(key, v.at(-1)[1])}</span></div><div class="ends"><span>每色約 ${Math.round(v.length / 7)} 國，灰色為無資料</span></div><ol>${v.reverse().map((x, i) => `<li><button type="button" data-id="${x[0].id}"><span>${i + 1}</span><span>${x[0].zh}</span><span>${fmt(key, x[1])}</span></button></li>`).join('')}</ol>`;
  L.querySelector('ol').onclick = e => { const b = e.target.closest('button'); if (b) fly(+b.dataset.id); }; });

// 搜尋
const q = $('q'), hits = $('hits'); let cur = 0;
const go = b => { if (!b) return; hits.hidden = true; q.value = ''; q.blur(); b.dataset.c ? (c => fly(c[5], [c[1], c[2]]))(CITY[b.dataset.c]) : fly(+b.dataset.id); };
q.oninput = () => { const s = q.value.trim().toLowerCase().replace(/台/g, '臺'); cur = 0; if (!s) { hits.hidden = true; return; }
  const a = C.filter(c => c.zh.includes(s) || c.en.toLowerCase().includes(s)).sort((a, b) => a.zh.indexOf(s) - b.zh.indexOf(s)).slice(0, 7).map(c => `<button type="button" data-id="${c.id}">${c.zh}<small>${c.en}</small></button>`), b = CITY.map((c, i) => [c, i]).filter(x => x[0][5] && x[0][0].includes(s)).sort((a, b) => b[0][3] - a[0][3]).slice(0, 5).map(x => `<button type="button" data-c="${x[1]}">${x[0][0]}<small>${BYID[x[0][5]].zh}的城市</small></button>`);
  const l = [...a, ...b]; hits.innerHTML = l.length ? l.map(x => `<li>${x}</li>`).join('') : '<li class="none" style="padding:8px 10px">找不到，請換個名稱試試</li>'; hits.querySelector('button')?.classList.add('on'); hits.hidden = false; };
q.onkeydown = e => { const b = [...hits.querySelectorAll('button')]; if (e.key === 'Enter') go(b[cur]); else if (e.key === 'Escape') { hits.hidden = true; q.blur(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!b.length) return; b[cur]?.classList.remove('on'); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length; b[cur].classList.add('on'); b[cur].scrollIntoView({block: 'nearest'}); } };
hits.onclick = e => go(e.target.closest('button')); document.addEventListener('pointerdown', e => { if (!e.target.closest('.search')) hits.hidden = true; });

// 標籤
const O = [['太平洋', -150, 5], ['太平洋', 170, 32], ['大西洋', -40, 25], ['大西洋', -12, -25], ['印度洋', 78, -22], ['南冰洋', 100, -61.5], ['北冰洋', -170, 78]].map(o => ({n: o[0], p: toXZ(o[1], o[2]), k: 0}));
const SL = SEAS.filter((s, i) => SEAS.findIndex(t => t[0] === s[0]) === i).map(s => ({n: s[0], p: toXZ(s[1], s[2]), k: 1}));
const CL = C.map(c => ({n: c.zh, p: toXZ(c.lx, c.ly), k: 2, id: c.id, s: Math.sqrt(area[c.id])})).sort((a, b) => b.s - a.s);
const TL = CITY.filter(c => c[5] && c[2] > -79.9).map(c => ({n: c[0], p: toXZ(c[1], c[2]), k: 3, cap: c[4], r: c[6], pop: c[3]})).sort((a, b) => b.cap - a.cap || a.r - b.r || b.pop - a.pop);
let RL = []; const rivNames = () => { RL = VC.riv.map((q, i) => ({n: q[0], s: q[2], a: i + 1, pt: []})); for (const v of RIVV) if (v.a) { const p = v.p, L = RL[v.a - 1]; let d = .12; for (let i = 0; i < p.length - 2; i += 2) { d += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (d > .2) { d = 0; L.pt.push([p[i] < -WX / 2 ? p[i] + WX : p[i], p[i + 1]]); } } } RL.sort((a, b) => a.s - b.s || b.pt.length - a.pt.length); };
const MR = window.RANGE.map(r => ({n: r[0], p: toXZ(r[2], r[3]), s: r[4]}));
const vec = new T.Vector3(), FF = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
const nrm = new T.Vector3(), proj = (x, z, h = hAt(x, z)) => { vec.set(x, h, z); if (V.m > 0) { const [lo, la] = toLL(x, z), d = lo * RAD - CLo, sl = Math.sin(la * RAD), cl = Math.cos(la * RAD), cd = Math.cos(d); nrm.set(cl * Math.sin(d), CS * sl + CC * cl * cd, CS * cl * cd - CC * sl); const k = RG + h, X = V.x + nrm.x * k, Y = nrm.y * k - RG, Z = V.z + nrm.z * k; vec.set(x + (X - x) * V.m, h + (Y - h) * V.m, z + (Z - z) * V.m); const c = cam.position, L = Math.hypot(c.x - vec.x, c.y - vec.y, c.z - vec.z); if (V.m > .5 && (nrm.x * (c.x - vec.x) + nrm.y * (c.y - vec.y) + nrm.z * (c.z - vec.z)) / L < .13) return null; } vec.project(cam); return vec.z > 1 ? null : [(vec.x + 1) / 2 * vw, (1 - vec.y) / 2 * vh]; };
// 礦場圓點
const MINE = window.MINES.map(m => ({n: m[0], c: m[1], g: m[2], p: toXZ(m[3], m[4]), s: null}));
const mineAt = (x, y) => { let b = null, d = 10; if (dk === 'mine') for (const m of MINE) if (m.s) { const q = Math.hypot(m.s[0] - x, m.s[1] - y); if (q < d) { d = q; b = m; } } return b; };
const dots = () => { const r = V.d > 9 ? 3 : V.d > 4 ? 4 : 5.5; ctx.lineWidth = V.d > 9 ? .8 : 1.4; ctx.strokeStyle = '#fff'; for (const m of MINE) { m.s = mk < 0 || mk === m.c ? proj(...m.p) : null; if (!m.s) continue; if (m.s[0] < -9 || m.s[1] < -9 || m.s[0] > vw + 9 || m.s[1] > vh + 9) { m.s = null; continue; } ctx.beginPath(); ctx.arc(...m.s, r, 0, 7); ctx.fillStyle = MG[m.c][1]; ctx.fill(); ctx.stroke(); } };
const deg = (v, p, n) => Math.abs(v) + '°' + (v > 0 && Math.abs(v) < 180 ? p : v < 0 && v > -180 ? n : '');
// 經緯度標示：平面放在上緣與右緣，地球儀放在中央經緯線上
const grat = box => { const s = U.gr.value; if (!s) return; const W = vw - side, top = topL + 14, rt = W - 28, [lo, la] = toLL(V.x, V.z), F = .11 * FS.m, out = [], c0 = Math.round(lo / s) * s, a0 = Math.max(-60, Math.min(60, Math.round(la / s) * s)), nl = Math.min(180 / s, 16);
  const nor = v => v > 180 ? v - 360 : v <= -180 ? v + 360 : v, ball = V.m > .5, seen = new Set(), R = V.d * 1.5 + 1, asp = Math.max(1, vw / vh);
  for (let i = -nl; i <= nl; i++) { const k = nor(c0 + i * s); if (seen.has(k)) continue; seen.add(k); const t = deg(k, 'E', 'W'); if (ball) { const p = proj(...toXZ(k, a0), 0); if (p) out.push([t, p[0], p[1] + 10]); continue; }
    const x = toXZ(k, 0)[0]; let b = null, q = null; for (let j = 0; j <= 80; j++) { const z = V.z - R + j * R / 40; if (Math.abs(z) > DZ / 2) { q = null; continue; } const p = proj(x, z, 0); if (p) for (const c of [p, q && (q[1] - top) * (p[1] - top) < 0 ? [q[0] + (p[0] - q[0]) * (top - q[1]) / (p[1] - q[1]), top] : null]) if (c && c[1] >= top && c[1] < vh - 10 && c[0] > 20 && c[0] < W - 50 && (!b || c[1] < b[1])) b = c; q = p; } if (b) out.push([t, b[0], b[1]]); }
  for (let k = Math.ceil(Math.max(-80, la - s * 16) / s) * s; k <= Math.min(83, la + s * 16); k += s) { const t = deg(k, 'N', 'S'); if (ball) { const p = proj(...toXZ(c0, k), 0); if (p) out.push([t, p[0] + 20, p[1] - 8]); continue; }
    const z = toXZ(0, k)[1]; let b = null, q = null; for (let j = 0; j <= 80; j++) { const x = V.x + (j / 40 - 1) * R * asp; if (Math.abs(x) > WX / 2) { q = null; continue; } const p = proj(x, z, 0); if (p) for (const c of [p, q && (q[0] - rt) * (p[0] - rt) < 0 ? [rt, q[1] + (p[1] - q[1]) * (rt - q[0]) / (p[0] - q[0])] : null]) if (c && c[0] <= rt && c[0] > 20 && c[1] > top + 14 && c[1] < vh - 10 && (!b || c[0] > b[0])) b = c; q = p; } if (b) out.push([t, b[0], b[1]]); }
  ctx.font = `600 ${F}px ${FF}`; ctx.lineWidth = 3; for (const [t, x, y] of out) { const w = ctx.measureText(t).width / 2 + 2, h = F / 2 + 1; if (box.some(b => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < b[3] + h)) continue; box.push([x, y, w, h]); ctx.strokeStyle = '#0a1c38d9'; ctx.strokeText(t, x, y); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); } };
const readout = () => { if (!NM.grid) return; const h = hp && !P.size ? hit(...hp) : null, [lo, la] = h ? h.ll || toLL(h.x, h.z) : toLL(V.x, V.z), f = (v, p, n) => Math.abs(v).toFixed(2) + '°' + (v < 0 ? n : p), t = `${h ? '' : '中心 '}${f(la, 'N', 'S')} ${f(lo, 'E', 'W')}`; if ($('ll').textContent !== t) $('ll').textContent = t; };
const labels = () => { ctx.clearRect(0, 0, vw, vh); if (dk === 'mine') dots(); const box = [], W = vw - side, ppu = vh / (2 * V.d * Math.tan(19 * Math.PI / 180)), pw = ppu * WX / IW;
  const put = (l, f, fill, halo, dx = 0) => { const p = proj(...l.p); if (!p || p[0] < -40 || p[0] > W + 40 || p[1] < 0 || p[1] > vh) return false; f = f.replace(/([\d.]+)px/, (_, n) => n * FS.m / 100 + 'px'); ctx.font = f; const w = ctx.measureText(l.n).width / 2 + 3, h = parseFloat(f.match(/([\d.]+)px/)[1]) / 2 + 2; const x = p[0] + (dx ? dx + w : 0), y = p[1];
    for (const b of box) if (Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < b[3] + h) return false; box.push([x, y, w, h]);
    if (l.k === 4) { const q = p[1]; ctx.beginPath(); ctx.moveTo(p[0], q - 6); ctx.lineTo(p[0] + 6, q + 4); ctx.lineTo(p[0] - 6, q + 4); ctx.closePath(); ctx.fillStyle = '#7a3b12'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke(); } else
    if (dx) { ctx.beginPath(); ctx.arc(p[0], y, l.cap ? 4 : 2.8, 0, 7); ctx.fillStyle = l.cap ? '#c4272f' : '#191919'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke(); }
    if ((dk === 'light' || dk === 'sat') && halo.startsWith('#ffffff')) { halo = '#0a0e1ccc'; fill = fill === '#0b56a8' ? '#a9d6ff' : fill === '#7a3b12' ? '#ffd9b0' : '#ffffff'; }
    ctx.lineWidth = 3 * Math.max(1, FS.m / 100); ctx.strokeStyle = halo; ctx.strokeText(l.n, x, y); ctx.fillStyle = fill; ctx.fillText(l.n, x, y); return true; };
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (NM.sea && V.d > 5) for (const l of O) put(l, `italic 600 ${vw < 760 ? 14 : 20}px ${FF}`, '#eaf5ff', '#0b3f7acc');
  if (NM.land) for (const l of CL) { const s = l.s * pw; if (l.id !== U.sel.value && s < (V.d < 3 ? 3 : V.d < 6 ? 9 : 17)) continue; put(l, `700 ${Math.min(22, Math.max(12, 9 + s * .055)).toFixed(1)}px ${FF}`, '#1b1b1b', '#ffffffd9'); }
  for (const l of PKS) if (peakOn(l)) put({n: `${V.d < 3 || V.b > .5 ? l.n.replace(/（.*）/, '') : l.n.replace(/（.*）/, '')} ${l.h.toLocaleString()} m`, p: l.p, k: 4}, `600 12px ${FF}`, '#7a3b12', '#ffffffe6', 9);
  if (NM.mt && V.d < 11 && V.b < .5) for (const l of MR) if (l.s * (V.d < 5 ? 2.4 : 1) > (V.d > 8 ? 7.5 : V.d > 5 ? 4.5 : 1) && V.d > l.s * .16) put(l, `600 ${V.d > 5 ? 12 : 13}px ${FF}`, '#7a3b12', '#ffffffd9');
  if (NM.riv) { const m = rmax() - 20, lim = V.d > 14 ? -1 : V.d > 7 ? 2 : V.d > 3.6 ? 5 : m; let c = 0; for (const l of RL) { if (l.s > lim || c > 60) break; const at = []; for (const q of l.pt) { const p = proj(...q); if (!p || p[0] < 30 || p[0] > W - 30 || p[1] < 70 || p[1] > vh - 20 || at.some(a => Math.hypot(a[0] - p[0], a[1] - p[1]) < 460)) continue; if (put({n: l.n, p: q}, `italic 600 12px ${FF}`, '#0b56a8', '#ffffffe6')) { at.push(p); c++; } if (at.length > 2) break; } } }
  if (NM.sea && V.d < 14) for (const l of SL) put(l, `italic 500 13px ${FF}`, '#eaf5ff', '#0b3f7acc');
  if (NM.city && V.d < 7) { const r = V.d < 1.6 ? 11 : V.d < 2.6 ? 7 : V.d < 4 ? 4 : 1; for (const l of TL) if (l.cap ? V.d < 5.5 : l.r <= r) put(l, `500 12px ${FF}`, '#191919', '#ffffffd9', 7); }
  grat(box);
  if (ring) { const [lo, la, r] = ring, q = r / 6371, s = Math.sin(la * RAD), c = Math.cos(la * RAD); ctx.beginPath(); let on = false; for (let i = 0; i <= 72; i++) { const b = i * 5 * RAD, y = Math.asin(s * Math.cos(q) + c * Math.sin(q) * Math.cos(b)), x = lo * RAD + Math.atan2(Math.sin(b) * Math.sin(q) * c, Math.cos(q) - s * Math.sin(y)), p = proj(...toXZ(x / RAD, y / RAD)); if (!p) { on = false; continue; } on ? ctx.lineTo(...p) : ctx.moveTo(...p); on = true; } ctx.lineWidth = 5; ctx.strokeStyle = '#ffffffcc'; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = '#191919'; ctx.stroke(); }
  if (mz) mdraw();
  for (const a of new Set([riv, hr])) if (a) for (const o of [0, WX]) for (const v of RIVV) { if (v.a !== a) continue; const p = v.p; ctx.beginPath(); let on = false, X = 0, Y = 0; for (let i = 0; i < p.length; i += 2) { const x = p[i] + o; const q = x > -WX / 2 && x < WX / 2 ? proj(x, p[i + 1]) : null; if (!q || q[0] < -200 || q[0] > vw + 200 || q[1] < -200 || q[1] > vh + 200) { on = false; continue; } if (on && Math.hypot(q[0] - X, q[1] - Y) < 2) continue; on ? ctx.lineTo(...q) : ctx.moveTo(...q); on = true; [X, Y] = q; } ctx.lineWidth = 6; ctx.strokeStyle = '#ffffffb0'; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = '#0a5fd0'; ctx.stroke(); }
  if (pin) { const p = proj(pin.x, pin.z); if (p) { const [x, y] = p; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 3, y - 9, x - 9, y - 12, x - 9, y - 19); ctx.arc(x, y - 19, 9, Math.PI, 0); ctx.bezierCurveTo(x + 9, y - 12, x + 3, y - 9, x, y); ctx.fillStyle = '#c4272f'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y - 19, 3.2, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); } } };
let hr = 0; const hover = () => { hr = 0; if (mz) { const h = hp && !P.size ? hit(...hp) : null; mc = h ? h.ll || toLL(h.x, h.z) : null; U.hov.value = -1; $('tip').hidden = true; gl.style.cursor = 'crosshair'; return; } const t = $('tip'); if (!hp || P.size) { U.hov.value = -1; t.hidden = true; return; } const h = hit(...hp), id = h ? idHit(h) : 0; U.hov.value = id && id !== U.sel.value ? id : -1; gl.style.cursor = h ? 'pointer' : '';
  let s = ''; if (id) { if (dk && dk !== 'mine' && dk !== 'sat') { s = `<b>${BYID[id].zh}</b><span>${{pop: '', crop: '農地 ', urb: '都市用地 ', rain: '年雨量 ', tree: '森林 ', tmp: '年均溫 ', kop: '', topo: '', gdp: 'GDP ', gpc: '人均 GDP ', light: '夜間亮度 ', snow: '', soil: ''}[dk]}${denAt(h.x, h.z, dk)}</span>`; } else { const c = BYID[id], k = key || 'SP.POP.TOTL', v = VAL(c, k); s = `<b>${c.zh}</b><span>${v == null ? (key ? '無資料' : '') : (key ? '' : '人口 ') + fmt(k, v)}</span>`; } } else if (h) { const l = h.ll || toLL(h.x, h.z), e = seaOf(...l); s = `<b>${e || oceanOf(...l, e)}</b>`; }
  if (id) { hr = riverAt(h.x, h.z); const m = peakAt(h.x, h.z); if (m) s = `<b>${m.n}</b><span>${m.h.toLocaleString()} 公尺・${BYID[id].zh}</span>`; else if (hr) s = `<b>${VC.riv[hr - 1][0]}</b><span>河流・${BYID[id].zh}</span>`; }
  const mm = mineAt(...hp); if (mm) { s = `<b>${mm.n.replace(/[&<]/g, m => m === "<" ? "&lt;" : "&amp;")}</b><span>${MG[mm.c][0]}礦${mm.g && mm.g !== MG[mm.c][0] ? '・產' + mm.g : ''}</span>`; hr = 0; }
  t.hidden = !s; if (s) { t.innerHTML = s; const w = t.offsetWidth; t.style.left = Math.min(vw - w - 8, hp[0] + 14) + 'px'; t.style.top = Math.max(8, hp[1] - 38) + 'px'; } };
let last = 0;
const step = dt => { let go = false; if (hold) act(hold, dt); if (anim) { const k = 1 - Math.exp(-dt * 7); let e = 0; for (const i of ['x', 'z', 'd', 't', 'a', 'm', 'b', 'e']) { const q = G[i] - V[i]; V[i] += q * k; e += Math.abs(q); } if (e < .002) { Object.assign(V, G); anim = false; } wrap(); go = true; }
  const lg = liftGoal * Math.min(.15, .02 + V.d * .012, Math.sqrt(area[Math.max(0, U.sel.value)]) * .0016); if (Math.abs(U.lift.value - lg) > .0008) { U.lift.value += (lg - U.lift.value) * (still ? 1 : 1 - Math.exp(-dt * 9)); go = true; } return go; };
const frame = now => { requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000); last = now; if (step(dt) || dirty) { dirty = false; place(); hover(); readout(); R.render(scene, cam); labels(); } };
gl.addEventListener('webglcontextrestored', () => dirty = true);
if ((innerWidth <= 760 || innerHeight < 500) && !$('ctl').classList.contains('min')) $('fold').click(); // 手機先收合面板
size(); Object.assign(V, {x: 0, z: .1, d: homeD(0) * (still ? 1 : 1.25), t: 0, a: 0, m: 0, b: 0}); Object.assign(G, V); goHome();
// 返回上一步：畫面靜止後記錄視角、模式、圖層與資料面板
const snap = () => ({g: {...G}, k: dk, th: key, r: ring, p: panel.hidden ? null : {id: Math.max(0, U.sel.value), x: pin?.x, z: pin?.z}});
const same = (a, b) => { for (const i in a.g) { let q = Math.abs(a.g[i] - b.g[i]); if (i === 'x' && a.g.m && b.g.m) q = Math.min(q, Math.abs(q - WX)); if (q > .002) return false; } return a.k === b.k && a.th === b.th && a.r === b.r && !a.p === !b.p && (!a.p || a.p.id === b.p.id && a.p.x === b.p.x && a.p.z === b.p.z); };
const hist = []; let lastS = snap(), tick = lastS; const busy = () => P.size || hold;
const goBack = () => { if (busy()) return; const s = same(snap(), lastS) ? hist.pop() : lastS; if (!s) return; if (G.m !== s.g.m) mode(s.g.m); if (dk !== s.k) setDen(s.k || dk); if (key !== s.th) { th.value = s.th; th.onchange(); } if (!s.p) { if (!panel.hidden) closePanel(); } else if (s.p.x != null) select(s.p.id, {x: s.p.x, z: s.p.z}, true); ring = s.r; $('peak').value = ''; move({...s.g}); lastS = tick = snap(); $('back').disabled = !hist.length; };
setInterval(() => { if (busy()) return; const c = snap(); if (same(c, tick) && !same(c, lastS)) { hist.push(lastS); if (hist.length > 60) hist.shift(); lastS = c; } tick = c; $('back').disabled = !hist.length && same(c, lastS); }, 250);
// 手機：擋掉整頁縮放（按鈕會跑出畫面），地圖本身的雙指縮放不受影響
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault(), {passive: false});
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, {passive: false});
// 全螢幕：不支援的瀏覽器（iPhone）改為說明如何加入主畫面
{ const b = $('full'), de = document.documentElement, on = () => document.fullscreenElement || document.webkitFullscreenElement, rq = de.requestFullscreen || de.webkitRequestFullscreen, ok = rq && (document.fullscreenEnabled || document.webkitFullscreenEnabled), help = () => $('fsd').showModal();
  if (navigator.standalone || matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches && !on()) $('fsg').hidden = true;
  b.onclick = async () => { if (!ok) return help(); try { await (on() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : rq.call(de)); } catch { help(); } };
  const chg = () => { const f = !!on(), s = f ? '離開全螢幕' : '全螢幕'; b.setAttribute('aria-pressed', f); b.title = s; b.setAttribute('aria-label', s); b.querySelector('span').textContent = f ? '離開' : s; };
  document.addEventListener('fullscreenchange', chg); document.addEventListener('webkitfullscreenchange', chg);
  if (location.protocol.startsWith('http')) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest'; document.head.append(l); } }
$('back').onclick = goBack; addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.closest?.('input[type=search]')) { e.preventDefault(); if (mz && mp.length) { mp.pop(); mshow(); } else goBack(); } });
window.APP = {LY, SP, get fine() { return fine; }, get HW() { return HW; }, hist, SC, MINE, mineAt, labels, pathKm, areaKm, setMz, get mp() { return mp; }, set mp(v) { mp = v; mshow(); }, riverAt, peakAt, idVec, get reg() { return reg; }, HC, mode, setDen, denAt, V, G, U, fly, hit, idAt, toXZ, toLL, proj, oceanOf, seaOf, frame: () => { step(1); place(); R.render(scene, cam); labels(); }};
place(); R.render(scene, cam); labels(); $('load').classList.add('off');
// 背景載入較細的地圖：手機用中解析（約 4 MB），電腦用原尺寸
window.MAPX = m => window.MAPX.m = m;
const sharp = async () => { await load(() => js(`data/${small ? 'mid' : 'full'}.js`)); const m = window.MAPX.m; window.MAPX.m = null; const [t, h] = await Promise.all([img(m.tex), img(m.height)]); setH(h); relief(); for (const a of ['aH', 'aL', 'aS']) geo.attributes[a].needsUpdate = true; for (const c of caps) c.lift();
  const o = map; map = tex(t); map.anisotropy = o.anisotropy; if (U.map.value === o) U.map.value = map; o.dispose(); topC?.dispose(); topC = null; if (dk === 'topo') { topTop(); U.den.value = topt(); U.dsz.value.set(HW, HH); } dirty = true; };
const lines = async () => { await load(() => js('data/vector.js')); vecs(); rivers(); rivNames(); dirty = true; };
setTimeout(() => Promise.all([sharp(), lines()]).then(() => { fine = dirty = true; }, e => console.warn('細節載入失敗', e)), 60);
last = performance.now(); requestAnimationFrame(frame); say(tips(), 14000);
})().catch(e => { console.error(e); document.querySelector('#load span').textContent = '載入失敗：' + e.message; });

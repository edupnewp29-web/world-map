/* 資料格式化、排名、右側資訊面板 */
(() => {
const C = window.COUNTRIES, by = window.BYID = {}; C.forEach(c => by[c.id] = c);
const esc = s => String(s).replace(/[&<>"]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const big = v => { const a = Math.abs(v), f = (x, u) => x.toLocaleString('zh-TW', {maximumFractionDigits: x < 10 ? 2 : x < 1000 ? 1 : 0}) + u;
  return (v < 0 ? '−' : '') + (a >= 1e12 ? f(a / 1e12, ' 兆') : a >= 1e8 ? f(a / 1e8, ' 億') : a >= 1e4 ? f(a / 1e4, ' 萬') : a.toLocaleString('zh-TW', {maximumFractionDigits: a < 10 ? 2 : a < 100 ? 1 : 0})); };
window.big = big;
// 代碼: [名稱, 單位, 數值倍率, 是否排名]
const D = {
 'SP.POP.TOTL':['總人口','人',1,1],'SP.POP.GROW':['人口成長率','%'],'EN.POP.DNST':['人口密度','人／km²',1,1],'SP.URB.TOTL.IN.ZS':['都市人口比例','%'],
 'SP.DYN.LE00.IN':['平均壽命','歲',1,1],'SP.DYN.TFRT.IN':['總生育率','人／婦女'],'SP.DYN.IMRT.IN':['嬰兒死亡率','‰'],
 'NY.GDP.MKTP.CD':['國內生產毛額（GDP）','美元',1,1],'NY.GDP.PCAP.CD':['人均 GDP','美元',1,1],'NY.GDP.PCAP.PP.CD':['人均 GDP（購買力平價）','國際元',1,1],'NY.GDP.MKTP.KD.ZG':['經濟成長率','%'],'FP.CPI.TOTL.ZG':['通貨膨脹率','%'],'SL.UEM.TOTL.ZS':['失業率','%'],
 'NE.EXP.GNFS.ZS':['出口占 GDP','%'],'NE.IMP.GNFS.ZS':['進口占 GDP','%'],'SI.POV.GINI':['吉尼係數（貧富差距）',''],
 'NV.AGR.TOTL.ZS':['農業占 GDP','%',1,1],'AG.LND.AGRI.ZS':['農業用地','% 國土'],'AG.LND.ARBL.ZS':['可耕地','% 國土'],'AG.LND.FRST.ZS':['森林覆蓋','% 國土'],'AG.YLD.CREL.KG':['穀物單位產量','公斤／公頃',1,1],'AG.PRD.CREL.MT':['穀物年產量','公噸',1,1],'SL.AGR.EMPL.ZS':['農業就業人口','%'],
 'NV.IND.TOTL.ZS':['工業占 GDP','%',1,1],'NV.IND.MANF.ZS':['製造業占 GDP','%',1,1],'SL.IND.EMPL.ZS':['工業就業人口','%'],'TX.VAL.TECH.MF.ZS':['高科技占製造業出口','%',1,1],
 'EG.USE.ELEC.KH.PC':['人均用電量','度／年',1,1],'EG.ELC.RNEW.ZS':['再生能源發電','%'],'EN.GHG.CO2.PC.CE.AR5':['人均二氧化碳排放','公噸',1,1],'IT.NET.USER.ZS':['網路使用率','%'],
 'ER.H2O.INTR.K3':['境內可再生淡水','m³／年',1e9,1],'ER.H2O.INTR.PC':['人均境內淡水','m³／年',1,1],'ER.H2O.FWTL.K3':['每年取水量','m³',1e9,1],'AG.LND.PRCP.MM':['年平均降雨','毫米',1,1],'SH.H2O.BASW.ZS':['基本飲用水普及率','%'],
 f_area:['國土面積','km²',1,1],f_waterArea:['內陸水域面積','km²'],f_coast:['海岸線','公里',1,1],f_hi:['最高點','公尺',1,1],f_mean:['平均海拔','公尺',1,1],f_irr:['灌溉農地','km²',1,1],f_renew:['可再生水資源總量','m³／年',1,1],
 f_age:['年齡中位數','歲'],f_birth:['出生率','‰'],f_death:['死亡率','‰'],f_exp:['出口總額','美元',1,1],f_imp:['進口總額','美元',1,1],f_debt:['政府債務','% GDP'],f_labor:['勞動人口','人'],
 f_indg:['工業生產成長率','%'],f_cap:['發電裝置容量','瓩',1,1],f_elec:['年用電量','度',1,1],f_oil:['石油產量','桶／日',1,1],f_coal:['煤產量','公噸／年',1,1],f_gas:['天然氣產量','m³／年',1,1],f_co2:['二氧化碳總排放','公噸／年',1,1],f_rail:['鐵路長度','公里'],f_air:['機場數量','座'],
};
const raw = (c, k) => k.startsWith('f_') ? c.f[k.slice(2)] : c.w[k];
const val = window.VAL = (c, k) => { const r = raw(c, k); return r ? r[0] * (D[k]?.[2] || 1) : null; };
window.fmt = (k, v) => big(v) + (D[k][1] ? (D[k][1][0] === '%' ? '' : ' ') + D[k][1] : '');
const ranks = {};
const rank = (c, k) => { if (!D[k][3]) return null;
  const r = ranks[k] ||= C.filter(x => val(x, k) > 0 && x.a3 !== 'ATA').sort((a, b) => val(b, k) - val(a, k)).map(x => x.id); const i = r.indexOf(c.id); return i < 0 ? null : [i + 1, r.length]; };
const tiles = (c, ks) => { const h = ks.map(k => { const r = raw(c, k); if (!r) return ''; const rk = rank(c, k);
    return `<div class="tile"><dt>${D[k][0]}</dt><dd>${big(val(c, k))}<small>${D[k][1]}</small></dd><div class="m">${[r[1] && r[1] + ' 年', rk && `第 ${rk[0]} 名／${rk[1]}`].filter(Boolean).join('・') || '&nbsp;'}</div></div>`; }).join('');
  return h ? `<dl class="tiles" style="margin:0">${h}</dl>` : '<p class="none">此地區沒有這類統計資料。</p>'; };
const chips = (t, a) => a?.length ? `<h2>${t}</h2><ul class="chips">${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const COL = ['#257de0', '#f47230', '#00b894', '#f2a600'];
const stack = (t, parts) => { parts = parts.filter(p => p[1] > 0); if (parts.length < 2) return '';
  return `<h2>${t}</h2><div class="stack">${parts.map(p => `<i style="flex:${p[1]};background:${COL[p[2]]}" title="${p[0]} ${p[1].toFixed(1)}%"></i>`).join('')}</div><div class="key">${parts.map(p => `<span style="--c:${COL[p[2]]}">${p[0]}<b>${p[1].toFixed(1)}%</b></span>`).join('')}</div>`; };
const bars = (t, rows, f) => { if (!rows?.length) return ''; const m = Math.max(...rows.map(r => r[1]));
  return `<h2>${t}</h2><div class="bars">${rows.map(r => `<span>${esc(r[0])}</span><i style="width:${r[1] / m * 100}%"></i><b>${f(r[1])}</b>`).join('')}</div>`; };
const p100 = v => v.toLocaleString('zh-TW') + '%';
const TABS = [
 ['總覽', c => { const y = c.w, s = []; 
   const li = [['首都', c.cap], ['政體', c.gov], ['氣候', c.clim], ['地形', c.terr]].filter(x => x[1] && x[1] !== '—');
   return tiles(c, ['SP.POP.TOTL', 'f_area', 'NY.GDP.MKTP.CD', 'NY.GDP.PCAP.CD', 'SP.DYN.LE00.IN', 'EN.POP.DNST']) + li.map(x => `<h2>${x[0]}</h2><p>${esc(x[1])}</p>`).join('') + chips('主要產業', c.ind.slice(0, 6)) + chips('主要農產', c.farm.slice(0, 6)); }],
 ['人口', c => { const a = val(c, 'SP.POP.0014.TO.ZS'), b = val(c, 'SP.POP.65UP.TO.ZS');
   return tiles(c, ['SP.POP.TOTL', 'SP.POP.GROW', 'EN.POP.DNST', 'SP.URB.TOTL.IN.ZS', 'SP.DYN.LE00.IN', 'SP.DYN.TFRT.IN', 'f_age', 'SP.DYN.IMRT.IN', 'f_birth', 'f_death'])
   + (a && b ? stack('年齡結構', [['0–14 歲', a, 0], ['15–64 歲', 100 - a - b, 1], ['65 歲以上', b, 2]]) : '') + bars('主要城市（都會區人口，約略值）', c.city.filter(x => x[1] > 0), v => big(v) + '人'); }],
 ['經濟', c => tiles(c, ['NY.GDP.MKTP.CD', 'NY.GDP.PCAP.CD', 'NY.GDP.PCAP.PP.CD', 'NY.GDP.MKTP.KD.ZG', 'FP.CPI.TOTL.ZG', 'SL.UEM.TOTL.ZS', 'f_exp', 'f_imp', 'NE.EXP.GNFS.ZS', 'NE.IMP.GNFS.ZS', 'f_debt', 'SI.POV.GINI', 'f_labor', 'IT.NET.USER.ZS'])
   + stack('產業占 GDP 比例', [['農業', val(c, 'NV.AGR.TOTL.ZS'), 2], ['工業', val(c, 'NV.IND.TOTL.ZS'), 1], ['服務業', val(c, 'NV.SRV.TOTL.ZS'), 0]]) + chips('主要出口', c.ex) + chips('主要進口', c.im)],
 ['農業', c => chips('主要農產品（依產量）', c.farm) + '<h2>農業統計</h2>' + tiles(c, ['NV.AGR.TOTL.ZS', 'SL.AGR.EMPL.ZS', 'AG.LND.AGRI.ZS', 'AG.LND.ARBL.ZS', 'AG.PRD.CREL.MT', 'AG.YLD.CREL.KG', 'f_irr', 'AG.LND.FRST.ZS'])],
 ['工業', c => chips('主要工業', c.ind) + '<h2>工業統計</h2>' + tiles(c, ['NV.IND.TOTL.ZS', 'NV.IND.MANF.ZS', 'SL.IND.EMPL.ZS', 'TX.VAL.TECH.MF.ZS', 'f_indg', 'f_rail']) + chips('天然資源', c.res)
   + '<h2>能源</h2>' + tiles(c, ['f_elec', 'EG.USE.ELEC.KH.PC', 'f_cap', 'f_oil', 'f_gas', 'f_coal', 'f_co2', 'EN.GHG.CO2.PC.CE.AR5']) + bars('發電來源（約 2023 年）', Object.entries(c.gen).sort((a, b) => b[1] - a[1]), p100)],
 ['水文', c => { const kr = c.riv.filter(r => r[1]).sort((a, b) => b[1] - a[1]), ur = c.riv.filter(r => !r[1]).map(r => r[0]);
   return tiles(c, ['f_renew', 'ER.H2O.INTR.PC', 'AG.LND.PRCP.MM', 'ER.H2O.FWTL.K3', 'f_waterArea', 'SH.H2O.BASW.ZS'])
   + stack('用水分配', [['農業', val(c, 'ER.H2O.FWAG.ZS'), 2], ['工業', val(c, 'ER.H2O.FWIN.ZS'), 1], ['生活', val(c, 'ER.H2O.FWDM.ZS'), 0]])
   + bars('主要河流（全長，含境外河段）', kr, v => v.toLocaleString() + ' km') + chips(kr.length ? '其他流經河川' : '流經河川', ur) + bars('主要湖泊', c.lake.map(l => [l[0] + (l[2] === 's' ? '（鹹水）' : ''), l[1]]).sort((a, b) => b[1] - a[1]), v => v.toLocaleString() + ' km²')
   + (c.riv.length || c.lake.length ? '' : '<p class="none" style="margin-top:12px">資料庫未收錄此地的主要河流或湖泊。</p>'); }],
 ['地理', c => tiles(c, ['f_area', 'f_coast', 'f_hi', 'f_mean', 'AG.LND.FRST.ZS', 'f_air']) + (c.clim ? `<h2>氣候</h2><p>${esc(c.clim)}</p>` : '') + (c.terr && c.terr !== '—' ? `<h2>地形</h2><p>${esc(c.terr)}</p>` : '') + chips('天然災害', c.haz) + chips('天然資源', c.res)],
];
const CONT = {Asia:'亞洲',Europe:'歐洲',Africa:'非洲','North America':'北美洲','South America':'南美洲',Oceania:'大洋洲',Antarctica:'南極洲','Seven seas (open ocean)':'遠洋島嶼'};
const OCEAN = {太平洋:['Pacific Ocean',168723000,4080,'挑戰者深淵（馬里亞納海溝）',10924,'全球最大、最深的海洋，環太平洋火山帶圍繞四周。'],大西洋:['Atlantic Ocean',85133000,3646,'波多黎各海溝',8605,'第二大洋，中央有南北縱貫的大西洋中洋脊；墨西哥灣流使西歐氣候溫和。'],印度洋:['Indian Ocean',70560000,3741,'爪哇海溝',7192,'第三大洋，洋流與降雨受季風支配，是能源運輸要道。'],南冰洋:['Southern Ocean',21960000,3270,'南桑威奇海溝南端',7434,'環繞南極洲，南極環流是世界最強的洋流。'],北冰洋:['Arctic Ocean',15558000,1205,'莫洛伊深淵',5577,'最小、最淺的大洋，大部分季節有海冰覆蓋。']};
const el = document.getElementById('panel'); let tab = 0;
const spot = s => s ? `<div class="spot">點選位置 <b>${s.pos}</b>・${s.land ? (s.peak ? '周圍平均海拔約' : '海拔約') : '水深約'} <b>${Math.round(s.land ? s.h : Math.abs(s.h)).toLocaleString()}</b> 公尺${s.city ? `<br>最近的主要城市：${esc(s.city[0])}（約 ${Math.round(s.km).toLocaleString()} 公里）` : ''}${s.peak ? `<br>山峰：<b>${esc(s.peak.n)}</b>（${esc(s.peak.en)}）標高 <b>${s.peak.h.toLocaleString()}</b> 公尺` : ''}${s.mine ? `<br>礦場：<b>${esc(s.mine[0])}</b>（${s.mine[1]}礦${s.mine[2] && s.mine[2] !== s.mine[1] ? '，產' + s.mine[2] : ''}）` : ''}${s.riv ? `<br>河流：<b>${esc(s.riv[0])}</b>${s.riv[0] === s.riv[1] ? '' : `（${esc(s.riv[1])}）`}${s.riv[2] ? `・全長約 ${s.riv[2].toLocaleString()} 公里` : ''}${s.riv[3].length ? `<br>流經：${esc(s.riv[3].join('、'))}` : ''}` : ''}${s.den ? `<br>周圍約 10 公里：人口密度 <b>${s.den.pop}</b>、農地 <b>${s.den.crop}</b>、森林 <b>${s.den.tree}</b><br>周圍約 25 公里：都市用地 <b>${s.den.urb}</b><br>${s.peak ? '周圍年均溫' : '年均溫'} <b>${s.den.tmp}</b>、年降雨 <b>${s.den.rain}</b><br>氣候分區：<b>${s.den.kop}</b><br>土壤：<b>${s.den.soil}</b>、全年冰雪：<b>${s.den.snow}</b><br>GDP <b>${s.den.gdp}</b><br>人均 GDP <b>${s.den.gpc}</b>（兩項已按物價調整，會與下方官方數字不同）<br>夜間亮度 <b>${s.den.light}</b>` : ''}</div>` : '';
window.spotHTML = spot;
const close = '<button class="x" type="button" aria-label="關閉">×</button>';
window.showCountry = (c, s) => {
  const no = !Object.keys(c.w).length && !Object.keys(c.f).length;
  el.innerHTML = `<header>${close}<h1>${esc(c.zh)}</h1><div class="en">${esc(c.en)}・${CONT[c.cont] || ''}</div></header>${spot(s)}` + (no ? '<div class="body"><p class="none">這裡是爭議地區或附屬島嶼，國際資料庫沒有單獨統計。</p></div>' :
   `<nav class="tabs" role="tablist">${TABS.map((t, i) => `<button type="button" role="tab" data-i="${i}">${t[0]}</button>`).join('')}</nav><div class="body" role="tabpanel"></div>`);
  if (!no) { const go = i => { tab = i; el.querySelectorAll('.tabs button').forEach((b, j) => b.setAttribute('aria-selected', j === i)); const b = el.querySelector('.body'); b.scrollTop = 0;
      b.innerHTML = TABS[i][1](c) + `<p class="src">資料來源：${c.a3 === 'TWN' ? '' : '世界銀行、'}CIA World Factbook、Natural Earth。各項年份標於數字下方，未標示者原始資料未註明年份。${c.a3 === 'TWN' ? '河流、湖泊、降雨與森林覆蓋為一般公開常用數值。' : ''}</p>`; };
    el.querySelectorAll('.tabs button').forEach(b => b.onclick = () => go(+b.dataset.i)); go(tab); }
  el.hidden = false; el.querySelector('.x').onclick = () => window.closePanel();
};
window.showOcean = (o, sea, s) => { const d = OCEAN[o], t = (n, v, u, m = '') => `<div class="tile"><dt>${n}</dt><dd>${v}<small>${u}</small></dd><div class="m">${m}</div></div>`;
  el.innerHTML = `<header>${close}<h1>${sea || o}</h1><div class="en">${sea ? '屬於' + o : d[0]}</div></header>${spot(s)}<div class="body"><h2>${o}</h2><p>${d[5]}</p><dl class="tiles" style="margin:0">${t('面積', big(d[1]), 'km²')}${t('平均深度', d[2].toLocaleString(), '公尺')}${t('最深處', d[4].toLocaleString(), '公尺', d[3])}</dl><p class="src">資料來源：CIA World Factbook；水深為 AWS Terrain Tiles 約略值。</p></div>`;
  el.hidden = false; el.querySelector('.x').onclick = () => window.closePanel(); };
window.THEMES = [['', '各國分色'], ...['SP.POP.TOTL', 'EN.POP.DNST', 'SP.DYN.LE00.IN', 'NY.GDP.MKTP.CD', 'NY.GDP.PCAP.CD', 'NV.AGR.TOTL.ZS', 'AG.LND.AGRI.ZS', 'NV.IND.TOTL.ZS', 'NV.IND.MANF.ZS', 'ER.H2O.INTR.PC', 'AG.LND.PRCP.MM', 'AG.LND.FRST.ZS', 'EN.GHG.CO2.PC.CE.AR5'].map(k => [k, D[k][0]])];
})();

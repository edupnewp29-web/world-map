# 立體互動世界地圖

線上版：https://edupnewp29-web.github.io/world-map/

下載後雙擊 `index.html` 也可開啟（Chrome 或 Edge），不需網路。

## 操作
- 點任一地方：國家顯示資料面板，海洋顯示海域與水深
- 按住左鍵拖曳旋轉、按住右鍵拖曳移動、滾輪縮放；右下角可把左鍵改成移動；手機可雙指操作
- 指著河流或山峰會顯示名稱，點選可看河長、流經國家、山峰標高
- 「量距離」「量面積」：在地圖上依序點選，沿地球曲面計算；Esc 結束
- 上方：切換平面地圖與地球儀；「山景視角」一鍵飛到九處山脈
- 右下角圖示：左轉、右轉、壓低、抬高、放大、縮小（可按住不放）；彎箭頭圖示（或 Ctrl+Z）返回上一步，可連按，會還原視角、圖層與資料面板；房子圖示回到預設視角（平面為正上方俯視，地球儀以臺灣為中心）
- 左下角「顯示名稱」：國家、城市、河流、山岳、海洋的名稱可分別開關，會記住選擇；「國家」同時控制國界線
- 左下角面板可按「收合」縮小，讓出地圖版面；「分布圖層」下拉選單有人口、城市、農地、森林、GDP、人均 GDP、燈光、地形、降雨、氣溫、氣候、冰雪、土壤、礦產、衛星十五種分布圖層（地形含等高線，放大後間距由 1000 縮到 100 公尺；氣候、土壤、礦產可點圖例單獨顯示一類；礦產可指著圓點看名稱）；依統計數據上色與排名、調整地形起伏、切換俯視

- 工具列、左側面板、右下角按鈕都可拖曳點狀握把移位，會記住位置；雙擊握把回到原位（手機版固定位置）
- 左下角「指北針」「經緯度」可分別開關：指北針按一下轉回正北、可拖曳移位；經緯度含經緯線、度數標示與游標座標，放大後間距由 30 度縮到 2 度
- 左下角「地圖字體」「面板字體」：分別調整地圖上的名稱與工具列、按鈕、面板與資料說明的大小，會記住；雙擊滑桿回到 100%

## 版次

- 第 5 版（2026-12-25）：加快開啟速度，先顯示小地圖，細節、圖層與地點數值用到才下載
- 第 4 版（2026-12-25）：修正手機上整個網頁被放大、按鈕跑出畫面；加入全螢幕按鈕，iPhone 可加入主畫面全螢幕使用
- 第 3 版（2026-12-25）：頁面左上角標示版次與更新日期
- 第 2 版（2026-12-25）：加入指北針與經緯度，手機版預設收合圖層面板
- 第 1 版（2026-12-25）：首次公開

每次更新網頁時，改 `index.html` 裡 `#ver` 的版次與日期，並把同檔 `?v=` 後的數字改成相同版次（讓瀏覽器載入新檔案），再到這裡加一行。

## 檔案
- `index.html`、`style.css`、`js/`：頁面與程式
- `data/`：地圖貼圖與各國資料（執行必需）。開啟時只讀 `start.js`；`mid.js`（手機）或 `full.js`（電腦）與 `vector.js` 在背景載入；其餘圖層、`spot/`（地點數值）、`detail/`、`sat/` 用到才載入
- `data/map.js`：重建用的中間檔，網頁不使用，未上傳到 GitHub
- `lib/`：three.js 繪圖程式庫（執行必需）
- `tools/`：資料產生程式與中文對照表
- `raw/`：下載的原始資料，只有重建時才需要，可刪除（未上傳到 GitHub）

## 更新資料
需要 Python、numpy、Pillow、scipy（4、5 另需的套件見程式開頭）。想抓最新統計，先刪除 `raw/wb_*.json` 與 `raw/factbook.zip`，再依序執行：

    python -X utf8 tools/1_fetch.py
    python -X utf8 tools/2_build_map.py
    python -X utf8 tools/3_build_data.py
    python -X utf8 tools/4_build_density.py
    python -X utf8 tools/5_fetch_detail.py
    python -X utf8 tools/6_build_detail.py
    python -X utf8 tools/7_build_rain.py
    python -X utf8 tools/8_build_peaks.py
    python -X utf8 tools/9_build_climate.py
    python -X utf8 tools/10_fetch_gdp.py
    python -X utf8 tools/11_build_gdp.py
    python -X utf8 tools/12_fetch_extra.py
    python -X utf8 tools/13_fetch_sat.py
    python -X utf8 tools/14_build_extra.py
    python -X utf8 tools/15_build_sat.py
    python -X utf8 tools/16_build_fast.py

中文河名在 `tools/zh_rivers.txt`，山峰與山脈在 `tools/peaks.txt`、`tools/ranges.txt`，修改後重跑對應程式即可。

## 資料來源
世界銀行公開資料、CIA World Factbook（factbook.json 備份）、Natural Earth、AWS Terrain Tiles。
- 人口分布：Kontur Population 2023（CC BY 4.0，https://data.humdata.org/dataset/kontur-population-dataset ）
- 農地分布：GLAD Global Cropland 2019，馬里蘭大學（CC BY 4.0，https://glad.umd.edu/dataset/croplands ），不含牧場
- 城市分布：由人口密度與 Natural Earth 都市範圍合成
- 降雨：GPCC Climatology 1991–2020，德國氣象局（https://opendata.dwd.de/climate_environment/GPCC/ ），雨量站內插，每格約 28 公里
- 氣溫：CRU TS 4.10，1991–2020，東英吉利大學（https://crudata.uea.ac.uk/cru/data/hrg/ ），原始每格約 55 公里，再依海拔每公里 5.5°C 調整；不含南極洲
- 氣候分區：由上述月均溫與月降雨依柯本規則（Beck et al. 2018）自行計算，30 類合併成 12 類顯示
- 森林：GLC_FCS30D 2022 年樹木覆蓋率 1 公里版（CC BY 4.0，https://zenodo.org/records/14439377 ），含人工林
- GDP 與人均 GDP：Kummu 等人 2025，2024 年資料（CC BY 4.0，https://doi.org/10.1038/s41597-025-04487-x 、https://zenodo.org/records/18429133 ），以 2021 年國際元計、已按各國物價調整（PPP），小地區為推估值，與世界銀行的名目 GDP 不同
- 夜間燈光：NASA Black Marble 2016（經 NASA GIBS），數字為影像相對亮度
- 積雪：NASA MODIS 每月積雪，2011–2020 年平均（經 NASA GIBS）；冰川與冰棚：Natural Earth，只含較大的冰川，天山等地未收錄
- 土壤：FAO/UNESCO 世界數位土壤圖 1:500 萬（CC BY-NC-SA，限非商業使用，https://data.apps.fao.org/ ），合併成 16 類顯示
- 礦場：Jasansky 等人的礦場資料庫（CC BY 4.0，https://zenodo.org/records/7369478 ），只收有公開報告的礦場，以煤與金屬為主，不是全部礦藏
- 衛星影像：NASA Blue Marble Next Generation，2004 年 8 月（經 NASA GIBS），無雲合成，不是即時畫面

國界依 Natural Earth 的實際控制線繪製。臺灣的河流、湖泊、降雨、森林覆蓋率為手動補上的常用數值，寫在 `tools/3_build_data.py`。

// 生成 geo.json：node build-geo.mjs <放 Natural Earth geojson 的目录>
// 来源：陆地用 world-atlas 的 land-50m；河流、湖泊、山脉范围用 Natural Earth 1:10m（公共领域），
// 需要 ne_10m_rivers_lake_centerlines、ne_10m_lakes、ne_10m_geography_regions_polys 三个文件。
// 只取自然地理，不取任何国界、行政界。坐标为 0.01 度整数，按差分存。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { feature } from 'topojson-client'
const dir = process.argv[2], here = import.meta.dirname, req = createRequire(import.meta.url)
const load = f => JSON.parse(fs.readFileSync(path.join(dir, f + '.geojson'), 'utf8')).features.filter(f => f.geometry)
const core = ([x, y]) => x > 72 && x < 136 && y > 15 && y < 55
function simplify(p, tolIn, tolOut) {
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]]
  while (st.length) {
    const [a, b] = st.pop(); let m = 0, k = -1; const [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, L = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) { const x = p[i][0] - ax, y = p[i][1] - ay, t = L ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0, d = Math.hypot(x - t * dx, y - t * dy) / (core(p[i]) ? tolIn : tolOut); if (d > m) { m = d; k = i } }
    if (m > 1) { keep[k] = 1; st.push([a, k], [k, b]) }
  }
  return p.filter((_, i) => keep[i])
}
const enc = p => { let x = 0, y = 0; const o = []; for (const [a, b] of p) { const X = Math.round(a * 100), Y = Math.round(b * 100); if (o.length && X === x && Y === y) continue; o.push(X - x, Y - y); x = X; y = Y } return o }
const bbox = p => p.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999])
const lines = g => g.type === 'LineString' ? [g.coordinates] : g.coordinates
const polys = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates

// 陆地
const topo = JSON.parse(fs.readFileSync(req.resolve('world-atlas/land-50m.json'), 'utf8'))
const lf = feature(topo, topo.objects.land); const land = []
for (const f of lf.features ?? [lf]) for (const po of polys(f.geometry)) for (const r of po) {
  const b = bbox(r); if (b[2] < -19 || b[1] < -56 || b[3] < -36) continue
  const size = Math.max(b[2] - b[0], b[3] - b[1]), inCore = b[2] > 72 && b[0] < 142 && b[3] > 0 && b[1] < 55
  if (size < (inCore ? .06 : .5)) continue
  const s = simplify(r, .006, .05); if (s.length > 3) land.push(enc(s))
}
// 河流：名称 → [图上的名字, 等级 1 干流 2 支流 3 细流, 是否只在大范围视野里需要]
const RV = { Tuotuo: ['长江', 1], Tongtian: ['长江', 1], Jinsha: ['长江', 1], 'Chang Jiang': ['长江', 1], Yangtze: ['长江', 1], Huang: ['黄河', 1],
  Za: ['澜沧江', 2], Lancang: ['澜沧江', 2], Mekong: ['澜沧江', 2], Nu: ['怒江', 2], Salween: ['怒江', 2], Maquan: ['雅鲁藏布江', 1], Yarlung: ['雅鲁藏布江', 1], Dihang: ['雅鲁藏布江', 1], Brahmaputra: ['雅鲁藏布江', 2],
  Ganges: ['恒河', 2], Yamuna: ['恒河', 3], Indus: ['印度河', 2], Shiquan: ['印度河', 2], Amur: ['黑龙江', 1], 'Heilong Jiang': ['黑龙江', 1], 'Argun’': ['黑龙江', 2], Hailar: ['黑龙江', 3], Shilka: ['黑龙江', 3], Onon: ['黑龙江', 3],
  Songhua: ['松花江', 2], 'Di’er Songhua': ['松花江', 2], Nen: ['嫩江', 2], Ussuri: ['乌苏里江', 2], 'Song’acha': ['乌苏里江', 2], Liao: ['辽河', 1], Xiliao: ['辽河', 1], 'Xar Moron': ['辽河', 2], Yalu: ['鸭绿江', 2], Tumen: ['图们江', 3],
  Tarim: ['塔里木河', 1], Yarkant: ['塔里木河', 1], Aksu: ['塔里木河', 2], Toxkan: ['塔里木河', 3], Yurungkax: ['塔里木河', 3], Konqi: ['塔里木河', 2], Qarqan: ['塔里木河', 3], Ile: ['伊犁河', 2], 'Künes': ['伊犁河', 2], Ertix: ['额尔齐斯河', 2], Ertis: ['额尔齐斯河', 2], Irtysh: ['额尔齐斯河', 3],
  Wei: ['渭河', 2], Jing: ['泾河', 3], Fen: ['汾河', 2], Qin: ['沁河', 3], Wuding: ['无定河', 3], Han: ['汉江', 2], Dan: ['丹江', 3], Jialing: ['嘉陵江', 2], Min: ['岷江', 2], Dadu: ['大渡河', 2], Yalong: ['雅砻江', 2], Wu: ['乌江', 2], Yuan: ['沅江', 2], Xiang: ['湘江', 2], Gan: ['赣江', 2], Mei: ['赣江', 3],
  Huai: ['淮河', 1], Hudi: ['淮河', 1], Ying: ['颍河', 3], Quan: ['颍河', 3], Nanpan: ['珠江', 1], Hongshui: ['珠江', 1], Xun: ['珠江', 1], Xi: ['珠江', 1], Yu: ['珠江', 2], Yong: ['珠江', 2], You: ['珠江', 2], Zuo: ['珠江', 3], Bei: ['珠江', 2], Dong: ['珠江', 2], Liu: ['珠江', 3], Rong: ['珠江', 3],
  Fuchun: ['钱塘江', 2], Jiulong: ['九龙江', 3], Hai: ['海河', 2], Yongding: ['海河', 2], Sanggan: ['海河', 3], Luan: ['滦河', 3], Shandian: ['滦河', 3], Zhang: ['漳河', 3], Yi: ['沂河', 3], Daling: ['大凌河', 3], Hong: ['红河', 2], Da: ['红河', 3],
  Herlen: ['克鲁伦河', 2], Orhon: ['鄂尔浑河', 2], Selenga: ['色楞格河', 2], Ideriyn: ['色楞格河', 3], Ayeyarwady: ['伊洛瓦底江', 2], Nmai: ['伊洛瓦底江', 3], Dong_: ['', 3] }
const WIDE = { 'Amu Darya': 2, Amudarya: 2, Panj: 3, Pamir: 3, 'Syr Darya': 2, Syrdarya: 2, Naryn: 3, Volga: 1, Don: 2, Dnieper: 2, Dnipro: 2, Danube: 2, Donau: 2, Euphrates: 2, Tigris: 2, Nile: 1, 'Al Furat': 2, 'Shatt al Arab': 2, Ural: 3 }
const box = { Yuan: [104, 115], Han: [105, 116], Wu: [103, 110], Min: [101, 120], Dong: [112, 117], Da: [100, 106], Yi: [117, 120], Liu: [108, 111], Dan: [109, 112], Xi: [110, 114], Hai: [116, 118], You: [104, 109], Yong: [107, 110], Gan: [113, 117], Mei: [114, 117], Bei: [111, 114], Yu: [108, 111], Qin: [111, 114] }
const rivers = {}
for (const f of load('ne_10m_rivers_lake_centerlines')) {
  const n = f.properties.name, en = f.properties.name_en, key = RV[n] ? n : null, w = WIDE[n] ?? WIDE[en]
  if (!key && !w) continue
  for (let l of lines(f.geometry)) {
    const b = bbox(l); let name, tier
    if (key) { if (b[0] < 66 || b[0] > 141 || (box[n] && (b[0] < box[n][0] - 1 || b[2] > box[n][1] + 1))) continue; [name, tier] = RV[n] } else { name = '~'; tier = w }
    // 黄河下游历史上多次改道，郑州以下另画（见 geo.ts 的 HUANG_LOWER）
    if (name === '黄河') { const east = l.findIndex(p => p[0] > 113.55); if (east >= 0) { const low = simplify(l.slice(Math.max(0, east - 1)), .008, .05); if (low.length > 1) ((rivers['黄河今下游'] ??= [[], [], []])[0]).push(enc(low)); if (east < 2) continue; l = l.slice(0, east) } }
    const s = simplify(l, .008, .05); if (s.length > 1) ((rivers[name] ??= [[], [], []])[tier - 1]).push(enc(s))
  }
}
// 湖泊：不取水库。from = 成湖的大致年份，之前不画
const LK = { 'Hongze Hu': ['洪泽湖', 1578], 'Weishan Hu': ['微山湖', 1570], 'Tai Hu': ['太湖'], 'Poyang Hu': ['鄱阳湖'], 'Dongting Hu': ['洞庭湖'], 'Qinghai Hu': ['青海湖'], 'Hulun Nuur': ['呼伦湖'], 'Lake Khanka': ['兴凯湖'], 'Nam Co': ['纳木错'], 'Siling Co': ['色林错'], 'Lake Balkhash': ['巴尔喀什湖'], 'Lake Baikal': ['贝加尔湖'], 'Issyk-Kul': ['伊塞克湖'], 'Bosten Hu': ['博斯腾湖'], 'Chao Hu': ['巢湖'], 'Lake Zaysan': ['斋桑泊'], 'Khövsgöl Nuur': ['库苏古尔湖'], 'Uvs Nuur': ['乌布苏湖'] }
const lakes = []
for (const f of load('ne_10m_lakes')) {
  const p = f.properties, r = polys(f.geometry)[0][0], b = bbox(r), hit = LK[p.name], cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, size = Math.max(b[2] - b[0], b[3] - b[1])
  const aral = b[0] > 57 && b[2] < 62 && b[1] > 43 && b[3] < 47.5, near = cx > 73 && cx < 135 && cy > 18 && cy < 54
  if (!hit && !aral && !(near && size > .3 && !/Reservoir/.test(p.featurecla) && p.scalerank <= 7 && !(cx < 100 && cy < 27))) continue
  if (p.name === 'Lake Zaysan') { /* 水库蓄水后的范围，形状仍可用 */ }
  const s = simplify(r, .008, .04); if (s.length > 3) lakes.push({ n: hit?.[0] ?? (aral ? '咸海' : ''), from: hit?.[1], p: enc(s) })
}
// 山脉：在 Natural Earth 的山脉范围里按泊松间距撒点，每点画一座小山。[经, 纬, 大小]
const RG = { 'TIAN SHAN': ['天山', 1.25], 'KUNLUN MOUNTAINS': ['昆仑山', 1.3], HIMALAYAS: ['喜马拉雅山', 1.45], 'KARAKORAM RA.': ['喀喇昆仑山', 1.4], PAMIRS: ['葱岭（帕米尔）', 1.3], 'ALTAY MOUNTAINS': ['阿尔泰山', 1.1], 'QUILIAN MOUNTAINS': ['祁连山', 1.15], 'ALTUN MTS.': ['阿尔金山', 1], 'Yin Mts.': ['阴山', .9], 'Taihang Mts.': ['太行山', .95], 'Lüliang Mts.': ['吕梁山', .85], 'Qinling Mountains': ['秦岭', 1.1], 'Dabie Mts.': ['大别山', .8], 'Nan Ling Mts.': ['南岭', .8], 'Wuyi Mts.': ['武夷山', .85], 'GREATER KHINGAN RANGE': ['大兴安岭', .85], 'Lesser Khingan Range': ['小兴安岭', .75], 'Dalou Mts.': ['大娄山', .85],
  'Hentiyn Mts.': ['肯特山', .85], 'Hangayn Mts.': ['杭爱山', .95], 'Hamgyong Mts.': ['', .8], 'SIKHOTE-ALIN’ RANGE': ['', .75], 'Borohoro Mts.': ['', 1], 'Alataw Mts.': ['', .9], 'Tarbagatay Ra.': ['', .8], 'EASTERN SAYAN MTS.': ['', .9], 'Western Sayan Mts.': ['', .9], 'YABLONOVYY RANGE': ['', .8], 'Tannu-Ola Ra.': ['', .85], 'HINDU KUSH': ['兴都库什山', 1.25], 'Arakan Yoma': ['', .8], 'Naga Hills': ['', .85], 'CHAÎNE ANNAMITIQUE': ['', .8], 'WESTERN GHATS': ['', .8] }
// 范围文件里没有、或太笼统的，按山脊走向手工给点：[名字, 大小, 山脊折线, 半宽(度)]
const RIDGE = [['横断山', 1.25, [[98.6, 31.5], [98.9, 29.5], [98.9, 27.6], [99, 26.2]], .5], ['', 1.2, [[101.6, 31.8], [101.9, 29.6], [102.2, 28.2]], .45], ['', 1.1, [[103.6, 32.9], [103.3, 31.2], [103, 30.4]], .25], ['冈底斯山', 1.25, [[80.6, 32], [82.6, 31.1], [85, 30.4], [88, 30]], .3], ['念青唐古拉山', 1.3, [[89.8, 30], [91.5, 30.6], [93.6, 30.6], [95.5, 30.3]], .28], ['唐古拉山', 1.25, [[89, 33.2], [91.2, 33.2], [93.6, 32.8], [96, 32.5]], .28], ['巴颜喀拉山', 1.15, [[94.5, 35], [97, 34.1], [99.4, 33.7]], .28], ['大巴山', .95, [[106.6, 32.5], [108.6, 32.1], [110.2, 31.6]], .25], ['巫山', .85, [[109.9, 31.2], [109.6, 30.2]], .2], ['雪峰山', .8, [[110.7, 28.5], [110.4, 27.4], [110.1, 26.4]], .25], ['罗霄山', .75, [[114.2, 28.4], [114, 27.2], [114, 26.3]], .2], ['燕山', .85, [[116, 40.6], [117.4, 40.6], [119, 40.4]], .28], ['长白山', .95, [[129.6, 44], [128.4, 42.9], [128, 42], [126.4, 41.6], [124.8, 40.8]], .4], ['贺兰山', .85, [[106, 39.2], [105.8, 38.3]], .1], ['六盘山', .8, [[106.2, 36.2], [106.3, 35.3]], .1], ['台湾山脉', .95, [[121.4, 24.6], [121, 23.5], [120.8, 22.7]], .12], ['泰山', .9, [[117.1, 36.3], [118, 36.2]], .15], ['嵩山', .7, [[113, 34.55]], .1], ['黄山', .75, [[118.2, 30.2]], .15], ['哀牢山', .85, [[100.4, 25], [101.4, 23.9], [102.4, 23]], .15], ['五岭', 0, [], 0], ['五指山', .7, [[109.7, 18.9]], .18], ['乌蒙山', .95, [[104.2, 27.4], [103.6, 26.4]], .25], ['', .8, [[120.6, 28.6], [120.2, 29.2]], .25], ['', .8, [[118.6, 26.4], [118, 25.6]], .3]]
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const mts = [], put = (x, y, s, gap) => { for (const m of mts) if (Math.hypot((m[0] - x) * .8, m[1] - y) < gap * (m[2] + s) / 2) return; mts.push([+x.toFixed(2), +y.toFixed(2), +(s * (.82 + rnd() * .36)).toFixed(2)]) }
for (const [, s, line, w] of RIDGE) for (let i = 0; i < Math.max(1, line.length - 1) && line.length; i++) { const a = line[i], b = line[i + 1] ?? a, n = Math.max(6, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 14)); for (let k = 0; k < n; k++) { const t = k / n; put(a[0] + (b[0] - a[0]) * t + (rnd() - .5) * 2 * w, a[1] + (b[1] - a[1]) * t + (rnd() - .5) * 2 * w, s, .62) } }
const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c } return c }
for (const f of load('ne_10m_geography_regions_polys')) { const hit = RG[f.properties.NAME ?? f.properties.name]; if (!hit) continue; for (const po of polys(f.geometry)) { const b = bbox(po[0]); const area = (b[2] - b[0]) * (b[3] - b[1]); for (let k = 0; k < area * 26; k++) { const x = b[0] + rnd() * (b[2] - b[0]), y = b[1] + rnd() * (b[3] - b[1]); if (inside(po[0], x, y)) put(x, y, hit[1], core([x, y]) ? .78 : 1.1) } } }
mts.sort((a, b) => b[1] - a[1])
const out = JSON.stringify({ land, rivers, lakes, mts: mts.flat() })
fs.writeFileSync(path.join(here, 'geo.json'), out)
console.log((out.length / 1024).toFixed(0) + 'KB', '陆地', JSON.stringify(land).length >> 10, land.length, '河', JSON.stringify(rivers).length >> 10, Object.entries(rivers).map(([k, v]) => k + v.map(a => a.length)).join(' '), '湖', JSON.stringify(lakes).length >> 10, lakes.length, '山', mts.length)

import { graph } from '../../lib/data'
/** 历史年份没有公元 0 年：前1年的下一年就是公元1年。换成连续的天文纪年后才能直接相减。 */
export const astro = (y: number) => y < 0 ? y + 1 : y
export const hist = (a: number) => { const r = Math.round(a); return r <= 0 ? r - 1 : r }
export const span = (a: number, b: number) => Math.round(astro(b) - astro(a))
export const THIS_YEAR = new Date().getFullYear()
/** 公元前一万年以前改说「距今多少万年」，补上公元后的两千年 */
export const fmtY = (y: number) => y < -10000 ? `${Math.round((2000 - y) / 10000)}万年前` : y < 0 ? `前${-y}` : `${y}`
export const fmtYr = (y: number) => y < -10000 ? `约${fmtY(y)}` : y < -2070 && y % 100 === 0 ? `约前${-y}年` : y < 0 ? `公元前${-y}年` : y < 1000 ? `公元${y}年` : `${y}年`
export const fmtRange = (a: number, b: number, approx = false) => (approx ? '约' : '') + (a === b ? `${fmtY(a)}${a < -10000 ? '' : '年'}` : `${fmtY(a)} 至 ${b >= THIS_YEAR ? '今' : fmtY(b)}`)

/** 舆图滑杆的非线性刻度：每个时代占一段，段内按年份线性；史前再拆三段。[起年, 占宽] */
const KEYS: [string, string, [number, number][]][] = [
  ['pre', '史前', [[-1700000, .3], [-10000, .35], [-5000, .55]]], ['xsz', '商周', [[-2070, .9]]], ['cq', '春秋', [[-770, 1]]], ['qh', '秦汉', [[-221, 1.1]]], ['wj', '魏晋', [[220, 1]]], ['st', '隋唐', [[581, 1.1]]], ['ls', '宋', [[960, 1]]],
  ['yu', '元', [[1271, .6]]], ['mi', '明', [[1368, .95]]], ['qi', '清', [[1644, .85]]], ['wq', '晚清', [[1840, .9]]], ['mg', '民国', [[1912, 1]]], ['gh', '今', [[1949, .9]]],
]
const flat = KEYS.flatMap(k => k[2]), total = flat.reduce((s, k) => s + k[1], 0)
const Y = [...flat.map(k => k[0]), THIS_YEAR].map(astro), P = [0]; for (const k of flat) P.push(P[P.length - 1] + k[1] / total)
P[P.length - 1] = 1
const lerpAt = (xs: number[], ys: number[], x: number) => { let i = 1; while (i < xs.length - 1 && xs[i] < x) i++; return ys[i - 1] + (ys[i] - ys[i - 1]) * Math.max(0, Math.min(1, (x - xs[i - 1]) / (xs[i] - xs[i - 1]))) }
export const yearToP = (y: number) => lerpAt(Y, P, astro(y))
/** 史前年代本来就是约数，取整到百年、万年，不给虚假的精确 */
export const pToYear = (p: number) => { const y = hist(lerpAt(P, Y, p)), r = y < -100000 ? 10000 : y < -10000 ? 1000 : y < -2070 ? 100 : 1; return r > 1 ? Math.min(-2071, Math.round(y / r) * r) : y }
export const SEGS = KEYS.map(([id, short, ks]) => ({ id, short, p0: yearToP(ks[0][0]), p1: 0 })).map((s, i, a) => ({ ...s, p1: a[i + 1]?.p0 ?? 1 }))
/** 覆盖这一年的时代（相邻时代可能重叠），按主次排列 */
export const erasAt = (y: number) => {
  const p = yearToP(y), main = SEGS.find(s => p >= s.p0 && p < s.p1) ?? SEGS[SEGS.length - 1]
  return [main.id, ...graph.eras.filter(e => e.id !== main.id && y >= e.start && y <= e.end).map(e => e.id)]
}

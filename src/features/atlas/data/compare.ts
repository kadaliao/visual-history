import { span, THIS_YEAR } from '../time'
/** 一段时间：起年、起点名、止年、止点名。年数全部由 span() 算出，不手填。 */
export type Stretch = [number, string, number, string]
export interface Compare { a: Stretch; b: Stretch; tail: string }
const ALL: Compare[] = [
  { a: [-1600, '商朝建立', -221, '秦统一'], b: [-221, '秦统一', 701, '李白出生'], tail: '秦始皇离李白，比离商汤近得多。' },
  { a: [-3300, '良渚古城兴起', -551, '孔子出生'], b: [-551, '孔子出生', THIS_YEAR, '今天'], tail: '孔子离良渚人，比离我们还远。' },
  { a: [755, '安史之乱爆发', 907, '唐朝灭亡'], b: [618, '唐朝建立', 755, '安史之乱爆发'], tail: '安史之乱不是唐朝的尾声，后面还有一大半。' },
  { a: [-10000, '种下水稻', -2070, '夏朝建立'], b: [-2070, '夏朝建立', THIS_YEAR, '今天'], tail: '农业出现以来的时间，三分之二在朝代之前。' },
  { a: [605, '科举创立', 1905, '科举废除'], b: [-221, '秦统一', 605, '科举创立'], tail: '一种考试，比从秦始皇到它诞生的时间还长命。' },
  { a: [960, '北宋建立', 1279, '南宋灭亡'], b: [618, '唐朝建立', 907, '唐朝灭亡'], tail: '人们常说盛唐弱宋，两宋合起来却比唐朝长。' },
  { a: [1644, '清军入关', 1840, '鸦片战争'], b: [1840, '鸦片战争', THIS_YEAR, '今天'], tail: '林则徐离入关的八旗，比离我们还远。' },
  { a: [-2070, '夏朝建立', -221, '秦统一'], b: [-221, '秦统一', 1368, '明朝建立'], tail: '课本里薄薄的先秦，比从秦到明还长。' },
]
export const COMPARES = ALL.filter(c => span(c.a[0], c.a[2]) > span(c.b[0], c.b[2]))
/** 夏、商和更早的起年都是约数，年数也只说到十年，写「约」 */
export const yearsOf = (s: Stretch): [approx: string, years: number] => { const n = span(s[0], s[2]), rough = [s[0], s[2]].some(y => y <= -1600); return rough ? ['约 ', Math.round(n / 10) * 10] : ['', n] }

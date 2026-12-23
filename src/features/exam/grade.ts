// 判卷：纯函数，不碰界面和存储，可以直接用 node 跑测试。
import type { Question } from '../../lib/types'

/**
 * 答案一律用「原题下标」记录，和界面上打乱后的位置无关，所以换个顺序显示也判得对。
 * single/source：选项下标；multi：选项下标数组；judge：true/false；
 * order：读者排出的顺序，元素是 items 的下标，正确答案就是 [0,1,2…]；
 * match：第 i 个左项连到哪个右项（pairs 下标），没连为 null。
 */
export type Ans = number | boolean | (number | null)[]

/** 由字符串得到稳定的随机源：同一张卷子、同一道题，每次打开都一样。 */
export function rng(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function shuffle<T>(list: readonly T[], rnd: () => number): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const isIdentity = (a: readonly number[]) => a.every((v, i) => v === i)

/** 显示位置 → 原题下标。排序题和连线题保证不会一上来就是正确答案。 */
export function layoutOf(q: Question, seed: string | number): number[] {
  if (q.type === 'judge') return [0, 1]
  const n = q.type === 'order' ? q.items.length : q.type === 'match' ? q.pairs.length : q.options.length
  const rnd = rng(`${seed}/${q.id}`)
  let a = shuffle(range(n), rnd)
  if (q.type === 'order' || q.type === 'match') {
    for (let k = 0; k < 20 && isIdentity(a); k++) a = shuffle(range(n), rnd)
    if (isIdentity(a) && n > 1) a = [...a.slice(1), a[0]]
  }
  return a
}

/** 完全没动笔 */
export function isBlank(q: Question, a: Ans | undefined): boolean {
  if (a === undefined || a === null) return true
  if (q.type === 'multi') return (a as number[]).length === 0
  if (q.type === 'match') return (a as (number | null)[]).every(v => v == null)
  return false
}
/** 可以提交：连线要全部连上，其余动过笔就行 */
export function isComplete(q: Question, a: Ans | undefined): boolean {
  if (isBlank(q, a)) return false
  if (q.type === 'match') return q.pairs.every((_, i) => (a as (number | null)[])[i] != null)
  return true
}
export function grade(q: Question, a: Ans | undefined): boolean {
  if (isBlank(q, a)) return false
  switch (q.type) {
    case 'single': case 'source': return a === q.answer
    case 'judge': return a === q.answer
    case 'multi': { const s = new Set(a as number[]); return s.size === q.answer.length && q.answer.every(v => s.has(v)) }
    case 'order': { const o = a as number[]; return o.length === q.items.length && isIdentity(o) }
    case 'match': { const m = a as (number | null)[]; return m.length === q.pairs.length && m.every((v, i) => v === i) }
  }
}

/** 选择类题目每个选项的批法：圈＝选对，补＝该选没选，抹＝选错 */
export type Mark = 'hit' | 'miss' | 'wrong' | ''
export function markOption(q: Question, a: Ans | undefined, i: number): Mark {
  let ok: boolean, chosen: boolean
  if (q.type === 'multi') { ok = q.answer.includes(i); chosen = Array.isArray(a) && a.includes(i) }
  else if (q.type === 'judge') { ok = (i === 0) === q.answer; chosen = a === (i === 0) }
  else if (q.type === 'single' || q.type === 'source') { ok = i === q.answer; chosen = a === i }
  else return ''
  return ok ? (chosen ? 'hit' : 'miss') : chosen ? 'wrong' : ''
}

const D = '零一二三四五六七八九'
/** 0–99 的中文数字 */
export const cn = (n: number): string => n < 10 ? D[n] : n < 20 ? `十${n % 10 ? D[n % 10] : ''}` : n < 100 ? `${D[Math.floor(n / 10)]}十${n % 10 ? D[n % 10] : ''}` : String(n)

/** 用在量词前：二说成「两」 */
const some = (n: number) => n === 2 ? '两' : cn(n)

/** 先生的短评，说清错在哪一步 */
export function remark(q: Question, a: Ans | undefined): string {
  if (isBlank(q, a)) return '此题空白'
  if (grade(q, a)) return q.level === 3 ? '难题，答得好' : ['中式', '切题', '可取'][q.id.length % 3]
  switch (q.type) {
    case 'judge': return '看反了'
    case 'multi': {
      const s = a as number[], miss = q.answer.filter(v => !s.includes(v)).length, extra = s.filter(v => !q.answer.includes(v)).length
      return [miss && `漏选${some(miss)}项`, extra && `错选${some(extra)}项`].filter(Boolean).join('，')
    }
    case 'order': {
      const bad = (a as number[]).map((v, i) => v === i ? -1 : i).filter(i => i >= 0)
      return bad.length === 2 ? `第${cn(bad[0] + 1)}、第${cn(bad[1] + 1)}颠倒了` : `从第${cn(bad[0] + 1)}位起排错`
    }
    case 'match': {
      const m = a as (number | null)[], none = m.filter(v => v == null).length, bad = m.filter((v, i) => v != null && v !== i).length
      return [bad && `连错${some(bad)}条`, none && `${some(none)}条没连`].filter(Boolean).join('，')
    }
    default: return '再想想'
  }
}

/** 排序：把第 from 位挪到第 to 位 */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const a = [...list]; if (to < 0 || to >= a.length || from === to) return a
  a.splice(to, 0, ...a.splice(from, 1)); return a
}
/** 连线：左 l 连右 r。右项原来连着别人就先断开；再连一次同一对等于取消。 */
export function connect(m: readonly (number | null)[], l: number, r: number): (number | null)[] {
  if (m[l] === r) return m.map((v, i) => i === l ? null : v)
  return m.map((v, i) => i === l ? r : v === r ? null : v)
}

// 从对错推断：哪里薄弱，先补哪座山；以及一道题今天为什么该复习。纯函数。
import type { GNode } from '../../lib/types'

export interface Tally { right: number; total: number }
export interface Result { node: string; right: boolean }
export function tally(rs: Result[], keyOf: (node: string) => string | undefined): Map<string, Tally> {
  const m = new Map<string, Tally>()
  for (const r of rs) { const k = keyOf(r.node); if (!k) continue; const t = m.get(k) ?? { right: 0, total: 0 }; t.total++; if (r.right) t.right++; m.set(k, t) }
  return m
}

export interface Advice { id: string; wrong: number; blocks: string[]; unlearned: boolean }
/**
 * 先补哪几座山。对每个答错的知识点往上游找：
 *   前因里有也答错的，继续追上去；前因没学过（设色几乎为零）的，就停在那里，先学它；
 *   前因都稳，那就是这个知识点自己的问题。
 * 同一座山挡住的后果越多越靠前，最后按依赖深浅排好，从上游补到下游。
 */
export function prescribe(rs: Result[], mastery: Record<string, number>, node: (id: string) => GNode | undefined, limit = 5): Advice[] {
  const t = tally(rs, id => id), wrong = (id: string) => { const x = t.get(id); return x ? x.total - x.right : 0 }
  const weak = (id: string) => { const x = t.get(id); return !!x && x.right / x.total < .6 }
  const out = new Map<string, Advice>()
  const put = (id: string, from: string, unlearned: boolean) => {
    const a = out.get(id) ?? { id, wrong: wrong(id), blocks: [], unlearned }
    if (from !== id && !a.blocks.includes(from)) a.blocks.push(from)
    out.set(id, a)
  }
  const climb = (id: string, origin: string, seen: Set<string>) => {
    if (seen.has(id)) return; seen.add(id)
    const pre = node(id)?.prereqs ?? [], bad = pre.filter(weak)
    const fresh = id === origin ? pre.filter(p => !t.has(p) && (mastery[p] ?? 0) < .05) : []
    if (!bad.length && !fresh.length) return put(id, origin, false)
    fresh.forEach(p => put(p, origin, true)); bad.forEach(p => climb(p, origin, seen))
  }
  for (const id of t.keys()) if (weak(id)) climb(id, id, new Set())
  const inf = (id: string) => node(id)?.influence ?? 0
  return [...out.values()].sort((a, b) => (b.blocks.length + b.wrong) - (a.blocks.length + a.wrong) || inf(b.id) - inf(a.id)).slice(0, limit)
    .sort((a, b) => (node(a.id)?.depth ?? 0) - (node(b.id)?.depth ?? 0))
}

const DAY = 864e5
/** 与 store.ts 的 GAP 保持一致：盒号 → 间隔天数 */
export const GAP = [0, 0, 1, 3, 7, 21]
const ago = (ms: number) => { const d = Math.floor(ms / DAY), h = Math.floor(ms / 36e5); return d >= 1 ? `${d} 天前` : h >= 1 ? `${h} 小时前` : '刚才' }
export function whyToday(a: { box: number; due: number; wrong: number }, now: number): string {
  const last = a.due - GAP[a.box] * DAY, when = ago(now - last)
  if (a.box <= 1) return a.wrong > 1 ? `${when}又答错了，前后错过 ${a.wrong} 次，还没改过来。` : `${when}答错了，还没改过来。`
  const late = Math.floor((now - a.due) / DAY), gap = GAP[a.box]
  return `${when}答对，隔 ${gap} 天该再想一遍${late >= 1 ? `，已经晚了 ${late} 天` : ''}。`
}
export const dueNow = <T extends { box: number; due: number }>(m: Record<string, T>, now: number): [string, T][] =>
  Object.entries(m).filter(([, a]) => a.due <= now).sort((a, b) => a[1].box - b[1].box || a[1].due - b[1].due)

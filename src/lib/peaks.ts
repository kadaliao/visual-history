import { graph } from './data'
// 每个知识点固定对应一张山峰图，全站一致。高山用高峰，矮山用丘陵，相邻的山尽量不同形
const TALL = [1, 5, 7, 10], MID = [2, 6, 8, 9, 10], LOW = [3, 4, 9, 2]
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
const pick = new Map<string, number>()
const done: { x: number; z: number; p: number }[] = []
for (const n of [...graph.nodes].sort((a, b) => a.x - b.x)) {
  const set = n.h > 7 ? TALL : n.h > 4.6 ? MID : LOW, h = hash(n.id)
  // 每个候选离同形的山有多远，取最远的；一样远时按 id 散列
  const near = set.map((p, i) => ({ p, d: Math.min(12, ...done.slice(-24).filter(o => o.p === p).map(o => Math.hypot(o.x - n.x, (o.z - n.z) * .7))), k: (h + i) % set.length }))
  const best = near.sort((a, b) => b.d - a.d || a.k - b.k)[0].p
  pick.set(n.id, best); done.push({ x: n.x, z: n.z, p: best })
}
/** 1–10，对应 public/img/peaks/pNN.webp */
export const peakIndex = (id: string) => pick.get(id) ?? 2
export const peakFile = (id: string) => `peaks/p${String(peakIndex(id)).padStart(2, '0')}.webp`

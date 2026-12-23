import { nodeById } from './data'
// 每个知识点固定对应一张山峰图，全站一致。高山用高峰，矮山用丘陵
const TALL = [1, 5, 10, 1, 5], MID = [2, 6, 8, 9, 10], LOW = [3, 4, 9, 2]
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
/** 1–10，对应 public/img/peaks/pNN.webp */
export const peakIndex = (id: string) => { const h = nodeById.get(id)?.h ?? 5, set = h > 7 ? TALL : h > 4.6 ? MID : LOW; return set[hash(id) % set.length] }
export const peakFile = (id: string) => `peaks/p${String(peakIndex(id)).padStart(2, '0')}.webp`

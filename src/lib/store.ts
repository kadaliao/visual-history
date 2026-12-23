import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { graph } from './data'

export interface Attempt { node: string; right: boolean; n: number; wrong: number; box: number; due: number }
export interface ExamRecord { level: number; score: number; total: number; passed: boolean; at: number }
interface State {
  read: Record<string, number>
  attempts: Record<string, Attempt>
  exams: ExamRecord[]
  rank: number                       // 科举功名 0–6，见 RANKS
  days: string[]                     // 学习过的日期 YYYY-MM-DD（本地时区），用来算连续天数
  flags: Record<string, unknown>     // 各功能自用的小记录，键名以功能名开头，如 'play.chain.best'
  sound: boolean
  markRead: (id: string) => void
  answer: (qid: string, node: string, right: boolean) => void
  addExam: (r: ExamRecord) => void
  setFlag: (k: string, v: unknown) => void
  toggleSound: () => void
  reset: () => void
}
export const RANKS = ['白身', '童生', '秀才', '举人', '贡士', '进士', '状元']
const today = () => new Date().toLocaleDateString('sv')
const studied = (days: string[]) => { const t = today(); return days.at(-1) === t ? days : [...days, t] }
const DAY = 864e5
export const GAP = [0, 0, 1, 3, 7, 21]   // 莱特纳盒：盒号 → 间隔天数
export const useStore = create<State>()(persist((set) => ({
  read: {}, attempts: {}, exams: [], rank: 0, days: [], flags: {}, sound: true,
  markRead: id => set(s => s.read[id] ? s : { read: { ...s.read, [id]: Date.now() }, days: studied(s.days) }),
  answer: (qid, node, right) => set(s => {
    const a = s.attempts[qid] ?? { node, right, n: 0, wrong: 0, box: 1, due: 0 }
    const box = right ? Math.min(5, a.box + 1) : 1
    return { days: studied(s.days), attempts: { ...s.attempts, [qid]: { node, right, n: a.n + 1, wrong: a.wrong + (right ? 0 : 1), box, due: Date.now() + GAP[box] * DAY } } }
  }),
  addExam: r => set(s => ({ exams: [...s.exams, r], rank: r.passed ? Math.max(s.rank, r.level) : s.rank })),
  setFlag: (k, v) => set(s => ({ flags: { ...s.flags, [k]: v } })),
  toggleSound: () => set(s => ({ sound: !s.sound })),
  reset: () => set({ read: {}, attempts: {}, exams: [], rank: 0, days: [], flags: {} }),
}), { name: 'visual-history' }))

type Prog = Pick<State, 'read' | 'attempts'>
/** 设色程度 0–1：读过讲解 0.3，答对该知识点 3 道不同的题补满 0.7。 */
export function masteryMap(s: Prog): Record<string, number> {
  const right: Record<string, number> = {}
  for (const a of Object.values(s.attempts)) if (a.right) right[a.node] = (right[a.node] ?? 0) + 1
  const m: Record<string, number> = {}
  for (const n of graph.nodes) m[n.id] = Math.min(1, (s.read[n.id] ? .3 : 0) + .7 * Math.min(1, (right[n.id] ?? 0) / 3))
  return m
}
export const eraMastery = (m: Record<string, number>, era: string) => { const l = graph.nodes.filter(n => n.era === era); return l.reduce((s, n) => s + m[n.id], 0) / l.length }

// 一张卷子的生命：组卷、作答、存档、交卷。存档放在 store 的 flags 里，键名 exam.*
import { useEffect, useState } from 'react'
import { edgeByKey, graph, loadQuestions, nodeById } from '../../lib/data'
import { chimeDone, chimeWrong } from '../../lib/sound'
import { useStore } from '../../lib/store'
import type { Question } from '../../lib/types'
import { CHAIN, ERA_EXAM, LEVELS, chainQuestion, draw, drawChains, levelPool, riversOf } from './compose'
import { type Ans, cn, grade, rng } from './grade'

export type Slot = 'level' | 'era' | 'drill'
export interface Paper {
  slot: Slot; title: string; key: string   // key 标明是哪一卷：级别、时代、知识点或练习种类
  seed: string; qids: string[]; at: number
  answers: Record<string, Ans>; doubts: string[]; graded: Record<string, boolean>
  used: number; limit: number              // 毫秒；limit 0＝不限时
  need: number; cell: string; cur: number
  done: number; late?: boolean             // late：香尽收卷
  why?: Record<string, string>
}
export interface Who { name: string; from: string; face: string }
export const FACES = ['面白无须', '面黄微须', '身长有须', '不写']

export type Bank = Map<string, Question>
let cache: Promise<Bank> | null = null
/** 全部题目。某个时代的文件读不出来就跳过它，不拖累别的时代。 */
export function useBank(): Bank | null {
  const [b, set] = useState<Bank | null>(null)
  useEffect(() => {
    let on = true
    cache ??= Promise.allSettled(graph.eras.map(e => loadQuestions(e.id))).then(rs => new Map(rs.flatMap(r => r.status === 'fulfilled' ? r.value ?? [] : []).filter(q => q.nodes.every(n => nodeById.has(n))).map(q => [q.id, q])))
    void cache.then(v => on && set(v)); return () => { on = false }
  }, [])
  return b
}
const node = (id: string) => nodeById.get(id)
export const getQ = (bank: Bank, id: string): Question | null => id.startsWith(CHAIN) ? chainQuestion(id, node) : bank.get(id) ?? null
export const eraOf = (q: Question) => node(q.nodes[0])!.era
export const rivers = (q: Question) => riversOf(q, edgeByKey)

const KEY = (s: Slot) => `exam.save.${s}`
export const usePaper = (slot: Slot) => useStore(s => s.flags[KEY(slot)] as Paper | undefined) ?? null
export const readPaper = (slot: Slot) => (useStore.getState().flags[KEY(slot)] as Paper | undefined) ?? null
export const savePaper = (slot: Slot, p: Paper | null) => useStore.getState().setFlag(KEY(slot), p)
export function patch(slot: Slot, f: (p: Paper) => Partial<Paper>) { const p = readPaper(slot); if (p) savePaper(slot, { ...p, ...f(p) }) }
export const useWho = () => useStore(s => s.flags['exam.who'] as Who | undefined) ?? { name: '', from: '', face: FACES[0] }
export const saveWho = (w: Who) => useStore.getState().setFlag('exam.who', w)
export const nameOf = (w: Who) => w.name.trim() || '无名氏'

/** 号舍按《千字文》编号 */
const CELLS = '地黄宇宙洪日月盈昃辰宿列张寒来暑往秋收冬藏'
const newCell = () => `${CELLS[Math.floor(Math.random() * CELLS.length)]}字第${cn(1 + Math.floor(Math.random() * 60))}号`
const blank = (slot: Slot, key: string, title: string, qids: string[], x: Partial<Paper> = {}): Paper => ({
  slot, key, title, qids, seed: Date.now().toString(36), at: Date.now(), answers: {}, doubts: [], graded: {}, used: 0, limit: 0, need: 0, cell: newCell(), cur: 0, done: 0, ...x,
})

export const poolOf = (n: number, bank: Bank) => levelPool(LEVELS[n - 1], [...bank.values()], node)
export function startLevel(n: number, bank: Bank) {
  const lv = LEVELS[n - 1], rnd = rng(`${Date.now()}`)
  const qs = draw(poolOf(n, bank), lv.count - lv.chains, lv.mix, rnd, eraOf).map(q => q.id)
  savePaper('level', blank('level', String(n), lv.name, [...qs, ...drawChains(graph.nodes, lv.chains, lv.chainLen, rnd)], { limit: lv.minutes * 6e4, need: lv.need }))
}
export function startEra(era: string, bank: Bank): boolean {
  const pool = [...bank.values()].filter(q => eraOf(q) === era); if (!pool.length) return false
  // 时代小考按知识点轮流抽，尽量每座山都问到
  const qs = draw(pool, ERA_EXAM.count, ERA_EXAM.mix, rng(`${Date.now()}`), q => q.nodes[0])
  savePaper('era', blank('era', era, `${graph.eras.find(e => e.id === era)?.name}小考`, qs.map(q => q.id), { need: Math.ceil(qs.length * ERA_EXAM.need) })); return true
}
export const startDrill = (key: string, title: string, qids: string[], why?: Record<string, string>) => savePaper('drill', blank('drill', key, title, qids, { why }))

/** 没做过的在前，错的其次，对过的最后；同类里随机 */
export function freshFirst(qs: Question[]): Question[] {
  const at = useStore.getState().attempts, w = (q: Question) => !at[q.id] ? 0 : at[q.id].right ? 2 : 1
  return qs.map(q => [w(q) + Math.random() * .9, q] as const).sort((a, b) => a[0] - b[0]).map(x => x[1])
}
/** 练习卷：当场判一题 */
export function submitOne(p: Paper, q: Question) {
  const right = grade(q, p.answers[q.id])
  useStore.getState().answer(q.id, q.nodes[0], right)
  patch(p.slot, x => ({ graded: { ...x.graded, [q.id]: right } })); return right
}
/** 考试卷：交卷统一批改 */
export function handIn(slot: Slot, bank: Bank, used: number, late = false) {
  const p = readPaper(slot); if (!p || p.done) return
  const s = useStore.getState(), graded: Record<string, boolean> = {}, qids = p.qids.filter(id => getQ(bank, id))
  for (const id of qids) { const q = getQ(bank, id)!; graded[id] = grade(q, p.answers[id]); s.answer(id, q.nodes[0], graded[id]) }
  const score = Object.values(graded).filter(Boolean).length, passed = score >= p.need, at = Date.now()
  if (slot === 'level') s.addExam({ level: +p.key, score, total: qids.length, passed, at })
  if (slot === 'era') { const k = `exam.era.${p.key}`, old = s.flags[k] as { score: number; passed: boolean } | undefined; if (!old || score >= old.score) s.setFlag(k, { score, total: qids.length, passed: passed || !!old?.passed, at }) }
  savePaper(slot, { ...p, qids, graded, used, late, done: at, cur: 0 })
  if (passed) chimeDone(); else chimeWrong()
}
export const scoreOf = (p: Paper) => p.qids.filter(id => p.graded[id]).length

// 推演的纯逻辑：不碰界面、不碰全局数据，图从参数传进来，随机数用种子，所以能整图回放测试。
import type { GEdge, GNode, Graph } from '../../lib/types'

export type Rng = () => number
export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function shuffle<T>(list: readonly T[], r: Rng): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const pick = <T,>(list: readonly T[], r: Rng) => list[Math.floor(r() * list.length)]
export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }

/* ───────── 断流补江 ───────── */

export interface Index { graph: Graph; node: Map<string, GNode>; edge: Map<string, GEdge>; down: Map<string, Set<string>> }
export function indexGraph(graph: Graph): Index {
  const node = new Map(graph.nodes.map(n => [n.id, n]))
  const edge = new Map(graph.edges.map(e => [`${e.from}>${e.to}`, e]))
  const down = new Map<string, Set<string>>()
  const visit = (id: string): Set<string> => {
    const done = down.get(id); if (done) return done
    const s = new Set<string>(); down.set(id, s)
    for (const c of node.get(id)!.children) { s.add(c); for (const k of visit(c)) s.add(k) }
    return s
  }
  graph.nodes.forEach(n => visit(n.id))
  return { graph, node, edge, down }
}

/** 五档水势。连着补通就涨水，断了就退一档。 */
export interface Tier { name: string; nodes: number; holes: number; pool: number; years: boolean }
export const TIERS: Tier[] = [
  { name: '溪', nodes: 4, holes: 1, pool: 4, years: true },
  { name: '涧', nodes: 5, holes: 1, pool: 5, years: true },
  { name: '川', nodes: 5, holes: 2, pool: 6, years: true },
  { name: '河', nodes: 6, holes: 2, pool: 6, years: false },
  { name: '江', nodes: 6, holes: 3, pool: 7, years: false },
]
export interface ChainRound { chain: string[]; holes: number[]; pool: string[] }

/** 候选 c 能不能放进第 i 位：和左右两侧（有几侧算几侧）都要有直接的依赖。 */
export function fits(ix: Index, chain: string[], i: number, c: string) {
  return (i === 0 || ix.edge.has(`${chain[i - 1]}>${c}`)) && (i === chain.length - 1 || ix.edge.has(`${c}>${chain[i + 1]}`))
}
/** 间接也算不得：c 夹在上下游之间、隔几代能连上，玩家会有理由争辩，这种点不拿来当干扰项。 */
export function arguable(ix: Index, chain: string[], i: number, c: string) {
  const prev = chain[i - 1], next = chain[i + 1]
  const near = (a: string, b: string) => ix.edge.has(`${a}>${b}`) || ix.node.get(a)!.children.some(k => ix.edge.has(`${k}>${b}`))
  if (prev && next) return ix.down.get(prev)!.has(c) && ix.down.get(c)!.has(next)
  return prev ? near(prev, c) : near(c, next)
}

function walk(ix: Index, len: number, r: Rng): string[] | null {
  const out = [pick(ix.graph.nodes, r).id]
  while (out.length < len) {
    const cur = ix.node.get(out[out.length - 1])!
    if (!cur.children.length) return null
    // 有说明文字的江段优先，跨时代的再加一点
    const w = cur.children.map(c => (ix.edge.get(`${cur.id}>${c}`)?.why ? 5 : 1) * (ix.node.get(c)!.era !== cur.era ? 1.8 : 1))
    let t = r() * w.reduce((a, b) => a + b, 0), k = 0
    while (k < w.length - 1 && (t -= w[k]) > 0) k++
    out.push(cur.children[k])
  }
  return out
}
export function chainScore(ix: Index, chain: string[]) {
  let s = 0; const eras = new Set(chain.map(id => ix.node.get(id)!.era))
  for (let i = 1; i < chain.length; i++) {
    if (ix.edge.get(`${chain[i - 1]}>${chain[i]}`)?.why) s += 3
    if (ix.node.get(chain[i - 1])!.start === ix.node.get(chain[i])!.start) s -= 1
  }
  return s + Math.min(eras.size, 4) * 1.5
}
/** 缺口互不相邻，这样每个缺口两侧都是已知的山，对错当场就能判。前两档不挖头尾。 */
function holeSets(len: number, count: number): number[][] {
  const out: number[][] = [], lo = count === 1 ? 1 : 0, hi = count === 1 ? len - 2 : len - 1
  const rec = (from: number, cur: number[]) => {
    if (cur.length === count) { if (!(cur.includes(0) && cur.includes(len - 1))) out.push(cur); return }
    for (let i = from; i <= hi; i++) rec(i + 2, [...cur, i])
  }
  rec(lo, []); return out
}
export function decoys(ix: Index, chain: string[], holes: number[], need: number, r: Rng): string[] {
  const used = new Set(chain), eraNo = (id: string) => ix.graph.eras.findIndex(e => e.id === ix.node.get(id)!.era)
  const safe = ix.graph.nodes.filter(n => !used.has(n.id) && !holes.some(i => fits(ix, chain, i, n.id) || arguable(ix, chain, i, n.id)))
  // 每个缺口各排一份名单，再轮流取，免得干扰项都冲着同一个缺口
  const lists = holes.map(i => {
    const a = ix.node.get(chain[i])!, prev = ix.node.get(chain[i - 1]), next = ix.node.get(chain[i + 1])
    return safe.map(n => {
      let s = r() * 2.5
      if ((!prev || n.start >= prev.start) && (!next || n.start <= next.start)) s += 7   // 时间上说得通，这条最要紧
      if (n.era === a.era) s += 3
      if (n.thread === a.thread) s += 2
      if (prev && ix.edge.has(`${prev.id}>${n.id}`)) s += 2.5                              // 只接得上一头，最能考人
      if (next && ix.edge.has(`${n.id}>${next.id}`)) s += 2.5
      return { id: n.id, s: s - 1.5 * Math.min(4, Math.abs(eraNo(n.id) - eraNo(a.id))) }
    }).sort((x, y) => y.s - x.s)
  })
  const out: string[] = []
  for (let k = 0; out.length < need && k < need * 4; k++) {
    const hit = lists[k % lists.length].find(x => !used.has(x.id)); if (!hit) continue
    used.add(hit.id); out.push(hit.id)
  }
  return out
}
/** 每个缺口在候选里只能有一座山放得进去，而且就是原来那座。 */
export function isUnique(ix: Index, round: ChainRound) {
  return round.holes.every(i => { const ok = round.pool.filter(c => fits(ix, round.chain, i, c)); return ok.length === 1 && ok[0] === round.chain[i] })
}
export function makeChain(ix: Index, tier: Tier, r: Rng, avoid: ReadonlySet<string> = new Set()): ChainRound {
  for (let attempt = 0; attempt < 200; attempt++) {
    let best: string[] | null = null, bs = -Infinity
    for (let k = 0; k < 40; k++) {
      const c = walk(ix, tier.nodes, r); if (!c) continue
      const s = chainScore(ix, c) - c.filter(id => avoid.has(id)).length * 2 + r() * 3
      if (s > bs) { bs = s; best = c }
    }
    if (!best) continue
    for (const holes of shuffle(holeSets(tier.nodes, tier.holes), r)) {
      const wrong = decoys(ix, best, holes, tier.pool - holes.length, r)
      const round: ChainRound = { chain: best, holes, pool: shuffle([...holes.map(i => best![i]), ...wrong], r) }
      if (round.pool.length === tier.pool && isUnique(ix, round)) return round
    }
  }
  throw new Error('抽不出合法的因果链')
}
/** 从源头起，水能流到第几座山（含）。shown[i] 为空表示那里还缺着。 */
export function waterReach(shown: (string | null)[]) { const k = shown.findIndex(s => !s); return k < 0 ? shown.length - 1 : k - 1 }

export type Misfit = { kind: 'late' | 'early' | 'no-in' | 'no-out' | 'neither'; from: string[]; to: string[] }
/** 说清一座山为什么接不上：时间倒流、上游不对、下游不对，或两头都不挨。 */
export function misfit(ix: Index, chain: string[], i: number, c: string): Misfit {
  const n = ix.node.get(c)!, prev = chain[i - 1], next = chain[i + 1]
  const inn = !!prev && ix.edge.has(`${prev}>${c}`), out = !!next && ix.edge.has(`${c}>${next}`)
  const from = n.prereqs.slice(0, 2), to = n.children.slice(0, 2)
  if (next && n.start > ix.node.get(next)!.start) return { kind: 'late', from, to }
  if (prev && n.start < ix.node.get(prev)!.start) return { kind: 'early', from, to }
  if (inn) return { kind: 'no-out', from, to }
  if (out) return { kind: 'no-in', from, to }
  return { kind: next ? (prev ? 'neither' : 'no-out') : 'no-in', from, to }
}

/* ───────── 时序排卷 ───────── */

export interface Span { id: string; name: string; note: string; eras: number; gap: number; cards: number }
export const SPANS: Span[] = [
  { id: 'far', name: '千古', note: '从史前到今天，相隔至少六十年', eras: 13, gap: 60, cards: 10 },
  { id: 'mid', name: '数朝', note: '相连的四个时代，相隔至少十年', eras: 4, gap: 10, cards: 9 },
  { id: 'near', name: '一世', note: '相连的两个时代，有时只差三五年', eras: 2, gap: 3, cards: 8 },
]
type Dated = Pick<GNode, 'id' | 'start' | 'end'>
/** 两件事能不能同场：先后分明，不重叠，开头也隔得够远。 */
export const apart = (a: Dated, b: Dated, gap: number) => Math.abs(a.start - b.start) >= gap && (a.end <= b.start || b.end <= a.start)
export function makeDeck(ix: Index, span: Span, r: Rng, avoid: ReadonlySet<string> = new Set()): string[] {
  const eras = ix.graph.eras; let best: GNode[] = []
  for (let t = 0; t < 400 && best.length < span.cards; t++) {
    const e0 = Math.floor(r() * (eras.length - span.eras + 1)), on = new Set(eras.slice(e0, e0 + span.eras).map(e => e.id))
    // 历时越长越容易挡住别人，排在后面再试；刚出过的也往后放
    const list = ix.graph.nodes.filter(n => on.has(n.era)).map(n => ({ n, k: Math.log(2 + n.end - n.start) * .5 + r() * 4 + (avoid.has(n.id) ? 3 : 0) })).sort((a, b) => a.k - b.k)
    const got: GNode[] = []
    for (const { n } of list) if (got.length < span.cards && got.every(g => apart(g, n, span.gap))) got.push(n)
    if (got.length > best.length) best = got
  }
  return shuffle(best.map(n => n.id), r)
}
/** 按年份排好的卷子里，year 该插在第几个空当（0 = 最前）。 */
export function slotFor(years: readonly number[], year: number) { let i = 0; while (i < years.length && years[i] < year) i++; return i }
export const isRightSlot = (years: readonly number[], year: number, slot: number) => slotFor(years, year) === slot

/* ───────── 图鉴与进度 ───────── */

export const unlocked = (nodeMastery: number, era: number) => nodeMastery >= .65 || era >= .5
const dayOf = (t: number) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) }
/** 连续学习天数。今天还没学时，从昨天往前数，不算断。 */
export function streakDays(times: readonly number[], now: number) {
  const days = new Set(times.map(dayOf)); let d = dayOf(now), n = 0
  if (!days.has(d)) d--
  while (days.has(d)) { n++; d-- }
  return n
}

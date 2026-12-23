// 组卷与科场规矩。纯函数，随机源由外面传入。
import type { GEdge, GNode, Question } from '../../lib/types'

export interface Level {
  n: number; name: string; short: string; board: string; place: string
  eras: string[] | null            // null＝全部时代
  scope: string; count: number; mix: [number, number, number]
  chains: number; chainLen: number // 策问：由江山图里的真实因果链组成的排序题
  minutes: number; need: number
  pitch: string; truth: string
}
const ANCIENT = ['pre', 'xsz', 'cq', 'qh', 'wj', 'st', 'ls', 'yu', 'mi', 'qi']
export const LEVELS: Level[] = [
  { n: 1, name: '童生试', short: '县府试', board: '团案', place: '县学考棚', eras: ANCIENT.slice(0, 4), scope: '史前到秦汉', count: 20, mix: [14, 6, 0], chains: 0, chainLen: 0, minutes: 20, need: 12,
    pitch: '只考最早的四个时代，多是基础题。', truth: '真实的县试、府试各考好几场，写八股文和试帖诗，进场还要找人作保。这里只考史事，不用作保。' },
  { n: 2, name: '院试', short: '院试', board: '红案', place: '府城试院', eras: ANCIENT.slice(0, 6), scope: '史前到隋唐五代', count: 25, mix: [9, 14, 2], chains: 0, chainLen: 0, minutes: 25, need: 18,
    pitch: '加进三国到隋唐，要看得懂制度是怎么换代的。', truth: '真实的院试由朝廷派到各省的学政主持，三年里考两次。这里随时能考，落榜当天就能再来。' },
  { n: 3, name: '乡试', short: '乡试', board: '桂榜', place: '省城贡院', eras: ANCIENT, scope: '史前到清前中期', count: 30, mix: [6, 17, 7], chains: 0, chainLen: 0, minutes: 32, need: 22,
    pitch: '整个古代史，一半以上是中等题。', truth: '真实的乡试三年一次，秋天在省城连考三场，前后九天，吃睡都在号舍里。这里半个钟头就考完。' },
  { n: 4, name: '会试', short: '会试', board: '杏榜', place: '京师贡院', eras: null, scope: '全部十三个时代', count: 40, mix: [4, 22, 14], chains: 0, chainLen: 0, minutes: 45, need: 30,
    pitch: '古今全考，难题占三分之一。', truth: '真实的会试在乡试第二年春天，由礼部主持，考生从各省赶到京城。当然也考不到民国和共和国。' },
  { n: 5, name: '殿试', short: '殿试', board: '金榜', place: '保和殿', eras: null, scope: '全部时代，专考跨时代因果', count: 30, mix: [0, 8, 16], chains: 6, chainLen: 4, minutes: 38, need: 24,
    pitch: '先答二十四道因果题，再答六道策问：把隔着几百年的事排成一条因果链。', truth: '真实的殿试只写一篇策论，当天交卷，北宋中期以后一般只排名次、不再淘汰人。这里答不够仍会落榜。' },
  { n: 6, name: '状元', short: '钦点', board: '金榜', place: '太和殿', eras: null, scope: '全部时代，难题过半', count: 50, mix: [0, 14, 26], chains: 10, chainLen: 5, minutes: 55, need: 46,
    pitch: '五十题只许错四道，其中十道策问，每道五环。', truth: '真实科举没有单独的状元考试，状元就是殿试第一名，由皇帝圈定。这一关是另加的。' },
]
/** 考状元之前，整幅江山的设色要到这个程度 */
export const ZHUANGYUAN_MASTERY = .5
export const ERA_EXAM = { count: 12, mix: [4, 5, 3] as [number, number, number], need: .75 }

type Rnd = () => number
const mixUp = <T,>(a: readonly T[], rnd: Rnd): T[] => a.map(x => [rnd(), x] as const).sort((p, q) => p[0] - q[0]).map(p => p[1])

/** 从各时代轮流抽，免得题多的时代占满卷子 */
function roundRobin(pool: Question[], n: number, rnd: Rnd, eraOf: (q: Question) => string): Question[] {
  const by = new Map<string, Question[]>()
  for (const q of mixUp(pool, rnd)) { const e = eraOf(q); if (!by.has(e)) by.set(e, []); by.get(e)!.push(q) }
  const lanes = mixUp([...by.values()], rnd), out: Question[] = []
  for (let i = 0; out.length < n && lanes.some(l => l.length > i); i++) for (const l of lanes) if (l[i] && out.length < n) out.push(l[i])
  return out
}
/** 按难度配比抽题；某一档不够时用相邻难度补足。 */
export function draw(pool: Question[], count: number, mix: [number, number, number], rnd: Rnd, eraOf: (q: Question) => string): Question[] {
  const got: Question[] = [], used = new Set<string>()
  const take = (list: Question[]) => list.forEach(q => { used.add(q.id); got.push(q) })
  mix.forEach((n, i) => take(roundRobin(pool.filter(q => q.level === i + 1), n, rnd, eraOf)))
  const want = mix[2] >= mix[0] ? 3 : 1
  for (const d of [0, 1, 2]) if (got.length < count) take(roundRobin(pool.filter(q => !used.has(q.id) && Math.abs(q.level - want) === d), count - got.length, rnd, eraOf))
  return got.slice(0, count).sort((a, b) => a.level - b.level)
}

/** 考因果的题：涉及两个以上时代为 2，同时代但有依赖为 1，否则 0 */
export function causal(q: Question, node: (id: string) => GNode | undefined): 0 | 1 | 2 {
  const l = q.nodes.map(node).filter(n => n !== undefined)
  if (new Set(l.map(n => n.era)).size > 1) return 2
  return l.some(a => l.some(b => b.prereqs.includes(a.id))) ? 1 : 0
}
export function levelPool(lv: Level, all: Question[], node: (id: string) => GNode | undefined): Question[] {
  const inScope = all.filter(q => { const es = q.nodes.map(node).map(n => n?.era ?? '?'); return !lv.eras || es.every(e => lv.eras!.includes(e)) })
  if (!lv.chains) return inScope
  const need = lv.count - lv.chains, strong = inScope.filter(q => q.level > 1 && causal(q, node) === 2)
  if (strong.length >= need * 1.5) return strong
  const ok = inScope.filter(q => q.level > 1 && causal(q, node) > 0)
  return ok.length >= need ? ok : inScope.filter(q => q.level > 1)
}

/** 策问的题号就是链本身，存档里只留题号也能还原 */
export const CHAIN = 'ce:'
export function chainQuestion(id: string, node: (id: string) => GNode | undefined): Question | null {
  const l = id.slice(CHAIN.length).split('>').map(node)
  if (l.length < 3 || l.some(n => !n)) return null
  const ns = l as GNode[]
  return {
    id, type: 'order', level: 3, nodes: [ns[ns.length - 1].id, ...ns.slice(0, -1).map(n => n.id)], items: ns.map(n => n.title),
    stem: '策问：下面几件事前后相因，前一件不发生，后一件就难以理解。从最早的前因排起，一直排到最后的结果。',
    explain: `这条因果链从「${ns[0].title}」一路流到「${ns[ns.length - 1].title}」，每一环都推着下一环。排错的地方，多半是只记得事件、没想过它从哪里来。逐环的道理写在下面的江河里。`,
  }
}
/** 在江山图里顺着依赖往上走，找几条每一环都换了时代的因果链，终点互不相同 */
export function drawChains(nodes: GNode[], n: number, len: number, rnd: Rnd): string[] {
  const by = new Map(nodes.map(x => [x.id, x])), out: string[] = []
  const climb = (id: string, left: number): string[] | null => {
    if (!left) return [id]
    const me = by.get(id)!
    for (const p of mixUp(me.prereqs, rnd)) { const q = by.get(p)!; if (q.era === me.era || q.start >= me.start) continue; const up = climb(p, left - 1); if (up) return [...up, id] }
    return null
  }
  for (const x of mixUp(nodes, rnd)) { if (out.length >= n) break; const c = climb(x.id, len - 1); if (c) out.push(CHAIN + c.join('>')) }
  return out
}
/** 题目涉及的知识点之间，哪些有依赖边 */
export function riversOf(q: Question, edges: Map<string, GEdge>): GEdge[] {
  const ids = q.id.startsWith(CHAIN) ? q.id.slice(CHAIN.length).split('>') : q.nodes, out: GEdge[] = []
  for (const a of ids) for (const b of ids) { const e = edges.get(`${a}>${b}`); if (e) out.push(e) }
  return out
}

/** 名次。卷面对了多少就排在哪里，满分为案首／解元／会元。 */
export function placeOf(lv: Level, score: number, cn: (n: number) => string = String): string {
  const slack = lv.count - lv.need, lost = lv.count - score, pos = 1 + Math.round(lost / Math.max(1, slack) * 48)
  if (lv.n === 6) return '一甲第一名，状元及第'
  if (lv.n === 5) return lost === 0 ? '一甲第二名，榜眼' : lost === 1 ? '一甲第三名，探花' : lost <= 3 ? `二甲第${cn(lost - 1)}名，进士出身` : `三甲第${cn((lost - 3) * 7)}名，同进士出身`
  if (pos === 1) return ['', '案首，县府试第一', '案首，院试第一', '解元，乡试第一', '会元，会试第一'][lv.n]
  return `第${cn(pos)}名`
}
export const ringSeat = (lv: Level, score: number) => 1 + Math.round((lv.count - score) / Math.max(1, lv.count - lv.need) * 48)

import raw from '../data/graph.json'
import type { EraContent, GEdge, GNode, Graph, Question, Relic, Thread } from './types'
import relicsRaw from '../data/relics.json'

export const graph = raw as unknown as Graph
export const nodeById = new Map<string, GNode>(graph.nodes.map(n => [n.id, n]))
export const eraById = new Map(graph.eras.map(e => [e.id, e]))
export const edgeKey = (from: string, to: string) => `${from}>${to}`
export const edgeByKey = new Map<string, GEdge>(graph.edges.map(e => [edgeKey(e.from, e.to), e]))
export const relics = relicsRaw as Relic[]
export const nodesOfEra = (id: string) => graph.nodes.filter(n => n.era === id)

/** 主题的矿物色。界面里代表主题的颜色只用这一套。 */
export const THREAD_COLOR: Record<Thread, string> = {
  gov: '#1e4e8c', war: '#b5352a', link: '#a87412', eco: '#2f7f66', tech: '#9a5426', idea: '#7a3b5e',
}

/** 从 id 出发按代数展开：Map<节点, 距离>，不含自己。dir='up' 溯源，'down' 顺流。 */
export function trace(id: string, dir: 'up' | 'down', maxGen = Infinity): Map<string, number> {
  const out = new Map<string, number>(); let layer = [id]
  for (let g = 1; layer.length && g <= maxGen; g++) {
    const next: string[] = []
    for (const k of layer) for (const p of dir === 'up' ? nodeById.get(k)!.prereqs : nodeById.get(k)!.children)
      if (p !== id && !out.has(p)) { out.set(p, g); next.push(p) }
    layer = next
  }
  return out
}
/** 学会 target 之前要走的路：所有前因按依赖顺序排好，最后是 target 自己。 */
export function studyPath(target: string, skip: (id: string) => boolean = () => false): GNode[] {
  const need = new Set([...trace(target, 'up').keys()].filter(k => !skip(k))); need.add(target)
  return graph.nodes.filter(n => need.has(n.id)).sort((a, b) => a.depth - b.depth || a.start - b.start)
}
export const fmtYear = (y: number) => y <= -10000 ? `约${Math.round(-y / 10000)}万年前` : y < 0 ? `前${-y}` : `${y}`
export const fmtSpan = (n: { start: number; end: number }) =>
  n.start === n.end ? `${fmtYear(n.start)}年` : `${fmtYear(n.start)}${n.start <= -10000 ? '' : '年'} 至 ${fmtYear(n.end)}${n.end <= -10000 ? '' : '年'}`

const contentMods = import.meta.glob<{ default: EraContent }>('../../data/content/*.json')
const questionMods = import.meta.glob<{ default: Question[] }>('../../data/questions/*.json')
const cc = new Map<string, Promise<EraContent | null>>(), qc = new Map<string, Promise<Question[]>>()
export function loadContent(era: string) {
  if (!cc.has(era)) cc.set(era, contentMods[`../../data/content/${era}.json`]?.().then(m => m.default) ?? Promise.resolve(null))
  return cc.get(era)!
}
export function loadQuestions(era: string) {
  if (!qc.has(era)) qc.set(era, questionMods[`../../data/questions/${era}.json`]?.().then(m => m.default) ?? Promise.resolve([]))
  return qc.get(era)!
}
export const loadAllQuestions = () => Promise.all(graph.eras.map(e => loadQuestions(e.id))).then(a => a.flat())
/** 图片路径。图片可能缺失，用 <Img> 组件兜底。 */
export const img = (p: string) => `${import.meta.env.BASE_URL}img/${p}`

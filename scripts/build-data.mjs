// data/outline.txt + data/content/*.json → src/data/graph.json（轻量，首屏加载）
import { writeFileSync, mkdirSync } from 'node:fs'
import { parseOutline, readJson, ROOT, THREADS } from './outline.mjs'
const { eras, nodes } = parseOutline()
const byId = new Map(nodes.map(n => [n.id, n]))
const kids = new Map(nodes.map(n => [n.id, []]))
nodes.forEach(n => n.prereqs.forEach(p => kids.get(p).push(n.id)))
const reach = (id, next) => { const s = new Set(), q = [id]; while (q.length) for (const k of next(q.pop())) if (!s.has(k)) { s.add(k); q.push(k) } return s }
const depth = new Map()
const dep = id => { if (!depth.has(id)) { const p = byId.get(id).prereqs; depth.set(id, p.length ? 1 + Math.max(...p.map(dep)) : 0) } return depth.get(id) }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const LANE = { gov: -11, war: -6.6, link: -2.2, eco: 2.2, tech: 6.6, idea: 11 }
let x = 0
for (const e of eras) {
  const list = nodes.filter(n => n.era === e.id).sort((a, b) => a.start - b.start)
  e.x0 = x
  list.forEach((n, i) => {
    n.children = kids.get(n.id); n.depth = dep(n.id)
    n.influence = reach(n.id, k => kids.get(k)).size
    n.ancestors = reach(n.id, k => byId.get(k).prereqs).size
    // 山高：被多少后世知识依赖（开方压缩）+ 重要度
    n.h = +(2.2 + n.weight * 0.9 + Math.sqrt(n.influence) * 0.16 + n.children.length * 0.18).toFixed(2)
    n.r = +(1.1 + n.h * 0.24).toFixed(2)
    n.x = x + 3 + i * 2.0 + (rnd() - .5) * 1.2
    n.z = LANE[n.thread] + (rnd() - .5) * 3
  })
  x += 6 + list.length * 2.0
  e.x1 = x; e.count = list.length
}
for (let it = 0; it < 260; it++) for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
  const a = nodes[i], b = nodes[j], dx = b.x - a.x, dz = (b.z - a.z) * 1.15, d = Math.hypot(dx, dz) || .01, m = (a.r + b.r) * 0.98
  if (d < m) { const f = (m - d) / d * .25; a.x -= dx * f; b.x += dx * f; a.z -= dz * f; b.z += dz * f }
  if (it === 259 && i === 0) { /* 稳定 */ }
}
nodes.forEach(n => { n.x = +n.x.toFixed(2); n.z = +Math.max(-14, Math.min(14, n.z)).toFixed(2) })
const edges = []
for (const e of eras) {
  const c = readJson(`${ROOT}data/content/${e.id}.json`)
  for (const n of nodes.filter(n => n.era === e.id)) {
    const k = c?.nodes?.[n.id]
    n.gist = k?.gist ?? ''
    for (const p of n.prereqs) edges.push({ from: p, to: n.id, why: k?.links?.[p] ?? '' })
  }
}
mkdirSync(ROOT + 'src/data', { recursive: true })
writeFileSync(ROOT + 'src/data/graph.json', JSON.stringify({ threads: THREADS, eras, nodes, edges, width: x }))
console.log(`graph: ${eras.length} 时代 ${nodes.length} 知识点 ${edges.length} 依赖，最深 ${Math.max(...depth.values())} 层，缺连线说明 ${edges.filter(e => !e.why).length}`)

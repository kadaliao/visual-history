// 用法：node scripts/validate.mjs [时代代号…]   不带参数时检查全部
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { parseOutline, readJson, ROOT, THREADS } from './outline.mjs'
const { eras, nodes } = parseOutline(); const byId = new Map(nodes.map(n => [n.id, n]))
const voice = readJson(`${ROOT}src/data/voice.json`) ?? {}
const only = process.argv.slice(2); const errs = [], warns = []
const E = (w, m) => errs.push(`✗ ${w}：${m}`), W = (w, m) => warns.push(`! ${w}：${m}`)
const len = s => [...(s ?? '')].length
// 结构
if (byId.size !== nodes.length) E('outline', 'id 重复')
for (const n of nodes) {
  if (!THREADS[n.thread]) E(n.id, `未知主题 ${n.thread}`)
  if (!(n.start <= n.end)) E(n.id, '起止年份颠倒')
  for (const p of n.prereqs) { const q = byId.get(p); if (!q) E(n.id, `前置不存在 ${p}`); else if (q.start > n.start) E(n.id, `前置 ${p}（${q.start}）晚于自己（${n.start}）`) }
}
const st = new Map(); const visit = (id, path) => { if (st.get(id) === 2) return; if (st.get(id) === 1) return E(id, '依赖成环 ' + path.join('→')); st.set(id, 1); byId.get(id)?.prereqs.forEach(p => visit(p, [...path, p])); st.set(id, 2) }
nodes.forEach(n => visit(n.id, [n.id]))
// 内容
const qids = new Set(); let qTotal = 0
const strays = s => /[\u0000-\u0008\ufffd]|\*\*|^#|TODO|待补/.test(s)
for (const e of eras) {
  if (only.length && !only.includes(e.id)) continue
  const c = readJson(`${ROOT}data/content/${e.id}.json`)
  if (!c) { E(e.id, '缺 content 文件') } else {
    if (len(c.intro) < 150) E(e.id, 'intro 少于 150 字')
    if ((c.dilemmas ?? []).length < 2) E(e.id, 'dilemmas 少于 2 个')
    for (const d of c.dilemmas ?? []) {
      if (!byId.has(d.node)) E(e.id, `dilemma 的 node 不存在 ${d.node}`)
      if (!(d.options?.length >= 3)) E(e.id, `dilemma「${d.title}」选项少于 3`)
      if (d.options?.filter(o => o.real).length !== 1) E(e.id, `dilemma「${d.title}」必须恰好一个 real`)
      for (const k of ['title', 'role', 'setup']) if (!d[k]) E(e.id, `dilemma 缺 ${k}`)
      if (d.options?.some(o => !o.text || !o.outcome)) E(e.id, `dilemma「${d.title}」选项缺 text/outcome`)
    }
    for (const n of nodes.filter(n => n.era === e.id)) {
      const k = c.nodes?.[n.id]; if (!k) { E(n.id, '缺内容'); continue }
      if (len(k.gist) < 12 || len(k.gist) > 48) E(n.id, `gist 应为 12–48 字，现 ${len(k.gist)}`)
      if (len(k.hook) < 30) E(n.id, 'hook 少于 30 字')
      const body = (k.body ?? []).reduce((s, b) => s + len(b.p), 0)
      if (!(k.body?.length >= 2)) E(n.id, 'body 少于 2 节'); if (body < 300) E(n.id, `正文只有 ${body} 字，少于 300`)
      if (k.body?.some(b => !b.h || !b.p)) E(n.id, 'body 每节要有 h 和 p')
      for (const p of n.prereqs) if (len(k.links?.[p]) < 15) E(n.id, `links.${p} 缺少或太短`)
      for (const p of Object.keys(k.links ?? {})) if (!n.prereqs.includes(p)) E(n.id, `links 里多出 ${p}`)
      if (!k.facts?.time || !k.facts?.place || !Array.isArray(k.facts?.people)) E(n.id, 'facts 缺 time/place/people')
      for (const p of k.places ?? []) if (!(p.name && p.lon >= -20 && p.lon <= 180 && p.lat >= -40 && p.lat <= 75)) E(n.id, `places 坐标异常 ${JSON.stringify(p)}`)
      if (k.source && !(k.source.text && k.source.from && k.source.plain)) E(n.id, 'source 要有 text/from/plain')
      if (!k.myth?.wrong || !k.myth?.right) E(n.id, '缺 myth')
      if (len(k.aside) < 30) E(n.id, 'aside 少于 30 字')
      if (!(k.terms?.length >= 1)) W(n.id, '没有 terms')
      if (strays(JSON.stringify(k))) E(n.id, '含占位符、Markdown 记号或坏字符')
    }
    for (const id of Object.keys(c.nodes ?? {})) if (byId.get(id)?.era !== e.id) E(e.id, `多出的知识点 ${id}`)
  }
  // 讲解录音：每段都要有文件，且录的就是现在这版文字（指纹前 6 位是文字的 sha1，后面是第几遍）
  if (c && Object.keys(voice).length) for (const [id, k] of Object.entries(c.nodes ?? {})) {
    const say = { hook: k.hook, ...Object.fromEntries((k.body ?? []).map((b, i) => ['b' + i, `${b.h}。${b.p}`])), ...(k.memo ? { memo: k.memo } : {}) }
    if (!voice[id]) { W(id, '还没有讲解录音，页面上不显示「听讲解」'); continue }
    for (const [key, text] of Object.entries(say)) {
      if (!existsSync(`${ROOT}public/voice/${id}/${key}.m4a`)) E(id, `缺录音文件 ${key}`)
      else if (voice[id][key]?.slice(0, 6) !== createHash('sha1').update(text).digest('hex').slice(0, 6)) E(id, `${key} 的文字改过，录音要重录`)
    }
  }
  const Q = readJson(`${ROOT}data/questions/${e.id}.json`)
  if (!Q) { E(e.id, '缺 questions 文件'); continue }
  qTotal += Q.length; const per = {}, types = {}, pos = [0, 0, 0, 0]; let longest = 0, singles = 0
  for (const q of Q) {
    const w = q.id ?? JSON.stringify(q).slice(0, 40)
    if (qids.has(q.id)) E(w, '题号重复'); qids.add(q.id)
    if (!q.id?.startsWith(e.id + '-q')) E(w, `题号应以 ${e.id}-q 开头`)
    if (!q.nodes?.length || q.nodes.some(n => !byId.has(n))) E(w, 'nodes 无效'); else per[q.nodes[0]] = (per[q.nodes[0]] ?? 0) + 1
    if (![1, 2, 3].includes(q.level)) E(w, 'level 应为 1–3')
    if (len(q.stem) < 6) E(w, '题干太短'); if (len(q.explain) < 40) E(w, `解析少于 40 字`)
    types[q.type] = (types[q.type] ?? 0) + 1
    if (strays(JSON.stringify(q))) E(w, '含占位符或 Markdown 记号')
    if (/(?:选项|故选|答案[是为])\s*[A-D]|[（(][A-D][)）]|[A-D]\s*(?:项|选项)/.test(q.explain ?? '')) E(w, '解析里不要写 A/B/C/D，界面会打乱选项')
    if (q.type === 'single' || q.type === 'source') {
      if (q.options?.length !== 4 || !(q.answer >= 0 && q.answer < 4)) E(w, '需要 4 个选项和 0–3 的 answer')
      else { pos[q.answer]++; singles++; const L = q.options.map(len); if (L[q.answer] === Math.max(...L) && L.filter(x => x === L[q.answer]).length === 1) longest++ }
      if (new Set(q.options).size !== q.options?.length) E(w, '选项重复')
      if (q.type === 'source' && !(q.passage?.text && q.passage?.from)) E(w, '史料题要有 passage.text/from')
    } else if (q.type === 'multi') {
      if (!(q.options?.length >= 4) || !Array.isArray(q.answer) || q.answer.length < 2 || q.answer.length > q.options.length || new Set(q.answer).size !== q.answer.length || q.answer.some(a => !(a >= 0 && a < q.options.length))) E(w, '多选题答案无效')
    } else if (q.type === 'judge') { if (typeof q.answer !== 'boolean') E(w, '判断题 answer 应为 true/false') }
    else if (q.type === 'order') { if (!(q.items?.length >= 3 && q.items.length <= 6)) E(w, '排序题 items 3–6 个，按正确顺序写') }
    else if (q.type === 'match') { if (!(q.pairs?.length >= 3 && q.pairs.length <= 5) || q.pairs.some(p => p.length !== 2) || new Set(q.pairs.map(p => p[1])).size !== q.pairs.length) E(w, '连线题 pairs 3–5 对且右侧不重复') }
    else E(w, `未知题型 ${q.type}`)
  }
  for (const n of nodes.filter(n => n.era === e.id)) if (!((per[n.id] ?? 0) >= 3)) E(n.id, `题目只有 ${per[n.id] ?? 0} 道，至少 3 道（按 nodes[0] 计）`)
  if (singles && longest / singles > .45) E(e.id, `正确项是最长选项的比例 ${(longest / singles * 100).toFixed(0)}%，高于 45%，会被猜中`)
  if (singles > 12 && Math.max(...pos) / singles > .4) W(e.id, `答案位置偏斜 ${pos}`)
  for (const t of ['single', 'multi', 'judge', 'order', 'match', 'source']) if (!types[t]) E(e.id, `没有 ${t} 题型`)
  console.log(`${e.name}：${Q.length} 题 ${JSON.stringify(types)}`)
}
warns.forEach(w => console.log(w)); errs.slice(0, 80).forEach(w => console.log(w))
console.log(errs.length ? `\n${errs.length} 个错误，${warns.length} 个提醒` : `\n通过。题目 ${qTotal}，提醒 ${warns.length}`); process.exit(errs.length ? 1 : 0)

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { graph, loadContent, THREAD_COLOR } from '../../lib/data'
import { href } from '../../lib/router'
import type { GNode } from '../../lib/types'
import { useMastery } from '../../ui/useMastery'
import { Chart, hitKey, NODES_BY_TIME, overlap, type Hit } from './chart'
import { COMPARES, yearsOf } from './data/compare'
import { PEOPLE, type Person } from './data/people'
import { POLITIES, YARDSTICKS } from './data/polities'
import { WORLD } from './data/world'
import { fmtRange, fmtY, fmtYr, span, THIS_YEAR } from './time'
import './chronicle.css'

/** 换算成熟悉的长度：挑最接近的一把尺，再给两个参照 */
function versus(years: number, skip = '') {
  const l = YARDSTICKS.filter(y => y[0] !== skip && (years < 480 || /唐|明|清/.test(y[0]))).map(([name, a, b]) => ({ name, n: span(a, b) })).map(y => ({ ...y, r: years / y.n })).filter(y => y.r > .28 && y.r < 60).sort((a, b) => Math.abs(Math.log(a.r)) - Math.abs(Math.log(b.r)))
  return l.slice(0, 3).map(({ name, n, r }) => ({ name, n, text: Math.abs(r - 1) < .04 ? `和${name}差不多长` : r >= 1.5 ? `相当于${+r.toFixed(1)}个${name}` : r > 1 ? `比${name}长 ${years - n} 年` : `比${name}短 ${n - years} 年` }))
}
const rulers = (y: number) => [...new Set(POLITIES.filter(p => y >= p.from && y < p.to).sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0)).map(p => p.name))].slice(0, 4).join('、')

export default function Chronicle() {
  const mastery = useMastery(), cv = useRef<HTMLCanvasElement>(null), chart = useRef<Chart | null>(null)
  const [sel, setSel] = useState<Hit | null>(null), [cmp, setCmp] = useState(0), [cmpOn, setCmpOn] = useState(true)
  const [tool, setTool] = useState(false), [m, setM] = useState<[number, number] | null>(null)
  const [world, setWorld] = useState(true), [people, setPeople] = useState(true)
  const c = COMPARES[cmp % COMPARES.length], [qa, la] = yearsOf(c.a), [qb, lb] = yearsOf(c.b)

  const pick = useCallback((h: Hit | null, reveal = false) => { setSel(h); if (h && reveal) chart.current?.reveal(h) }, [])
  useEffect(() => {
    const ch = chart.current = new Chart(cv.current!); if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__chart = ch
    ch.onHit = h => setSel(h); ch.onMeasure = (a, b) => { setCmpOn(false); setTool(true); setM(a <= b ? [a, b] : [b, a]) }
    return () => { ch.destroy(); chart.current = null }
  }, [])
  useEffect(() => { const ch = chart.current!; ch.mastery = mastery; ch.sel = sel; ch.layout(); ch.kick() }, [mastery, sel])
  useEffect(() => {
    const ch = chart.current!; ch.showWorld = world; ch.showPeople = people; ch.measuring = tool
    ch.marks = m && tool ? [{ from: m[0], to: m[1], text: `${span(...m)} 年`, main: true }] : cmpOn ? [{ from: c.a[0], to: c.a[2], text: `${qa}${la} 年`, main: true }, { from: c.b[0], to: c.b[2], text: `${qb}${lb} 年`, main: false }] : []
    ch.layout(); ch.kick()
  }, [world, people, tool, m, cmpOn, c, qa, la, qb, lb])
  const showCmp = (i: number) => { setCmp(i); setCmpOn(true); setTool(false); setM(null); setSel(null); const k = COMPARES[i % COMPARES.length]; chart.current!.fit(Math.min(k.a[0], k.b[0]), Math.max(k.a[2], k.b[2]), 1000) }

  const key = (e: React.KeyboardEvent) => {
    const ch = chart.current!, i = sel?.kind === 'node' ? NODES_BY_TIME.indexOf(sel.n) : -1
    const near = () => { const y = ch.yearAt(ch.W / 2); return NODES_BY_TIME.findIndex(n => n.start >= y) }
    const step = (d: number) => { const j = i < 0 ? near() : i + d, n = NODES_BY_TIME[Math.max(0, Math.min(NODES_BY_TIME.length - 1, j))]; if (n) pick({ kind: 'node', n }, true) }
    const map: Record<string, () => void> = { ArrowLeft: () => ch.pan(110), ArrowRight: () => ch.pan(-110), ArrowUp: () => ch.zoomBy(1.5), ArrowDown: () => ch.zoomBy(1 / 1.5), '+': () => ch.zoomBy(1.5), '=': () => ch.zoomBy(1.5), '-': () => ch.zoomBy(1 / 1.5), Home: () => ch.fit(-10000, -6000), End: () => ch.fit(1840, THIS_YEAR), ',': () => step(-1), '.': () => step(1), '，': () => step(-1), '。': () => step(1), Escape: () => setSel(null), Enter: () => { if (sel?.kind === 'node') location.hash = href('node/' + sel.n.id) } }
    if (map[e.key]) { e.preventDefault(); map[e.key]() }
  }
  const VIEWS: [string, () => void][] = [['一万年', () => chart.current!.goto(0, 0, 900)], ['历代', () => chart.current!.fit(-2100, THIS_YEAR)], ['百年', () => { const ch = chart.current!; ch.goto(sel?.kind === 'node' ? sel.n.start : ch.center, ch.W / 190) }], ['单年', () => { const ch = chart.current!; ch.goto(sel?.kind === 'node' ? sel.n.start : ch.center, ch.W / 17) }]]

  return <section className="chron" aria-label="年表">
    <header className="chron-head">
      <h1>年表</h1>
      <div className="chron-say">{tool ? <Measure m={m} set={v => { setM(v); chart.current!.fit(v[0], v[1]) }} />
        : <p aria-live="polite">从{c.a[1]}到{c.a[3]}，{qa}<b>{la}</b> 年；从{c.b[1]}到{c.b[3]}，{qb}<b className="k">{lb}</b> 年。<span>{c.tail}</span> <button onClick={() => showCmp(cmpOn ? cmp + 1 : cmp)}>{cmpOn ? '换一组' : '画到图上'}</button></p>}</div>
      <div className="chron-ctl">
        <div role="group" aria-label="缩放">{VIEWS.map(([t, f]) => <button key={t} onClick={f}>{t}</button>)}</div>
        <div role="group" aria-label="工具和图层"><button aria-pressed={tool} onClick={() => { setTool(!tool); setM(null); setCmpOn(tool ? cmpOn : false) }}>量尺</button><button aria-pressed={people} onClick={() => { setPeople(!people); if (sel?.kind === 'person') setSel(null) }}>人物</button><button aria-pressed={world} onClick={() => { setWorld(!world); if (sel?.kind === 'world') setSel(null) }}>世界</button></div>
      </div>
    </header>
    <div className="chron-stage">
      <canvas ref={cv} tabIndex={0} role="application" aria-label="按比例铺开的年表。左右键移动，上下键缩放，逗号和句号跳到前一个、后一个知识点，回车读讲解。" onKeyDown={key} />
      <p className="chron-keys" aria-hidden="true">← → 移动　↑ ↓ 缩放　，。 前后知识点　回车 读讲解</p>
      {sel && <aside className="chron-card" key={hitKey(sel)} aria-live="polite"><button className="x" onClick={() => setSel(null)}>收起</button><Card h={sel} pick={pick} /></aside>}
    </div>
  </section>
}

function Measure({ m, set }: { m: [number, number] | null; set: (v: [number, number]) => void }) {
  const [a, setA] = useState('-221'), [b, setB] = useState('1912')
  useEffect(() => { if (m) { setA(String(m[0])); setB(String(m[1])) } }, [m])
  const go = (e: React.FormEvent) => { e.preventDefault(); const x = Math.trunc(+a), y = Math.trunc(+b); if (!x || !y || x === y) return; const lim = (v: number) => Math.max(-10000, Math.min(THIS_YEAR, v)); set([lim(Math.min(x, y)), lim(Math.max(x, y))]) }
  const n = m ? span(...m) : 0
  return <form className="chron-measure" onSubmit={go}>
    <p>{m && n > 0 ? <>{fmtYr(m[0])}到{fmtYr(m[1])}，<b>{n}</b> 年。<span>{versus(n).map(v => v.text).join('，')}。</span></> : '在图上按住拖一段，或者直接填两个年份，公元前写负数。'}</p>
    <label>从 <input inputMode="text" value={a} onChange={e => setA(e.target.value)} aria-label="起始年份，公元前写负数" /></label><label>到 <input inputMode="text" value={b} onChange={e => setB(e.target.value)} aria-label="结束年份，公元前写负数" /></label><button>量一量</button></form>
}

function Card({ h, pick }: { h: Hit; pick: (h: Hit | null, reveal?: boolean) => void }) {
  if (h.kind === 'node') return <NodeCard n={h.n} />
  if (h.kind === 'person') return <PersonCard p={h.p} pick={pick} />
  if (h.kind === 'polity') { const same = POLITIES.filter(p => p.name === h.p.name && p.from <= h.p.to && p.to >= h.p.from), a = Math.min(...same.map(p => p.from)), b = Math.max(...same.map(p => p.to)), n = span(a, Math.min(b, THIS_YEAR)), note = same.find(p => p.note)?.note; return <><h2>{h.p.name}</h2><small>{fmtRange(a, b, h.p.approx)}，{h.p.approx && '约'}{n} 年</small>{note && <p>{note}</p>}<p>{versus(n, h.p.name + '朝').slice(0, 2).map(v => v.text).join('，')}。</p></> }
  const w = h.w, near = graph.nodes.filter(n => n.start <= w.to + 15 && n.end >= w.from - 15 && n.start > w.from - 60).sort((x, y) => y.weight - x.weight || Math.abs(x.start - w.from) - Math.abs(y.start - w.from)).slice(0, 3), r = rulers(w.from)
  return <><h2>{w.name}</h2><small>{fmtRange(w.from, w.to, w.approx)}</small><p>{w.note}</p>{(r || near.length > 0) && <p>同一时候的中国：{r || '还没有王朝'}。</p>}<Links l={near} pick={pick} /></>
}
const Links = ({ l, pick }: { l: GNode[]; pick: (h: Hit, r?: boolean) => void }) => l.length ? <ul className="chron-links">{l.map(n => <li key={n.id}><button style={{ '--c': THREAD_COLOR[n.thread] } as React.CSSProperties} onClick={() => pick({ kind: 'node', n }, true)}>{n.title}</button> <small>{fmtY(n.start)}</small></li>)}</ul> : null

function NodeCard({ n }: { n: GNode }) {
  const [gist, setGist] = useState(n.gist)
  useEffect(() => { let on = true; void loadContent(n.era).then(c => { const g = c?.nodes?.[n.id]?.gist; if (on && g) setGist(g) }).catch(() => {}); return () => { on = false } }, [n])
  const len = span(n.start, n.end)
  return <><h2>{n.title}</h2><small style={{ color: THREAD_COLOR[n.thread] }}>{graph.threads[n.thread]}</small> <small>{fmtRange(n.start, n.end)}{len > 0 && n.start > -10000 ? `，${len} 年` : ''}</small>{gist && <p>{gist}</p>}<div className="chron-acts"><a className="btn" href={href('node/' + n.id)}>读讲解</a><a className="btn ghost" href={href('atlas?node=' + n.id)}>看舆图</a><a className="btn ghost" href={href('?focus=' + n.id)}>溯源</a></div></>
}
function PersonCard({ p, pick }: { p: Person; pick: (h: Hit | null, r?: boolean) => void }) {
  const mates = useMemo(() => PEOPLE.filter(q => q !== p && q.b <= p.d && q.d >= p.b).map(q => ({ q, n: overlap(p, q) })).sort((a, b) => b.n - a.n), [p]), out = WORLD.filter(w => w.from <= p.d && w.to >= p.b).sort((a, b) => b.w - a.w).slice(0, 2)
  return <><h2>{p.name}</h2><small>{p.ab ? '约' : ''}{fmtY(p.b)} 至 {p.ad ? '约' : ''}{fmtY(p.d)}，{p.role}</small>{p.note && <p>{p.note}</p>}
    <p>{mates.length ? `图上有 ${mates.length} 人和${p.name}同时在世：` : `图上没有人和${p.name}同时在世。`}</p>
    {mates.length > 0 && <ul className="chron-mates">{mates.map(({ q, n }) => <li key={q.name}><button onClick={() => pick({ kind: 'person', p: q }, true)}>{q.name}<small>{n ? `共 ${n} 年` : '擦肩'}</small></button></li>)}</ul>}
    {out.length > 0 && <p className="dim">这一生里，外面的世界：{out.map(w => `${w.name}（${w.approx ? '约' : ''}${fmtY(w.from)}）`).join('、')}。</p>}</>
}

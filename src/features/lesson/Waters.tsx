import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { THREAD_COLOR, edgeKey, fmtSpan, graph, nodeById } from '../../lib/data'
import type { GNode } from '../../lib/types'
import { go, href } from '../../lib/router'
import { InkDefs, Peak } from './Peak'
import { useMedia, useWhy } from './hooks'
import { bend, course, riverWidth, run, sRiver, turn, type Pt, type Ribbon } from './river'

type Dir = 'up' | 'down'
interface Stream { key: string; from: string; to: string; dir: Dir; gen: 1 | 2; at: string }   // at：岸上写着名字的那一端
const GEN2_MAX = 10
export const LEARNED = .3   // 读过讲解即算上了色

function streamsOf(node: GNode, up2: boolean, down2: boolean) {
  const out: Stream[] = []
  const side = (dir: Dir, deep: boolean) => {
    const near = [...(dir === 'up' ? node.prereqs : node.children)].sort((a, b) => nodeById.get(a)!.start - nodeById.get(b)!.start)
    const mk = (far: string, close: string, gen: 1 | 2): Stream => dir === 'up' ? { key: edgeKey(far, close), from: far, to: close, dir, gen, at: far } : { key: edgeKey(close, far), from: close, to: far, dir, gen, at: far }
    near.forEach(k => out.push(mk(k, node.id, 1)))
    if (!deep) return 0
    const seen = new Set([node.id, ...near]), far: Stream[] = []
    for (const k of near) for (const m of dir === 'up' ? nodeById.get(k)!.prereqs : nodeById.get(k)!.children) if (!seen.has(m)) { seen.add(m); far.push(mk(m, k, 2)) }
    const keep = new Set([...far].sort((a, b) => nodeById.get(b.at)!.influence - nodeById.get(a.at)!.influence).slice(0, GEN2_MAX))
    out.push(...far.filter(s => keep.has(s)))
    return far.length - keep.size
  }
  const moreUp = side('up', up2), moreDown = side('down', down2)
  return { out, moreUp, moreDown }
}

/** 近岸两道静的水纹，中间一道流动的水纹 */
export const Flow = ({ g }: { g: Ribbon }) => <><path className="still" d={g.flow[0]} /><path className="still" d={g.flow[1]} /><path className="flow" d={g.flow[2]} /></>

/** 源流图：前因从上游汇入，后果往下游分流。children 是写在江心的题目 */
export function Waters({ node, mastery, vertical, children }: { node: GNode; mastery: Record<string, number>; vertical: boolean; children?: ReactNode }) {
  const [deep, setDeep] = useState({ up: false, down: false }), [sel, setSel] = useState('')
  const { out: streams, moreUp, moreDown } = useMemo(() => streamsOf(node, deep.up, deep.down), [node, deep.up, deep.down])
  const why = useWhy(streams.map(s => s.key))
  const box = useRef<HTMLDivElement>(null), stem = useRef<HTMLDivElement>(null), marks = useRef(new Map<string, HTMLElement>())
  const [geo, setGeo] = useState<{ w: number; h: number; stem: Ribbon; list: Record<string, Ribbon> } | null>(null)
  const of = (d: Dir, g: 1 | 2) => streams.filter(s => s.dir === d && s.gen === g)
  const wide = useMedia('(min-width: 1400px)'), own = mastery[node.id] ?? 0, stemW = Math.min(vertical ? 24 : 46, riverWidth(node.influence) * (vertical ? .8 : 1.4) + 8)

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => {
      if (!stem.current) return   // 字体加载完的回调可能晚于离开页面
      const o = el.getBoundingClientRect(), c = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, x: (r.left + r.right) / 2 - o.left, y: (r.top + r.bottom) / 2 - o.top } }
      const s = c(stem.current!), list: Record<string, Ribbon> = {}, k = vertical ? .5 : deep.up || deep.down ? .8 : 1
      for (const d of ['up', 'down'] as Dir[]) {
        const up = d === 'up', near = of(d, 1), far = of(d, 2), ws = near.map(v => riverWidth(nodeById.get(v.at)!.influence) * k), sum = ws.reduce((a, b) => a + b, 0) || 1, fit = Math.min(1, stemW / sum)
        // 每条水都落在山脚的中线上：foot 是山脚中点，side 是水从哪一侧离开山
        const spot = (key: string) => { const m = marks.current.get(key); if (!m) return null; const p = c(m); return { ...p, foot: { x: p.x, y: p.b - 2 } } }
        // 第一代的标题比山宽，第二代的水要贴着自己的山脚走出标题的范围再拐弯
        const texts = [...el.querySelectorAll(`.${d}.gen1 .wt-text`)].map(c), clear = up ? Math.min(...texts.map(t => t.l)) - 8 : Math.max(...texts.map(t => t.r)) + 8
        let acc = -sum * fit / 2
        near.forEach((v, i) => {
          const p = spot(v.key), w = ws[i], slot = (acc + w * fit / 2) * (vertical && !up ? -1 : 1); acc += w * fit; if (!p) return
          const fed = far.filter(q => (up ? q.to : q.from) === v.at), tip = !fed.length, end = tip ? w * .7 : Math.max(...fed.map(q => riverWidth(nodeById.get(q.at)!.influence))) * k * .5
          if (!vertical) {
            const mouth: Pt = { x: up ? s.l + 1 : s.r - 1, y: s.y + slot }, edge: Pt = { x: up ? p.r + 4 : p.l - 4, y: p.foot.y }
            list[v.key] = up ? course([run(p.foot, edge), bend(edge, mouth)], end, w * fit, v.key, tip) : course([bend(mouth, edge), run(edge, p.foot)], w * fit, end, v.key, false, tip)
          } else {
            // 竖向：每条支流各走一股，先分先靠外，互不交叉
            const n = near.length, lane = up ? i : n - 1 - i, x = s.x + (lane - (n - 1) / 2) * Math.min(9, 44 / n), edge: Pt = { x: Math.max(p.l, x + 14), y: p.foot.y }
            if (up) { const low = { x, y: p.foot.y + 26 }; list[v.key] = course([run(p.foot, edge), turn(edge, low), bend(low, { x: s.x + slot, y: s.t + 1 }, true)], end, w * fit, v.key, tip) }
            else { const high = { x, y: Math.max(s.b + 6, p.foot.y - 26) }; list[v.key] = course([bend({ x: s.x + slot, y: s.b - 1 }, high, true), turn(high, edge, true), run(edge, p.foot)], w * fit, end, v.key, false, tip) }
          }
        })
        for (const v of far) {
          const hub = near.find(q => q.at === (up ? v.to : v.from)), p = spot(v.key), q = hub && spot(hub.key); if (!p || !q) continue
          const w = riverWidth(nodeById.get(v.at)!.influence) * k * .5
          if (vertical) {
            const x = q.r - 3
            list[v.key] = up ? course([turn(p.foot, { x, y: p.foot.y + 14 }), run({ x, y: p.foot.y + 14 }, { x, y: q.foot.y - 14 }), turn({ x, y: q.foot.y - 14 }, q.foot, true)], w, w, v.key, true)
              : course([turn(q.foot, { x, y: q.foot.y + 14 }), run({ x, y: q.foot.y + 14 }, { x, y: p.foot.y - 14 }), turn({ x, y: p.foot.y - 14 }, p.foot, true)], w, w, v.key, false, true)
          } else {
            const out: Pt = { x: up ? Math.min(clear, q.l) : Math.max(clear, q.r), y: q.foot.y }, edge: Pt = { x: up ? p.r + 2 : p.l - 2, y: p.foot.y }
            list[v.key] = up ? course([run(p.foot, edge), bend(edge, out), run(out, q.foot)], w, w, v.key, true) : course([run(q.foot, out), bend(out, edge), run(edge, p.foot)], w, w, v.key, false, true)
          }
        }
      }
      const trunk = vertical ? sRiver({ x: s.x, y: s.t }, { x: s.x, y: s.b }, stemW, stemW, node.id, true) : sRiver({ x: s.l, y: s.y }, { x: s.r, y: s.y }, stemW, stemW, node.id)
      setGeo({ w: o.width, h: o.height, stem: trunk, list })
    }
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); el.querySelectorAll('.wt-label').forEach(l => ro.observe(l)); void document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [streams, vertical, stemW, node.id, deep.up, deep.down])   // eslint-disable-line

  const roomy = (s: Stream) => s.gen === 1 && (vertical || (!deep.up && !deep.down && of(s.dir, 1).length <= (wide ? 4 : 2)))
  const cur = streams.find(s => s.key === sel), touched = useRef(false)
  const label = (s: Stream) => {
    const n = nodeById.get(s.at)!, [a, b] = [n.title, why(s.from, s.to)], open = roomy(s), m = mastery[n.id] ?? 0
    const tell = s.dir === 'up' ? (m >= LEARNED ? '已设色' : '还没学') : (m >= LEARNED ? '已设色' : '')
    return <a key={s.key} data-k={s.key} href={href('node/' + n.id)} className={`wt-label wt-${s.dir} ${s.dir} gen${s.gen} ${sel === s.key ? 'on' : ''} ${m >= LEARNED ? 'done' : ''}`} style={{ '--tc': THREAD_COLOR[n.thread] } as CSSProperties}
      onMouseEnter={() => setSel(s.key)} onFocus={() => { if (!touched.current) setSel(s.key) }}
      onPointerDown={e => { touched.current = e.pointerType !== 'mouse' }}
      onClick={e => { if (touched.current && !open && sel !== s.key) { e.preventDefault(); setSel(s.key) } touched.current = false }}>
      <span className="wt-mark" ref={el => { if (el) marks.current.set(s.key, el); else marks.current.delete(s.key) }}><Peak id={n.id} color={m} /></span>
      <span className="wt-text">
        <span className="wt-name">{a}</span>
        <span className="wt-year">{fmtSpan(n)}{tell && <i>{tell}</i>}</span>
        {open && b && <span className="wt-why">{b}</span>}
        {vertical && !open && sel === s.key && b && <span className="wt-why">{b}</span>}
      </span>
    </a>
  }
  const toggle = (d: Dir) => {
    const near = of(d, 1); if (!near.some(s => (d === 'up' ? nodeById.get(s.at)!.prereqs : nodeById.get(s.at)!.children).length)) return null
    const more = d === 'up' ? moreUp : moreDown
    return <div className={`wt-more wt-more-${d}`}><button aria-expanded={deep[d]} onClick={() => { setDeep(v => !vertical && innerWidth < 1400 ? { up: false, down: false, [d]: !v[d] } : { ...v, [d]: !v[d] }); setSel('') }}>{deep[d] ? '收回一代' : d === 'up' ? '再溯一代' : '再流一代'}</button>{more > 0 && <span>另有 {more} 处没画出</span>}</div>
  }
  const none = (d: Dir) => <p className="wt-none">{d === 'up' ? '这里就是源头，再往上没有别的前因。' : node.era === graph.eras.at(-1)!.id ? '水流到了今天，下游还没写出来。' : '这股水到此为止，没有再分流。'}</p>
  const nested = (d: Dir) => of(d, 1).map(s => {
    const kin = of(d, 2).filter(q => (d === 'up' ? q.to : q.from) === s.at)
    return d === 'up' ? <div key={s.key} className="wt-kin">{kin.map(label)}{label(s)}</div> : <div key={s.key} className="wt-kin">{label(s)}{kin.map(label)}</div>
  })
  const river = (s: Stream) => {
    const g = geo?.list[s.key]; if (!g) return null
    const src = mastery[s.from] ?? 0, far = nodeById.get(s.at)!, wet = s.dir === 'up' ? src >= LEARNED : true
    return <g key={s.key} data-k={s.key} className={`wt-river ${s.dir} ${wet ? 'wet' : 'dry'} ${(mastery[s.at] ?? 0) >= LEARNED ? 'done' : ''} ${sel === s.key ? 'on' : sel && !roomyAll ? 'off' : ''}`} style={{ '--tc': THREAD_COLOR[far.thread] } as CSSProperties}
      onMouseEnter={() => setSel(s.key)} onClick={() => go('node/' + s.at)}>
      <path className="bed" d={g.bed} /><path className="bank" d={g.bankA} /><path className="bank" d={g.bankB} />
      <Flow g={g} />
    </g>
  }
  const roomyAll = streams.every(roomy)
  const ups = of('up', 1), downs = of('down', 1)
  return <section className={`waters ${vertical ? 'is-v' : 'is-h'} ${deep.up ? 'deep-up' : ''} ${deep.down ? 'deep-down' : ''} ${ups.length > 4 || downs.length > 4 ? 'dense' : ''}`} aria-label={`源流图：${node.title}的前因与后果`} onMouseLeave={() => setSel('')}>
    <InkDefs /><div className="wt-box" ref={box}>
      {geo && <svg className="wt-svg" width={geo.w} height={geo.h} viewBox={`0 0 ${geo.w} ${geo.h}`} aria-hidden="true">
        {streams.filter(s => s.gen === 2).map(river)}{streams.filter(s => s.gen === 1).map(river)}
        <g className={`wt-river stem ${own >= LEARNED ? 'wet done' : 'dry'}`} style={{ '--tc': 'var(--malachite)' } as CSSProperties}><path className="bed" d={geo.stem.bed} /><path className="bank" d={geo.stem.bankA} /><path className="bank" d={geo.stem.bankB} /><Flow g={geo.stem} /></g>
      </svg>}
      {vertical ? <>
        <div className="wt-col up"><h2 className="wt-head">溯源</h2>{toggle('up')}{ups.length ? nested('up') : none('up')}</div>
        <div className="wt-core"><div className="wt-stem" ref={stem} /><div className="wt-here"><b>{node.title}</b></div></div>
        <div className="wt-col down"><h2 className="wt-head">顺流</h2>{downs.length ? nested('down') : none('down')}{toggle('down')}</div>
      </> : <>
        {deep.up && <div className="wt-col up far">{of('up', 2).map(label)}</div>}
        <div className="wt-col up"><h2 className="wt-head">溯源</h2><div className="wt-list">{ups.length ? ups.map(label) : none('up')}</div>{toggle('up')}</div>
        <div className="wt-core">{children}<div className="wt-stem" ref={stem} />
          {!roomyAll && <p className="wt-caption" aria-live="polite">{cur ? <>{`${nodeById.get(cur.from)!.title}流向${nodeById.get(cur.to)!.title}`}<span>{why(cur.from, cur.to) || '这条水道的说明还没写好。'}</span></> : '指向任一条水，看它凭什么流到下一处。'}</p>}
        </div>
        <div className="wt-col down"><h2 className="wt-head">顺流</h2><div className="wt-list">{downs.length ? downs.map(label) : none('down')}</div>{toggle('down')}</div>
        {deep.down && <div className="wt-col down far">{of('down', 2).map(label)}</div>}
      </>}
    </div>
    <p className="wt-legend"><span><svg width="46" height="14" aria-hidden="true"><path d="M1 7Q12 1 23 7T45 7" className="lg-wet" /></svg>青绿是学过的前因</span><span><svg width="46" height="14" aria-hidden="true"><path d="M1 4Q12 -1 23 4T45 4M1 11Q12 6 23 11T45 11" className="lg-dry" /></svg>墨线是还没学的前因</span><span>水面越宽，后世用到它的地方越多</span></p>
  </section>
}

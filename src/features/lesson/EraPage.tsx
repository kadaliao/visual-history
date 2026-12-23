import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { THREAD_COLOR, eraById, fmtSpan, fmtYear, graph, img, nodeById, nodesOfEra, relics } from '../../lib/data'
import type { Era, GNode, Relic, Thread } from '../../lib/types'
import { href } from '../../lib/router'
import { useMastery } from '../../ui/useMastery'
import { LEARNED, Flow } from './Waters'
import { InkDefs, Peak } from './Peak'
import { smooth, sRiver, type Pt, type Ribbon } from './river'
import { useEraContent, useMedia } from './hooks'
import './lesson.css'
import './era.css'

const D = '零一二三四五六七八九'
const han = (n: number) => n < 10 ? (n === 2 ? '两' : D[n]) : (n < 20 ? '' : D[Math.floor(n / 10)]) + '十' + (n % 10 ? D[n % 10] : '')

export default function EraPage({ id }: { id: string }) {
  const era = eraById.get(id)
  useEffect(() => { if (!era) return; const t = document.title; document.title = `${era.name}｜山河设色`; return () => { document.title = t } }, [era])
  if (!era) return <div className="ls-lost"><h1>没有这个时代</h1><p>链接里的名字可能写错了。</p><a className="btn" href={href('')}>回江山图</a></div>
  return <Page era={era} key={id} />
}

function Page({ era }: { era: Era }) {
  const c = useEraContent(era.id), mastery = useMastery()
  const nodes = useMemo(() => nodesOfEra(era.id).slice().sort((a, b) => a.start - b.start || a.depth - b.depth || a.end - b.end), [era.id])
  const done = nodes.filter(n => (mastery[n.id] ?? 0) >= LEARNED), known = (k: string) => (mastery[k] ?? 0) >= LEARNED
  // 下一座该读的山：本时代的前因都读过，按时间最早
  const next = nodes.find(n => !known(n.id) && n.prereqs.every(p => nodeById.get(p)!.era !== era.id || known(p))) ?? nodes.find(n => !known(n.id))
  const inflow = useMemo(() => [...new Set(nodes.flatMap(n => n.prereqs))].map(k => nodeById.get(k)!).filter(n => n.era !== era.id).sort((a, b) => b.influence - a.influence), [nodes, era.id])
  const outflow = useMemo(() => [...new Set(nodes.flatMap(n => n.children))].map(k => nodeById.get(k)!).filter(n => n.era !== era.id).sort((a, b) => b.weight - a.weight || a.start - b.start), [nodes, era.id])
  const i = graph.eras.indexOf(era), prev = graph.eras[i - 1], after = graph.eras[i + 1], things = relics.filter(r => r.era === era.id)
  const years = `${fmtYear(era.start)}${era.start <= -10000 ? '' : '年'} 至 ${era.end >= 2025 ? '今' : fmtYear(era.end) + '年'}`

  return <article className={`era era-${era.id}`}><InkDefs />
    <header className="era-top">
      <Banner era={era} nodes={nodes} mastery={mastery} />
      <div className="era-open">
        <div className="era-name"><h1 className={era.name.length > 5 ? 'long' : era.name.length > 3 ? 'mid' : ''}>{era.name}</h1><p>{years}</p></div>
        <div className="era-intro">
          <p className="era-tag">{era.tagline.split(/(?<=，)/).map(t => <span key={t}>{t}</span>)}</p>
          {c === undefined ? <p className="era-say">展卷中</p> : c?.intro ? c.intro.split(/\n+/).map((p, k) => <p className="era-say" key={k}>{p}</p>) : <p className="era-say">导读还在誊写。可以先往下看，这个时代的 {nodes.length} 座山已经排好了先后。</p>}
          <p className="era-act">{next && <a className="btn" href={href('node/' + next.id)}>{done.length ? '接着读' : '先读'}《{next.title}》</a>}<a className="btn ghost" href={href(`exam?mode=era&era=${era.id}`)}>进入本时代考试</a></p>
        </div>
      </div>
    </header>

    <section className="flowing" aria-labelledby="flow-h">
      <div className="flow-head"><h2 id="flow-h">{han(nodes.length)}座山，{han(new Set(nodes.map(n => n.thread)).size)}股水</h2><p>{done.length ? `已给 ${done.length} 座上了色。` : '还都是墨稿，读完一篇就染上一座。'}时间自上而下。<span className="for-mouse">指着哪座山，就能看见它的来水和去水。</span></p></div>
      {inflow.length > 0 && <Kin label="上游来水" list={inflow} known={known} />}
      <Streams nodes={nodes} mastery={mastery} gist={n => n.gist || c?.nodes?.[n.id]?.gist || ''} />
      {outflow.length > 0 && <Kin label="流向后世" list={outflow} known={known} />}
    </section>

    {things.length > 0 && <section className="relics" aria-label="本时代的文物">{things.map(r => <RelicView key={r.id} r={r} />)}</section>}

    <nav className="era-turn" aria-label="前后时代">
      {prev ? <a href={href('era/' + prev.id)}><span>往前</span><b>{prev.name}</b></a> : <i />}
      <a className="btn" href={href(`exam?mode=era&era=${era.id}`)}>考一考{era.name}</a>
      {after ? <a href={href('era/' + after.id)}><span>往后</span><b>{after.name}</b></a> : <i />}
    </nav>
  </article>
}

/** 横幅。图没到时，把这个时代自己的群山排成一列 */
function Banner({ era, nodes, mastery }: { era: Era; nodes: GNode[]; mastery: Record<string, number> }) {
  const [state, set] = useState<'wait' | 'ok' | 'bad'>('wait'), box = useRef<HTMLDivElement>(null)
  useEffect(() => { const b = box.current; if (b) b.scrollLeft = (b.scrollWidth - b.clientWidth) / 2 }, [state])
  if (state === 'bad') {
    return <div className="era-pic none" role="img" aria-label={`${era.name}的群山，横幅还在画`}>{nodes.map(n => <span key={n.id} style={{ height: `${Math.min(92, n.h * 9.5)}%`, flexGrow: n.h }}><Peak id={n.id} color={mastery[n.id] ?? 0} /></span>)}</div>
  }
  return <div className={`era-pic ${state}`} ref={box} tabIndex={0} role="group" aria-label="横幅，可左右拖看"><img src={img(`era/${era.id}.webp`)} alt={`${era.name}横幅，取${era.medium}的画法`} onLoad={() => set('ok')} onError={() => set('bad')} /></div>
}

function Kin({ label, list, known }: { label: string; list: GNode[]; known: (k: string) => boolean }) {
  const [all, setAll] = useState(false), show = all ? list : list.slice(0, 8)
  return <div className="kin"><h3>{label}</h3><p>{show.map(n => <a key={n.id} href={href('node/' + n.id)} className={known(n.id) ? 'done' : ''}>{n.title}</a>)}{list.length > show.length && <button className="ls-link" onClick={() => setAll(true)}>还有 {list.length - show.length} 处</button>}</p></div>
}

/** 六股水自上而下：每个主题一条河道，山立在自己的河道上，河道之间的细流是依赖 */
function Streams({ nodes, mastery, gist }: { gist: (n: GNode) => string; nodes: GNode[]; mastery: Record<string, number> }) {
  const narrow = useMedia('(max-width: 760px)'), box = useRef<HTMLDivElement>(null), rows = useRef(new Map<string, HTMLElement>()), [ys, setYs] = useState<{ h: number; y: Record<string, number> } | null>(null), [on, setOn] = useState('')
  const lanes = (Object.keys(graph.threads) as Thread[]).filter(t => nodes.some(n => n.thread === t)), step = narrow ? 17 : 66, G = lanes.length * step + (narrow ? 6 : 20)
  const lx = (t: Thread) => lanes.indexOf(t) * step + step / 2 + (narrow ? 0 : 8), ids = useMemo(() => new Set(nodes.map(n => n.id)), [nodes])
  useLayoutEffect(() => {
    const el = box.current!, go = () => { const o = el.getBoundingClientRect(), y: Record<string, number> = {}; rows.current.forEach((r, k) => { const b = r.getBoundingClientRect(); y[k] = b.top + b.height / 2 - o.top }); setYs({ h: o.height, y }) }
    go(); const ro = new ResizeObserver(go); ro.observe(el); return () => ro.disconnect()
  }, [nodes, narrow])
  const wet = (k: string) => (mastery[k] ?? 0) >= LEARNED, foot = narrow ? 5 : 14
  const channels = ys && lanes.map(t => {
    const own = nodes.filter(n => n.thread === t), x = lx(t), w = narrow ? 6 : 13, segs: { r: Ribbon; wet: boolean; k: string }[] = []
    own.forEach((n, i) => { const b = own[i + 1]; if (b) segs.push({ r: sRiver({ x, y: ys.y[n.id] + foot }, { x, y: ys.y[b.id] + foot }, w, w, n.id + b.id, true), wet: wet(n.id), k: n.id }) })
    const y0 = narrow ? 34 : 44; if (own[0] && ys.y[own[0].id] - y0 > 12) segs.unshift({ r: sRiver({ x, y: y0 }, { x, y: ys.y[own[0].id] + foot }, w * .4, w, t, true), wet: false, k: t })
    return { t, segs }
  })
  const links = ys && nodes.flatMap(n => n.prereqs.filter(p => ids.has(p)).map(p => {
    const a = nodeById.get(p)!, xa = lx(a.thread), xb = lx(n.thread), ya = ys.y[p] + foot, yb = ys.y[n.id] + foot, w = narrow ? 2.2 : 5
    const side = a.thread === n.thread ? (narrow ? 8 : 26) : 0
    const pts: Pt[] = side ? [{ x: xa, y: ya }, { x: xa + side, y: ya + (yb - ya) * .3 }, { x: xa + side, y: ya + (yb - ya) * .7 }, { x: xb, y: yb }] : []
    return { key: p + '>' + n.id, a: p, b: n.id, c: THREAD_COLOR[a.thread], d: side ? smooth(pts) : `M${xa} ${ya}C${xa} ${ya + (yb - ya) * .55} ${xb} ${yb - (yb - ya) * .55} ${xb} ${yb}`, w }
  }))
  const near = (k: string) => k === on || nodeById.get(on)?.prereqs.includes(k) || nodeById.get(on)?.children.includes(k)
  return <div className={`streams ${on ? 'focus' : ''}`} ref={box} style={{ '--g': G + 'px' } as CSSProperties} onMouseLeave={() => setOn('')}>
    <div className="st-lanes" aria-hidden="true">{lanes.map(t => <span key={t} style={{ left: lx(t), color: THREAD_COLOR[t] }}>{graph.threads[t]}</span>)}</div>
    {ys && <svg width={G} height={ys.h} aria-hidden="true">
      {channels!.map(c => <g key={c.t} style={{ '--tc': THREAD_COLOR[c.t] } as CSSProperties}>{c.segs.map(s => <g key={s.k + s.r.bed.length} className={`wt-river down ${s.wet ? 'done' : ''}`}><path className="bed" d={s.r.bed} /><path className="bank" d={s.r.bankA} /><path className="bank" d={s.r.bankB} />{!narrow && s.wet && <Flow g={s.r} />}</g>)}</g>)}
      {links!.map(l => <path key={l.key} d={l.d} className={`st-link ${l.a === on || l.b === on ? 'on' : ''} ${wet(l.a) ? 'wet' : ''}`} style={{ '--tc': l.c, '--w': l.w } as CSSProperties} />)}
    </svg>}
    <ol>{nodes.map(n => <li key={n.id} ref={el => { if (el) rows.current.set(n.id, el); else rows.current.delete(n.id) }} className={`w${n.weight} ${wet(n.id) ? 'done' : ''} ${on && !near(n.id) ? 'dim' : ''}`}>
      <a href={href('node/' + n.id)} onMouseEnter={() => setOn(n.id)} onFocus={() => setOn(n.id)} onBlur={() => setOn('')}>
        <span className="st-peak" style={{ left: lx(n.thread), color: THREAD_COLOR[n.thread] }}>{narrow ? <i style={{ '--m': mastery[n.id] ?? 0 } as CSSProperties} /> : <Peak id={n.id} color={mastery[n.id] ?? 0} />}</span>
        <b>{n.title}</b><span className="st-year">{fmtSpan(n)}<span className="sr-only">{graph.threads[n.thread]}{wet(n.id) ? '，已设色' : '，还没学'}</span></span>
        {gist(n) && <span className="st-gist">{gist(n)}</span>}
      </a></li>)}</ol>
  </div>
}

function RelicView({ r }: { r: Relic }) {
  const [bad, set] = useState(false), n = nodeById.get(r.node)
  return <figure className="relic">
    {bad ? <div className="relic-none" aria-hidden="true"><span>{r.name}</span></div> : <img src={img(`relic/${r.id}.webp`)} alt={r.name} loading="lazy" decoding="async" onError={() => set(true)} />}
    <figcaption><h3>{r.name}</h3><p className="relic-age">{r.age}，藏{r.home}</p><p>{r.desc}</p>{n && <p>想知道它为什么出现，去读<a className="ls-link" href={href('node/' + n.id)}>{n.title}</a>。</p>}</figcaption>
  </figure>
}

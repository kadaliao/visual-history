import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { edgeByKey, edgeKey, eraById, fmtSpan, graph, loadContent, nodeById, nodesOfEra, studyPath, THREAD_COLOR, trace } from '../../lib/data'
import { eraMastery } from '../../lib/store'
import { href } from '../../lib/router'
import type { GNode, NodeContent, Thread } from '../../lib/types'

export type Mastery = Record<string, number>
export const LEARNT = .75                                  // 读过讲解并答对两道题，路线里就不再排它

/** 用到的几个时代的讲解，按需读入，用来补 gist 和江河上的那句话。 */
function useContent(eras: string[]) {
  const key = [...new Set(eras)].sort().join(','), [c, set] = useState<Record<string, NodeContent>>({})
  useEffect(() => { let live = true; void Promise.all(key.split(',').map(e => loadContent(e).catch(() => null))).then(l => { if (live) set(Object.assign({}, ...l.map(x => x?.nodes ?? {}))) }); return () => { live = false } }, [key])
  return c
}

const norm = (s: string) => s.toLowerCase().replace(/[《》·、，“”\s]/g, '')
export function Search({ onGo, inputRef }: { onGo: (id: string) => void; inputRef: RefObject<HTMLInputElement | null> }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), [open, setOpen] = useState(false), id = useId()
  const hits = useMemo(() => { const k = norm(q); if (!k) return []; return graph.nodes.map(n => { const t = norm(n.title), i = t.indexOf(k); return { n, s: i >= 0 ? 100 - i : [...k].every(c => t.includes(c)) ? 40 : n.gist.includes(q.trim()) ? 20 : 0 } }).filter(h => h.s).sort((a, b) => b.s - a.s || b.n.weight - a.n.weight).slice(0, 8).map(h => h.n) }, [q])
  const pick = (n?: GNode) => { if (!n) return; onGo(n.id); setQ(''); setOpen(false); inputRef.current?.blur() }
  return <div className="sh-search" role="search">
    <input ref={inputRef} value={q} placeholder="找一座山，如「科举」" aria-label="搜索知识点" role="combobox" aria-expanded={open && !!q} aria-controls={id} aria-activedescendant={open && hits[at] ? `${id}-${at}` : undefined} autoComplete="off" spellCheck={false} enterKeyHint="go"
      onChange={e => { setQ(e.target.value); setAt(0); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 160)}
      onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(hits.length - 1, a + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(0, a - 1)) } else if (e.key === 'Enter') pick(hits[at]); else if (e.key === 'Escape') { e.stopPropagation(); setQ(''); e.currentTarget.blur() } }} />
    {open && q.trim() && <ul id={id} role="listbox">{hits.map((n, i) => <li key={n.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={e => { e.preventDefault(); pick(n) }} onPointerEnter={() => setAt(i)}><i style={{ background: THREAD_COLOR[n.thread] }} />{n.title}<small>{eraById.get(n.era)!.name}</small></li>)}
      {!hits.length && <li className="none">没有这座山。换个词试试，比如人名、制度名。</li>}</ul>}
  </div>
}

export function Threads({ on, set }: { on: Set<Thread> | null; set: (s: Set<Thread> | null) => void }) {
  const all = Object.entries(graph.threads) as [Thread, string][]
  const flip = (t: Thread) => { const s = new Set(on ?? []); if (s.has(t)) s.delete(t); else s.add(t); set(s.size && s.size < all.length ? s : null) }
  return <div className="sh-threads" role="group" aria-label="按主题筛选">
    {all.map(([t, name]) => <button key={t} aria-pressed={!!on?.has(t)} className={on && !on.has(t) ? 'off' : ''} onClick={() => flip(t)}><i style={{ background: THREAD_COLOR[t] }} />{name}</button>)}
    {on && <button className="sh-all" onClick={() => set(null)}>看全部</button>}
  </div>
}

const SHORT: Record<string, [string, string]> = { xsz: ['夏商西周', '夏商周'], cq: ['春秋战国', '春秋'], wj: ['魏晋南北朝', '魏晋'], st: ['隋唐五代', '隋唐'], ls: ['辽宋夏金', '宋'], qi: ['清前中期', '清'] }
/** 底部的卷轴：一段一个时代，设色随学习进度铺开，方框是眼下看到的一段。 */
export function EraBar({ mastery, era, frame, onGo }: { mastery: Mastery; era: number; frame: RefObject<HTMLDivElement | null>; onGo: (x: number) => void }) {
  const bar = useRef<HTMLDivElement>(null)
  return <div className="sh-bar" role="group" aria-label="时代卷轴">
    <span className="sh-rod" /><div className="sh-strip" ref={bar}>
      {graph.eras.map((e, i) => { const v = eraMastery(mastery, e.id); return <button key={e.id} style={{ flexGrow: e.x1 - e.x0 }} className={i === era ? 'now' : ''} aria-current={i === era ? 'location' : undefined} aria-label={`${e.name}，设色 ${Math.round(v * 100)}%`} title={`${e.name}：设色 ${Math.round(v * 100)}%`}
        onClick={ev => { const b = ev.currentTarget.getBoundingClientRect(), k = ev.detail === 0 ? .3 : (ev.clientX - b.left) / b.width; onGo(e.x0 + (e.x1 - e.x0) * Math.min(.85, Math.max(.15, k))) }}>
        <span className="sh-dye" style={{ transform: `scaleX(${v})` }} /><span className="sh-era"><span>{SHORT[e.id]?.[0] ?? e.name}</span><span>{SHORT[e.id]?.[1] ?? e.name}</span></span></button> })}
      <div className="sh-frame" ref={frame} aria-hidden />
    </div><span className="sh-rod" /></div>
}

interface PanelProps { node: GNode; dir: 'up' | 'down'; gens: number; maxGen: number; mastery: Mastery; setDir: (d: 'up' | 'down') => void; setGens: (n: number) => void; onJump: (id: string) => void; onClose: () => void; onWalk: (ids: string[]) => void }
export function Panel({ node, dir, gens, maxGen, mastery, setDir, setGens, onJump, onClose, onWalk }: PanelProps) {
  const [plan, setPlan] = useState(false), [tall, setTall] = useState(false), box = useRef<HTMLElement>(null)
  useEffect(() => { setPlan(false); box.current?.scrollTo(0, 0) }, [node.id])
  const kids = node.children, content = useContent([node.era, ...kids.map(k => nodeById.get(k)!.era)])
  const why = (a: string, b: string) => edgeByKey.get(edgeKey(a, b))?.why || content[b]?.links?.[a] || ''
  const gist = node.gist || content[node.id]?.gist, m = mastery[node.id], path = useMemo(() => studyPath(node.id, id => mastery[id] >= LEARNT), [node.id, mastery]), known = trace(node.id, 'up').size + 1 - path.length
  const list = (ids: string[], up: boolean) => <ul className="sh-links">{ids.map(id => nodeById.get(id)!).sort((a, b) => a.start - b.start).map(n => <li key={n.id}><button onClick={() => onJump(n.id)}><b><i style={{ background: THREAD_COLOR[n.thread] }} />{n.title}</b><span>{why(up ? n.id : node.id, up ? node.id : n.id) || fmtSpan(n)}</span></button></li>)}</ul>
  const ups = <section key="up"><h3>直接前因</h3>{node.prereqs.length ? list(node.prereqs, true) : <p className="sh-none">这是源头，再往前没有要先弄懂的了。</p>}</section>
  const downs = <section key="down"><h3>直接后果</h3>{kids.length ? list(kids, false) : <p className="sh-none">这条水流到了今天，还没有下文。</p>}</section>
  return <aside className={`sh-panel${tall ? ' tall' : ''}`} ref={box} data-zone aria-label={`${node.title}的说明`}>
    <button className="sh-grip" onClick={() => setTall(t => !t)} aria-expanded={tall}><span className="sr-only">{tall ? '收起说明' : '展开说明'}</span></button>
    <header><h2>{node.title}</h2><p className="sh-when">{fmtSpan(node)}<span style={{ '--c': THREAD_COLOR[node.thread] } as React.CSSProperties}>{graph.threads[node.thread]}</span></p>
      <button className="sh-x" onClick={onClose} aria-label="回到白天">回到白天</button></header>
    {gist && <p className="sh-gist">{gist}</p>}
    <p className="sh-state">{m >= 1 ? '这座山已经染成了青绿。' : m > 0 ? `设色 ${Math.round(m * 100)}%，再答对几道题就染满。` : '还是水墨稿。读一遍讲解就会上第一层色。'}</p>
    <div className="sh-acts"><a className="sh-btn" href={href(`node/${node.id}`)}>读讲解</a><a className="sh-btn line" href={href(`exam?mode=practice&node=${node.id}`)}>做这处的题</a></div>
    <div className="sh-dir" role="radiogroup" aria-label="看因还是看果">{(['up', 'down'] as const).map(d => <button key={d} role="radio" aria-checked={dir === d} onClick={() => setDir(d)}>{d === 'up' ? '溯源' : '顺流'}<small>{d === 'up' ? `前因共 ${node.ancestors} 处` : `后果共 ${node.influence} 处`}</small></button>)}</div>
    {maxGen > 1 && <label className="sh-gen"><span>{dir === 'up' ? '往前' : '往后'}看 <b>{gens >= maxGen ? '到头' : `${gens} 代`}</b></span><input type="range" min={1} max={maxGen} value={Math.min(gens, maxGen)} onChange={e => setGens(+e.target.value)} /></label>}
    {plan ? <section className="sh-plan"><h3>学懂它的路线</h3>
      <p>{path.length > 1 ? `从头到这里还有 ${path.length} 处，按先后排好了。` : '前面的都学过了，直接读这一处就行。'}{known > 0 && `已经掌握的 ${known} 处没有列。`}</p>
      {path.length > 1 && <button className="sh-btn line" onClick={() => onWalk(path.map(n => n.id))}>沿路线走一遍</button>}
      <ol>{path.map(n => <li key={n.id}><a href={href(`node/${n.id}`)}>{n.title}</a><small>{mastery[n.id] > 0 ? '学过一点' : eraById.get(n.era)!.name}</small></li>)}</ol>
      <button className="sh-text" onClick={() => setPlan(false)}>收起路线</button></section>
      : <button className="sh-text" onClick={() => { setPlan(true); setTall(true) }}>排出学习路线</button>}
    {dir === 'up' ? [ups, downs] : [downs, ups]}
  </aside>
}

/** 没有 WebGL 时：按时代排好的目录，照样能学。 */
export function PlainList({ mastery }: { mastery: Mastery }) {
  return <div className="sh-plain"><p>这台设备画不出立体的江山图，下面是同一卷内容的目录。</p>
    {graph.eras.map(e => <section key={e.id}><h2><a href={href(`era/${e.id}`)}>{e.name}</a></h2><p>{e.tagline}</p><ul>{nodesOfEra(e.id).map(n => <li key={n.id}><a href={href(`node/${n.id}`)}><i style={{ background: THREAD_COLOR[n.thread], opacity: .25 + .75 * mastery[n.id] }} />{n.title}</a></li>)}</ul></section>)}
  </div>
}

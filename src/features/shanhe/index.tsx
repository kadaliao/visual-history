import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fmtSpan, graph, nodeById, trace } from '../../lib/data'
import { go, href, useRoute } from '../../lib/router'
import { pluck } from '../../lib/sound'
import { useStore } from '../../lib/store'
import type { Thread } from '../../lib/types'
import { useMastery } from '../../ui/useMastery'
import { shortTitle, ShanheScene, type Trace } from './scene'
import { EraBar, Panel, PlainList, Search, Threads } from './ui'
import './shanhe.css'

const CUES = ['一座山，是一处知识', '一条水，从前因流向后果', '读懂一处，山就上色']
/** 最长的一条因果链，从源头排到最后。 */
const longest = () => { let n = graph.nodes.reduce((a, b) => b.depth > a.depth ? b : a); const out = [n.id]; while (n.prereqs.length) { n = n.prereqs.map(p => nodeById.get(p)!).reduce((a, b) => b.depth > a.depth ? b : a); out.push(n.id) } return out.reverse() }
const tone = (id: string) => Math.round(nodeById.get(id)!.x / graph.width * 13)
const depthOf = (id: string, dir: 'up' | 'down') => Math.max(1, ...trace(id, dir).values())
interface Walk { ids: string[]; at: number; chain: boolean; over: boolean }

export default function Shanhe({ active = true }: { active?: boolean }) {
  const mastery = useMastery(), route = useRoute(), seen = useStore(s => s.flags['shanhe.seen']), setFlag = useStore(s => s.setFlag)
  const canvas = useRef<HTMLCanvasElement>(null), layer = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null), scene = useRef<ShanheScene | null>(null), root = useRef<HTMLDivElement>(null)
  const [begun, setBegun] = useState(active), [ready, setReady] = useState(false), [plain, setPlain] = useState(false), [cue, setCue] = useState(-1), [playing, setPlaying] = useState(false)
  const [era, setEra] = useState(0), [hover, setHover] = useState<string | null>(null), [touched, setTouched] = useState(false), [threads, setThreads] = useState<Set<Thread> | null>(null)
  const [dir, setDir] = useState<'up' | 'down'>('up'), [gens, setGens] = useState(2), [walk, setWalk] = useState<Walk | null>(null)
  const [kept, setKept] = useState<string | null>(null), changed = useRef<string | null>(null), hash = useRef(''), small = () => innerWidth <= 760
  useEffect(() => { if (active) setBegun(true) }, [active])

  const latest = useRef(mastery); latest.current = mastery
  // 焦点跟着地址走，这样后退键也能回到白天
  const asked = active ? route.query.get('focus') : kept, focus = asked && nodeById.has(asked) ? asked : null
  useEffect(() => { if (active) setKept(route.query.get('focus')) }, [active, route])
  const first = useRef(focus), [epoch, setEpoch] = useState(0), walkNo = useRef(0); if (!ready) first.current = focus

  const pick = useCallback((id: string | null) => { walkNo.current++; if (id) { pluck(tone(id)); go(`?focus=${id}`) } else if (new URLSearchParams(location.hash.split('?')[1]).get('focus')) go(''); setWalk(null) }, [])
  useEffect(() => {
    if (!begun || plain) return
    let s: ShanheScene; const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    try {
      s = new ShanheScene(canvas.current!, layer.current!, {
        onPick: id => pick(id), onHover: setHover, onTouch: () => setTouched(true), onRestore: () => setEpoch(n => n + 1),
        onView: v => { setEra(v.era); const f = frame.current; if (f) { const a = Math.max(0, v.x - v.half), b = Math.min(graph.width, v.x + v.half); f.style.left = `${a / graph.width * 100}%`; f.style.width = `${Math.max(1, (b - a) / graph.width * 100)}%` } },
      }, { reduced, touch: matchMedia('(pointer: coarse)').matches })
    } catch { setPlain(true); return }
    scene.current = s; if (import.meta.env.DEV) Object.assign(window, { __shanhe: s, __store: useStore })
    s.setMastery(latest.current, false)
    void s.load().then(() => {
      if (scene.current !== s) return
      const fresh = !useStore.getState().flags['shanhe.seen'] && !first.current && !reduced
      if (fresh) { setPlaying(true); s.playIntro(setCue, () => { setPlaying(false); setCue(-1); setFlag('shanhe.seen', true) }) }
      else { const f = first.current && nodeById.get(first.current); s.jump(f ? f.x : Number(sessionStorage.getItem('shanhe.x')) || 17); s.popUp() }
      setReady(true)
    }).catch(e => { console.error('江山图载入失败', e); setPlain(true) })
    return () => { sessionStorage.setItem('shanhe.x', String(s.x)); s.dispose(); scene.current = null; setReady(false) }
  }, [begun, plain, pick, setFlag, epoch])

  useEffect(() => { scene.current?.setActive(active); if (!active && scene.current) sessionStorage.setItem('shanhe.x', String(scene.current.x)) }, [active, begun, plain, epoch])
  useEffect(() => { if (!ready) return; const id = scene.current!.setMastery(mastery, true); if (id) changed.current = id }, [mastery, ready])
  useEffect(() => { scene.current?.setThreads(threads) }, [threads, ready])

  const maxGen = useMemo(() => focus ? depthOf(focus, dir) : 1, [focus, dir]), walking = !!walk
  useEffect(() => { if (focus) { setGens(2); setDir(route.query.get('dir') === 'down' || !nodeById.get(focus)!.prereqs.length ? 'down' : 'up') } }, [focus])
  const chain = walk?.chain ? walk.ids : null
  const tr = useMemo<Trace | null>(() => chain ? { id: chain[0], dir: 'down', gens: new Map(chain.map((id, i) => [id, i])), chain } : focus && walk ? { id: focus, dir: 'up', gens: new Map([...trace(focus, 'up')].filter(([id]) => walk.ids.includes(id))) } : focus ? { id: focus, dir, gens: trace(focus, dir, gens >= maxGen ? Infinity : gens) } : null, [chain, walk?.ids, focus, dir, gens, maxGen])
  useEffect(() => {
    const s = scene.current; if (!s || !ready) return
    if (tr) s.skipIntro()
    s.setInset(tr && !walking && !small() ? 200 : 0, tr && !walking && small() ? innerHeight * .2 : 0); s.setTrace(tr)
    if (tr && !walking) s.frameTrace(tr)
    else if (!tr && hash.current) { const n = nodeById.get(hash.current)!; s.home(Math.max(12, Math.min(graph.width - 12, n.x))) }
    hash.current = tr && !tr.chain ? tr.id : ''
  }, [tr, ready, walking])

  // 学完回来：镜头先去看那座刚上色的山
  useEffect(() => { if (active && ready && !focus && changed.current) { const n = nodeById.get(changed.current)!; changed.current = null; scene.current!.flyTo({ x: n.x, z: n.z * .7, y: n.h * .45, dist: 34, pitch: .33 }) } }, [active, ready, focus])

  const startWalk = (ids: string[], isChain: boolean) => {
    const s = scene.current!, no = ++walkNo.current, live = () => no === walkNo.current && scene.current === s; setWalk({ ids, at: 0, chain: isChain, over: false })
    setTimeout(() => { if (!live()) return; const n = nodeById.get(ids[0])!; s.flyTo({ x: n.x, z: 0, y: 3, dist: small() ? 58 : 50, pitch: .33 }); setTimeout(() => live() && s.tour(ids, isChain ? .46 : Math.max(.5, Math.min(1.5, 40 / ids.length)), i => { if (i < 0) return setWalk(w => w && { ...w, over: true }); if (i % (isChain ? 2 : 1) === 0) pluck(tone(ids[i]), .12); setWalk(w => w && { ...w, at: i }) }), 1500) }, 60)
  }
  const stopWalk = useCallback(() => { walkNo.current++; scene.current?.stopTour(); setWalk(null) }, [])

  useEffect(() => {
    if (!active || plain) return
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return; const s = scene.current; if (!s || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') { if (playing) s.skipIntro(); else if (walk) stopWalk(); else if (focus) go('') }
      else if (e.key === 'ArrowRight') s.pan(8); else if (e.key === 'ArrowLeft') s.pan(-8); else if (e.key === '+' || e.key === '=') s.zoom(.84); else if (e.key === '-') s.zoom(1.19)
      else if (e.key === '/') { e.preventDefault(); search.current?.focus() }
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [active, plain, playing, walk, focus, stopWalk])
  useEffect(() => { if (ready && !playing) scene.current?.sync() }, [ready, playing, walking])
  // 告诉场景哪些地方被界面占着，题签绕开
  useEffect(() => {
    const s = scene.current, r = root.current; if (!s || !r || !ready) return
    const read = () => { const o = r.getBoundingClientRect(); s.zones = [...r.querySelectorAll('[data-zone]')].map(e => e.getBoundingClientRect()).filter(b => b.width).map(b => [b.left - o.left - 6, b.top - o.top - 6, b.right - o.left + 6, b.bottom - o.top + 6]) }
    const t = setTimeout(read, 350); read(); addEventListener('resize', read); return () => { clearTimeout(t); removeEventListener('resize', read) }
  })

  const next = useMemo(() => [...graph.nodes].sort((a, b) => a.depth - b.depth || a.start - b.start).find(n => mastery[n.id] < .3 && n.prereqs.every(p => mastery[p] >= .3)), [mastery])
  if (plain) return <div style={{ display: active ? undefined : 'none' }}><PlainList mastery={mastery} /></div>
  const node = focus ? nodeById.get(focus)! : null, e = graph.eras[era], hot = hover && !focus ? nodeById.get(hover)! : null, cur = walk ? nodeById.get(walk.ids[walk.at])! : null, night = !!tr
  return <div ref={root} className={`sh${night ? ' night' : ''}${playing ? ' playing' : ''}${node && !walk ? ' open' : ''}`} style={active ? undefined : { display: 'none' }}>
    <canvas ref={canvas} role="img" aria-label="江山图：二百多座山沿时间排开。可以拖动，点一座山看它的前因后果。" />
    <div className="sh-labels" ref={layer} hidden={!ready} />
    {!ready && <div className="loading">展卷中</div>}
    {playing && <><div className="sh-cues" aria-live="polite">{CUES.map((c, i) => <p key={c} className={i <= cue ? 'on' : ''}>{c}</p>)}</div><button className="sh-skip" onClick={() => scene.current?.skipIntro()}>跳过</button></>}
    {ready && !playing && <>
      {!walk && <div className="sh-top" data-zone><Search inputRef={search} onGo={id => pick(id)} />{!night && <Threads on={threads} set={setThreads} />}</div>}
      {!night && <div className="sh-side" data-zone>
        {next && <button className="sh-text" onClick={() => pick(next.id)}>{seen && Object.keys(mastery).some(k => mastery[k] > 0) ? '接着学' : '从这里开始'}：{shortTitle(next.title)}</button>}
        <button className="sh-text" onClick={() => startWalk(longest(), true)}>看最长的一条因果链</button></div>}
      {!walk && <div className="sh-zoom" data-zone><button onClick={() => scene.current?.zoom(.78)} aria-label="推近">近</button><button onClick={() => scene.current?.zoom(1.28)} aria-label="拉远">远</button></div>}
      {!night && <div className="sh-foot" data-zone>
        <p className="sh-peek" aria-live="polite">{hot ? <><b>{hot.title}</b><span>{fmtSpan(hot)}</span>{hot.gist && <em>{hot.gist}</em>}</> : !touched ? <em>左右拖动展卷，点一座山，看它从哪里来、往哪里去</em> : <><b>{e.name}</b><span>{fmtSpan(e)}</span><em>{e.tagline}</em><a href={href(`era/${e.id}`)}>读时代导读</a></>}</p></div>}
      {!walk && <EraBar mastery={mastery} era={era} frame={frame} onGo={x => { pluck(Math.round(x / graph.width * 13)); if (focus) go(''); scene.current?.home(x) }} />}
      {node && !walk && <Panel node={node} dir={dir} gens={gens} maxGen={maxGen} mastery={mastery} setDir={d => { setDir(d); setGens(2) }} setGens={setGens} onJump={id => pick(id)} onClose={() => pick(null)} onWalk={ids => startWalk(ids, false)} />}
      {walk && cur && <div className="sh-walk" data-zone><p className="sh-count">{walk.chain ? `第 ${walk.at} 环，共 ${walk.ids.length - 1} 环` : `第 ${walk.at + 1} 处，共 ${walk.ids.length} 处`}</p><h2 key={cur.id}>{cur.title}</h2><p>{fmtSpan(cur)}</p>
        <div>{walk.over && <button className="sh-btn" onClick={() => startWalk(walk.ids, walk.chain)}>再走一遍</button>}<button className="sh-btn line" onClick={stopWalk}>{walk.chain ? '回到白天' : walk.over ? '回到说明' : '停下'}</button></div></div>}
    </>}
  </div>
}

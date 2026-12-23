import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as RKE, type PointerEvent as RPE } from 'react'
import { eraById, graph, img, nodeById, relics } from '../../lib/data'
import { href } from '../../lib/router'
import { chimeDone, pluck } from '../../lib/sound'
import { eraMastery, RANKS, useStore } from '../../lib/store'
import type { Relic } from '../../lib/types'
import { useMastery } from '../../ui/useMastery'
import type { Seen } from './Choice'
import { streakDays, unlocked } from './logic'
import { Peak, tall, useFlag } from './shared'
import './treasury.css'

// at：按器形配格子，高的站高格，宽的躺长格。顺序对应 relics.json 里同一架的先后
const CASES: { name: string; note: string; eras: string[]; at: string }[] = [
  { name: '上古格', note: '史前到秦汉', eras: ['pre', 'xsz', 'cq', 'qh'], at: 'adebcfgh' },
  { name: '中古格', note: '魏晋到元', eras: ['wj', 'st', 'ls', 'yu'], at: 'abcfdegh' },
  { name: '近世格', note: '明到当代', eras: ['mi', 'qi', 'wq', 'mg', 'gh'], at: 'abcdefghij' },
]
const pct = (v: number) => `${Math.round(v * 100)}%`
/** 文物图；图没到时改成一方刻着器名的拓片，不留空洞。 */
function Piece({ r, className = '' }: { r: Relic; className?: string }) {
  const [bad, setBad] = useState(false)
  return bad ? <span className={`tr-named ${className}`} role="img" aria-label={r.name}>{r.name.replace(/[《》]/g, '')}</span>
    : <img className={className} src={img(`relic/${r.id}.webp`)} alt="" draggable={false} decoding="async" onError={() => setBad(true)} />
}

export default function Treasury() {
  const m = useMastery(), [seen, setSeen] = useFlag<string[]>('play.relics.seen', []), [open, setOpen] = useState<string | null>(null)
  const eras = useMemo(() => Object.fromEntries(graph.eras.map(e => [e.id, eraMastery(m, e.id)])), [m])
  const got = useMemo(() => new Set(relics.filter(r => unlocked(m[r.node] ?? 0, eras[r.era] ?? 0)).map(r => r.id)), [m, eras])
  const show = (id: string) => { setOpen(id); if (got.has(id) && !seen.includes(id)) { setSeen([...seen, id]); chimeDone() } else pluck(got.has(id) ? 5 : 0) }
  const cur = relics.find(r => r.id === open)
  return <div className="tr">
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden><filter id="play-rub" colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
      <feColorMatrix in="SourceGraphic" type="matrix" values=".33 .5 .17 0 0  .33 .5 .17 0 0  .33 .5 .17 0 0  0 0 0 1 0" result="g" />
      <feGaussianBlur in="g" stdDeviation=".7" result="s" /><feConvolveMatrix in="s" order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" divisor="1" preserveAlpha="true" result="e" />
      <feColorMatrix in="e" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  5 0 0 0 .13" result="a" />
      <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="4" /><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.4 -.45" result="n" />
      <feComposite in="a" in2="n" operator="in" result="an" /><feComposite in="an" in2="SourceAlpha" operator="in" result="cut" />
      <feFlood style={{ floodColor: 'var(--silk-lt)' }} /><feComposite in2="cut" operator="in" />
    </filter></svg>
    <header className="tr-head"><h1>图鉴</h1><p>{got.size ? `已揭开${got.size}件，还有${relics.length - got.size}件蒙着拓片。` : '二十六件文物，眼下都还蒙着拓片。'}学通一座山，对应的那件就会现出真容。</p><button className="play-link" onClick={() => document.getElementById('my-scroll')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>看我的画卷</button></header>
    {CASES.map((c, k) => { const list = relics.filter(r => c.eras.includes(r.era)); return <section key={c.name} className={`tr-case is-${k + 1}`} aria-label={c.name}>
      {list.map((r, i) => { const on = got.has(r.id); return <button key={r.id} className={`tr-cell ${on ? '' : 'is-rub'}`} style={{ gridArea: c.at[i] }} onClick={() => show(r.id)} aria-haspopup="dialog">
        <Piece r={r} /><span className="tr-tag"><b>{r.name}</b>{!on && <i>学「{nodeById.get(r.node)?.title}」揭开</i>}</span>{on && !seen.includes(r.id) && <em>新得</em>}</button> })}
      <div className="tr-plate" style={{ gridArea: 'l' }}><h2>{c.name}</h2><p>{c.note}，{list.filter(r => got.has(r.id)).length ? `已揭开${list.filter(r => got.has(r.id)).length}件` : '都还没揭开'}</p></div>
    </section> })}
    <p className="tr-fine">图为示意绘制，形制以馆藏实物为准。</p>
    <MyScroll m={m} eras={eras} got={got.size} />
    {cur && <Viewer key={cur.id} r={cur} on={got.has(cur.id)} node={m[cur.node] ?? 0} era={eras[cur.era] ?? 0} close={() => setOpen(null)} step={d => { const l = got.has(cur.id) ? relics.filter(r => got.has(r.id)) : relics; show(l[(l.indexOf(cur) + d + l.length) % l.length].id) }} />}
  </div>
}

/** 拿起来看：指针往哪边，器物就往哪边侧；放大镜打开后改为移动镜片。 */
function Viewer({ r, on, node, era, close, step }: { r: Relic; on: boolean; node: number; era: number; close: () => void; step: (d: number) => void }) {
  const dlg = useRef<HTMLDialogElement>(null), stage = useRef<HTMLDivElement>(null), [lens, setLens] = useState(false), at = useRef({ x: .36, y: .4 }), url = img(`relic/${r.id}.webp`)
  const [has, setHas] = useState(false)
  useEffect(() => { const i = new Image(); i.onload = () => setHas(true); i.src = url }, [url])
  useEffect(() => { const d = dlg.current!; if (!d.open) d.showModal(); const o = document.documentElement.style; o.overflow = 'hidden'; return () => { o.overflow = '' } }, [])
  const set = (x: number, y: number) => { at.current = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }; const s = stage.current?.style; s?.setProperty('--x', at.current.x.toFixed(3)); s?.setProperty('--y', at.current.y.toFixed(3)) }
  useEffect(() => set(lens ? .5 : .36, lens ? .45 : .4), [lens])
  const move = (e: RPE<HTMLDivElement>) => { const b = e.currentTarget.firstElementChild!.getBoundingClientRect(); set((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height) }
  const key = (e: RKE) => { const d = { ArrowLeft: [-.08, 0], ArrowRight: [.08, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08] }[e.key]; if (d) { e.preventDefault(); set(at.current.x + d[0], at.current.y + d[1]) } }
  const n = nodeById.get(r.node)
  return <dialog ref={dlg} className={`tv ${on ? '' : 'is-rub'}`} aria-labelledby="tv-name" onClose={close} onClick={e => { if (e.target === e.currentTarget) dlg.current?.close() }}>
    <div className={`tv-stage ${lens ? 'is-lens' : ''}`} ref={stage} tabIndex={0} role="group" aria-label={on ? `${r.name}，方向键可以${lens ? '移动放大镜' : '转动器物'}` : `${r.name}的拓片`} onPointerMove={move} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerLeave={() => !lens && set(.36, .4)} onKeyDown={key}>
      <div className="tv-spot">
        <div className="tv-body" key={String(on)}>
          {on && has && Array.from({ length: 9 }, (_, i) => <img key={i} className="tv-edge" src={url} alt="" style={{ transform: `translateZ(${-(9 - i) * 2.6}px)` }} />)}
          <Piece r={r} className="tv-face" />
          {on && has && <span className="tv-gloss" style={{ '--m': `url("${url}")` } as CSSProperties} />}
        </div>
        {lens && has && <span className="tv-lens" style={{ '--m': `url("${url}")` } as CSSProperties} />}
      </div>
      <span className="tv-plinth" aria-hidden />
    </div>
    <div className="tv-text">
      <p className="tv-age">{r.age}</p><h2 id="tv-name">{r.name}</h2>
      {on ? <><p className="tv-desc">{r.desc}</p><dl><div><dt>藏地</dt><dd>{r.home}</dd></div>{n && <div><dt>出处</dt><dd><a className="play-link" href={href(`node/${r.node}`)}>读「{n.title}」</a></dd></div>}</dl></>
        : <><p className="tv-desc">还只有一张拓片。把「{n?.title}」这座山设色到 65%，或者把{eraById.get(r.era)?.name}整个时代学到一半，就能看见它的颜色。</p>
          <dl><div><dt>这座山</dt><dd>{pct(node)}</dd></div><div><dt>{eraById.get(r.era)?.name}</dt><dd>{pct(era)}</dd></div></dl><a className="btn" href={href(`node/${r.node}`)}>去学「{n?.title}」</a></>}
      <div className="tv-act">{on && has && <button className="play-link" aria-pressed={lens} onClick={() => setLens(!lens)}>{lens ? '放下放大镜' : '拿放大镜看'}</button>}<button className="play-link" onClick={() => step(-1)}>上一件</button><button className="play-link" onClick={() => step(1)}>下一件</button><button className="play-link" onClick={() => dlg.current?.close()}>{on ? '放回去' : '关上'}</button></div>
      <small>图为示意绘制，形制以馆藏实物为准。</small>
    </div>
  </dialog>
}

function MyScroll({ m, eras, got }: { m: Record<string, number>; eras: Record<string, number>; got: number }) {
  const { read, attempts, exams, rank, flags, reset } = useStore(), [ask, setAsk] = useState(false), keep = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (ask) keep.current?.focus() }, [ask])
  const tries = Object.values(attempts), days = streakDays(useStore(s => s.days).map(d => +new Date(d + 'T12:00')), Date.now())
  const reads = Object.keys(read).length, right = tries.filter(a => a.right).length, full = graph.nodes.filter(n => m[n.id] >= .65).length
  const wins = flags['play.chain.wins'] as number ?? 0, best = flags['play.chain.best'] as number ?? 0, run = flags['play.scroll.run'] as number ?? 0, letters = Object.values(flags['play.choice.seen'] as Record<string, Seen> ?? {})
  const blank = !reads && !tries.length, any = !blank || wins > 0 || run > 0 || letters.length > 0 || exams.length > 0
  const back = useMemo(() => [...graph.nodes].sort((a, b) => a.z - b.z), [])
  return <section className="my" id="my-scroll" aria-labelledby="my-h">
    <h2 id="my-h">我的画卷</h2>
    <div className="my-roll" tabIndex={0} role="group" aria-label="十三个时代的设色进度，可左右滚动"><div className="my-paint" style={{ '--w': graph.width } as CSSProperties}>
      <div className="my-hills" aria-hidden>{back.map(n => <Peak key={n.id} id={n.id} mode="color" style={{ left: `${n.x / graph.width * 100}%`, bottom: `${(11 - n.z) * 1.5}px`, height: 34 + 58 * tall(n.id), filter: m[n.id] > .98 ? undefined : `grayscale(${(1 - m[n.id]).toFixed(2)}) brightness(${(1 + .22 * (1 - m[n.id])).toFixed(2)})` }} />)}</div>
      {graph.eras.map(e => <a key={e.id} href={href(`era/${e.id}`)} style={{ left: `${e.x0 / graph.width * 100}%`, width: `${(e.x1 - e.x0) / graph.width * 100}%` }}><b>{e.name.replace('三国两晋南北朝', '魏晋南北朝')}</b><i>{pct(eras[e.id])}</i></a>)}
    </div></div>
    <div className="my-note"><span className="my-seal"><span className="sr-only">功名：</span>{RANKS[rank]}</span>
      <div>{blank ? <p>这一卷还是墨稿。每读完一篇讲解，山就染上第一层颜色；再答对三道题，颜色就上满了。<a className="play-link" href={href('node/pre-farm')}>从「农业起源」读起</a></p>
        : <p>连续学了<b>{days}</b>天。{graph.nodes.length} 座山里读过<b>{reads}</b>座，学通<b>{full}</b>座，答对<b>{right}</b>道题，揭开<b>{got}</b>件文物。</p>}
        {(wins > 0 || run > 0 || letters.length > 0) && <p>{wins > 0 && <>补通<b>{wins}</b>条江，最长连通<b>{best}</b>条。</>}{letters.length > 0 && <>拆过<b>{letters.length}</b>封密信，<b>{letters.filter(s => s.same).length}</b>次和古人想到一起。</>}{run > 0 && <>排卷最长一气放对<b>{run}</b>座。</>}</p>}</div>
      {any && <div className="my-reset">{ask ? <div role="alertdialog" aria-label="确认清空进度"><p>设色、答题、功名和推演纪录会一起清掉，找不回来。</p><button className="btn" ref={keep} onClick={() => setAsk(false)}>留着</button><button className="btn ghost" onClick={() => { reset(); setAsk(false); pluck(0) }}>确定清空</button></div>
        : <button className="play-link" onClick={() => setAsk(true)}>清空进度</button>}</div>}
    </div>
  </section>
}

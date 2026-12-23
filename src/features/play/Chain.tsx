import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPE } from 'react'
import { createPortal } from 'react-dom'
import { href } from '../../lib/router'
import { chimeDone, chimeRight, chimeWrong, pluck } from '../../lib/sound'
import { fits, makeChain, misfit, rng, TIERS, waterReach } from './logic'
import { GameBar, GiltFilter, ix, Outline, Peak, q, river, tall, title, useFlag, usePeakRatio, useSize, yearOf, yr } from './shared'

interface Spot { x: number; y: number; w: number; h: number; side: 'top' | 'left' | 'right' }
/** 山脚的位置。横屏从左上流到右下，竖屏左右折着往下流。缺口统一用同一个轮廓，不泄露答案。 */
function layout(shown: (string | null)[], chain: string[], W: number, H: number, ratio: (id: string) => number): Spot[] {
  const n = chain.length, thin = W < 700, step = thin ? H / n : W * .81 / (n - 1)
  return shown.map((id, i) => {
    const r = id ? ratio(id) : 1.25, maxW = thin ? 138 : Math.min(300, step * .94), want = thin ? step * .84 : H * (id ? .34 + .22 * tall(id) : .38), h = Math.min(want, maxW / r)
    return thin ? { x: W * (i % 2 ? .77 : .23), y: step * (i + 1) - 12, w: h * r, h, side: i % 2 ? 'left' : 'right' }
      : { x: W * .095 + step * i, y: H * (.58 + .3 * i / (n - 1)) + (i % 2 ? H * .045 : -H * .025), w: h * r, h, side: 'top' }
  })
}
const why = (a: string, b: string) => ix.edge.get(`${a}>${b}`)?.why || `这一段的说明还没写到。先记住先后：${q(a)}起于${yr(ix.node.get(a)!.start)}，${q(b)}起于${yr(ix.node.get(b)!.start)}。`
const list = (ids: string[]) => ids.map(q).join('')

function askText(chain: string[], i: number) {
  if (i === 0) return `源头不见了。流到${q(chain[1])}的水，是从哪座山来的？`
  if (i === chain.length - 1) return `${q(chain[i - 1])}的水流到这里就没了下文。它直接流向哪座山？`
  return `${q(chain[i - 1])}的水断在这里，下游的${q(chain[i + 1])}等着水。中间缺了哪座山？`
}
function wrongText(chain: string[], i: number, c: string) {
  const m = misfit(ix, chain, i, c), prev = chain[i - 1], next = chain[i + 1], y = (id: string) => yr(ix.node.get(id)!.start)
  const src = m.from.length ? `它的水来自${list(m.from)}` : '它自己就是源头', dst = m.to.length ? `往下流向${list(m.to)}` : '往下没有直接流到别的山'
  switch (m.kind) {
    case 'late': return `${q(c)}起于${y(c)}，比下游的${q(next)}（${y(next).trim()}）还晚。水不能倒流。`
    case 'early': return `${q(c)}起于${y(c)}，比上游的${q(prev)}（${y(prev).trim()}）还早，不靠这股水。`
    case 'no-out': return prev ? `${q(prev)}的水确实流到${q(c)}，可它${dst}，到不了${q(next)}。` : `${q(c)}${dst}，不直接通到${q(next)}。`
    case 'no-in': return next ? `${q(c)}确实通向${q(next)}，可${src}，不是${q(prev)}。` : `${q(c)}接不上：${src}，不直接来自${q(prev)}。`
    default: return `两头都不挨着。${q(c)}这座山，${src}，${dst}。`
  }
}
type Msg = { tone: 'ask' | 'bad'; text: string } | { tone: 'good'; pairs: [string, string][] }

export function Chain({ seed }: { seed: number }) {
  const [level, setLevel] = useFlag('play.chain.level', 0), [streak, setStreak] = useFlag('play.chain.streak', 0)
  const [best, setBest] = useFlag('play.chain.best', 0), [wins, setWins] = useFlag('play.chain.wins', 0)
  const recent = useRef<string[]>([]), first = useRef(true)
  const deal = useCallback((s: number, lv: number) => {
    const r = makeChain(ix, TIERS[lv], rng(s), new Set(recent.current)); recent.current = [...recent.current, ...r.chain].slice(-18)
    return { ...r, tier: TIERS[lv] }
  }, [])
  const [round, setRound] = useState(() => deal(seed, Math.min(level, 4)))
  const blank = (r: typeof round) => r.chain.map((id, i) => r.holes.includes(i) ? null : id)
  const [shown, setShown] = useState<(string | null)[]>(() => blank(round))
  const [active, setActive] = useState(round.holes[0])
  const [bad, setBad] = useState<string[]>([]), [given, setGiven] = useState(false)
  const [msg, setMsg] = useState<Msg>({ tone: 'ask', text: askText(round.chain, round.holes[0]) })
  const [shake, setShake] = useState(0), [drag, setDrag] = useState<{ id: string; x: number; y: number; over: number } | null>(null)
  const [box, { w, h }] = useSize<HTMLDivElement>(), nextBtn = useRef<HTMLButtonElement>(null), press = useRef<{ id: string; x: number; y: number; on: boolean } | null>(null)
  const { chain, holes, pool, tier } = round, solved = shown.every(Boolean), reach = waterReach(shown)
  const ratio = usePeakRatio(), spots = w ? layout(shown, chain, w, h, ratio) : [], thin = w < 700
  const segs = useMemo(() => {
    if (!w) return null
    const p = layout(chain, chain, w, h, () => 1.25).map((s, i) => [s.x, s.y + (w < 700 ? 0 : i ? 6 : -3)] as [number, number]), y = p[p.length - 1][1]
    return river([...p, w < 700 ? [w * .5, h + 6] : [w + 30, Math.min(y + h * .05, h - 32)]], w < 700)   // 最后一段是出山的水，全补通了才有
  }, [chain, w, h])
  const lastReach = useRef(reach); useEffect(() => { lastReach.current = reach }, [reach])

  const next = () => {
    const r = deal(Math.floor(Math.random() * 2 ** 31), Math.min(level, 4))
    lastReach.current = -1; setRound(r); setShown(blank(r)); setActive(r.holes[0]); setBad([]); setGiven(false); setMsg({ tone: 'ask', text: askText(r.chain, r.holes[0]) }); pluck(4)
  }
  const aim = (i: number) => { setActive(i); setMsg({ tone: 'ask', text: askText(chain, i) }) }
  const put = (id: string, i: number) => {
    if (solved || shown[i] || bad.includes(`${i}:${id}`) || shown.includes(id)) return
    if (!fits(ix, chain, i, id)) {
      setBad(b => [...b, `${i}:${id}`]); setActive(i); setMsg({ tone: 'bad', text: wrongText(chain, i, id) }); setShake(s => s + 1); setStreak(0); chimeWrong(); return
    }
    const now = shown.map((s, k) => k === i ? id : s), left = holes.filter(k => !now[k])
    setShown(now); setMsg({ tone: 'good', pairs: [[chain[i - 1], id], [id, chain[i + 1]]].filter((p): p is [string, string] => !!p[0] && !!p[1]) })
    if (left.length) { chimeRight(); setActive(left[0]); return }
    chimeDone(); setWins(wins + 1)
    if (!bad.length) { const s = streak + 1; setStreak(s); if (s > best) setBest(s); if (s % 2 === 0 || level === 0) setLevel(Math.min(4, level + 1)) }
    else if (bad.length > 2) setLevel(Math.max(0, level - 1))
  }
  const giveUp = () => { setGiven(true); setShown([...chain]); setStreak(0); setLevel(Math.max(0, level - 1)); pluck(0) }
  useEffect(() => { if (first.current) { first.current = false; return } if (solved) nextBtn.current?.focus({ preventScroll: true }) }, [solved])
  // 手机上说明一长，下一个缺口会被候选栏盖住，把它露出来
  useEffect(() => { if (msg.tone !== 'ask' && thin && !solved) box.current?.querySelector('.ch-gap.is-active')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [msg])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (solved || e.metaKey || e.ctrlKey || e.altKey) return
      const k = +e.key; if (k >= 1 && k <= pool.length) return put(pool[k - 1], active)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const l = holes.filter(i => !shown[i]), j = l.indexOf(active) + (e.key === 'ArrowLeft' ? -1 : 1); aim(l[(j + l.length) % l.length]); e.preventDefault() }
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  })
  // 拖山：按下先记着，挪动超过 6px 才算拖，否则当点选
  const near = (x: number, y: number) => {
    const r = box.current!.getBoundingClientRect(); let hit = -1, d0 = 130
    for (const i of holes) if (!shown[i]) { const s = spots[i], d = Math.hypot(r.left + s.x - x, r.top + s.y - s.h / 2 - y); if (d < d0) { d0 = d; hit = i } }
    return hit
  }
  const down = (id: string) => (e: RPE) => { if (e.button) return; press.current = { id, x: e.clientX, y: e.clientY, on: false }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: RPE) => { const p = press.current; if (!p) return; if (!p.on && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return; p.on = true; setDrag({ id: p.id, x: e.clientX, y: e.clientY, over: near(e.clientX, e.clientY) }) }
  const up = (e: RPE) => { const p = press.current; if (p?.on) { const i = near(e.clientX, e.clientY); if (i >= 0) put(p.id, i); setTimeout(() => { press.current = null }) } else press.current = null; setDrag(null) }
  const cancel = () => { press.current = null; setDrag(null) }

  return <div className={`ch ${solved ? 'is-solved' : ''}`}>
    <GiltFilter />
    <GameBar name="断流补江"><span>水势<b>{tier.name}</b></span><span>连通<b>{streak}</b></span><span>最长<b>{best}</b></span></GameBar>
    <div className="ch-scene" ref={box} style={{ '--n': chain.length } as CSSProperties}>
      {segs && <svg key={chain.join()} className={`ch-river ${thin ? 'is-thin' : ''}`} width={w} height={h} aria-hidden>
        {!thin && <path className="ch-moat" d={segs.bank} />}
        {segs.segs.map((strands, i) => {
          const full = i < reach || solved, half = i === reach && !solved, out = i === chain.length - 1
          return <g key={i} style={{ '--d': `${Math.max(0, i - Math.max(0, lastReach.current)) * .55}s` } as CSSProperties}>
            {!out && <><path className="ch-bed" d={strands[0]} /><path className="ch-bed" d={strands[strands.length - 1]} /></>}
            {strands.map((d, k) => <path key={k} className="ch-water" d={d} pathLength={1} style={{ strokeDashoffset: full ? 0 : half ? .6 + ((k * 7) % 5) * .035 : 1 }} />)}
            {full && [1, 3].map(k => <path key={k} className="ch-glint" d={strands[k]} pathLength={1} style={{ animationDelay: `calc(var(--d) + ${k * .4}s)` }} />)}
          </g>
        })}
      </svg>}
      {spots.map((s, i) => {
        const id = shown[i], hole = holes.includes(i), wet = i <= reach
        const box = { left: s.x, top: s.y, '--w': `${s.w}px`, '--h': `${s.h}px`, '--row': `${h / chain.length}px`, '--rest': `${w - (w * .23 + 72)}px` } as CSSProperties
        if (!id) return <button key={i} className={`ch-spot ch-gap at-${s.side} ${i === active ? 'is-active' : ''} ${drag?.over === i ? 'is-over' : ''}`} style={box} onClick={() => aim(i)} aria-pressed={i === active}
          aria-label={askText(chain, i)}><span key={i === active ? shake : 0} className={i === active && msg.tone === 'bad' ? 'ch-shape is-shaking' : 'ch-shape'}><Outline dashed /></span><span className="ch-name"><b>缺</b></span></button>
        const inner = <><Peak id={id} mode="gilt" className="ch-shape" /><span className="ch-name"><b>{title(id)}</b><i>{yearOf(ix.node.get(id)!.start)}</i></span></>
        const cls = `ch-spot at-${s.side} ${hole ? 'was-gap' : ''} ${wet ? 'is-wet' : ''}`
        return solved ? <a key={i} className={cls} style={box} href={href(`node/${id}`)}>{inner}</a> : <div key={i} className={cls} style={box}>{inner}</div>
      })}
    </div>
    {solved ? <section className="ch-tale" aria-live="polite">
      <div className="ch-tale-head"><h2>{given ? '这条江原来这样流' : bad.length ? '江水通了' : '一次补通'}</h2>
        <div className="ch-tale-act"><button className="btn" ref={nextBtn} onClick={next}>下一条江</button><a className="play-link" href={href(`?focus=${chain[chain.length - 1]}`)}>到江山图里溯源</a></div></div>
      <ol style={{ '--n': chain.length - 1 } as CSSProperties}>{chain.slice(1).map((id, i) => <li key={id} className={holes.includes(i) || holes.includes(i + 1) ? 'is-key' : ''}><h3>{title(chain[i])}<span>流向</span>{title(id)}</h3><p>{why(chain[i], id)}</p></li>)}</ol>
    </section> : <section className="ch-tray">
      <div className={`ch-msg is-${msg.tone}`} aria-live="polite">
        {msg.tone === 'good' ? <>{msg.pairs.map(([a, b]) => <p key={a}><b>{title(a)}<span>流向</span>{title(b)}</b>{why(a, b)}</p>)}</> : <p>{msg.text}</p>}
        <button className="play-link" onClick={giveUp}>看答案</button>
      </div>
      <div className="ch-pool" style={{ '--n': pool.length } as CSSProperties} role="group" aria-label="可以搬回去的山">
        {pool.map((id, k) => {
          const used = shown.includes(id), no = bad.includes(`${active}:${id}`)
          return <button key={id} className={`ch-pick ${used ? 'is-used' : ''} ${no ? 'is-no' : ''} ${drag?.id === id ? 'is-away' : ''}`} disabled={used} aria-disabled={no} onPointerDown={down(id)} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
            onClick={() => { if (!press.current?.on) put(id, active) }}>
            <Peak id={id} mode="gilt" /><span><b>{title(id)}</b>{tier.years && <i>{yearOf(ix.node.get(id)!.start)}</i>}</span><kbd aria-hidden>{k + 1}</kbd></button>
        })}
      </div>
    </section>}
    {drag && createPortal(<div className="ch-drag" style={{ left: drag.x, top: drag.y }}><Peak id={drag.id} mode="gilt" /><b>{title(drag.id)}</b></div>, document.body)}
  </div>
}

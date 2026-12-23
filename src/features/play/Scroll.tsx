import { Fragment, useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { createPortal } from 'react-dom'
import { href } from '../../lib/router'
import { chimeDone, chimeRight, chimeWrong, pluck } from '../../lib/sound'
import { isRightSlot, makeDeck, rng, slotFor, SPANS, type Span } from './logic'
import { GameBar, ix, Peak, q, tall, title, useFlag, yearOf, yr } from './shared'

export type Bests = Record<string, number>
interface Laid { id: string; ok: boolean }
interface Table { span: Span; laid: Laid[]; hand: string | null; queue: string[]; lives: number; told: boolean; hits: number }
const start = (id: string) => ix.node.get(id)!.start
const LIVES = 3

export function Scroll({ seed }: { seed: number }) {
  const [spanId, setSpanId] = useFlag('play.scroll.span', 'far'), [bests, setBests] = useFlag<Bests>('play.scroll.best', {}), [longest, setLongest] = useFlag('play.scroll.run', 0)
  const [run, setRun] = useState(0), recent = useRef<string[]>([])
  const deal = (span: Span, s: number): Table => {
    const deck = makeDeck(ix, span, rng(s), new Set(recent.current)); recent.current = [...recent.current, ...deck].slice(-30)
    return { span, laid: [{ id: deck[0], ok: true }], hand: deck[1], queue: deck.slice(2), lives: LIVES, told: false, hits: 0 }
  }
  const [t, setT] = useState(() => deal(SPANS.find(s => s.id === spanId) ?? SPANS[0], seed))
  const [slot, setSlot] = useState(1), [keys, setKeys] = useState(false), [note, setNote] = useState(''), [shake, setShake] = useState(0), [fresh, setFresh] = useState('')
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null), press = useRef<{ x: number; y: number; on: boolean } | null>(null)
  const roll = useRef<HTMLDivElement>(null), again = useRef<HTMLButtonElement>(null)
  const total = t.span.cards - 1, over = !t.hand, years = t.laid.map(l => start(l.id))

  const open = (span: Span) => { setSpanId(span.id); setT(deal(span, Math.floor(Math.random() * 2 ** 31))); setSlot(1); setNote(''); setFresh(''); setKeys(false); pluck(3) }
  const finish = (hits: number, whole: boolean) => { if (hits > (bests[t.span.id] ?? 0)) setBests({ ...bests, [t.span.id]: hits }); if (whole) chimeDone() }
  const put = (k: number) => {
    const id = t.hand; if (!id) return
    if (!isRightSlot(years, start(id), k)) {
      const at = slotFor(years, start(id)), a = t.laid[at - 1], b = t.laid[at], where = a && b ? `在${q(a.id)}之后、${q(b.id)}之前` : a ? `比${q(a.id)}还晚` : `比${q(b.id)}还早`
      setShake(s => s + 1); setNote(`${q(id)}起于${yr(start(id))}，${where}。${t.told ? '再看一眼。' : '放回该在的地方，它留作墨稿。'}`); chimeWrong(); setRun(0)
      if (!t.told) setT({ ...t, told: true, lives: t.lives - 1 })
      return
    }
    const laid = [...t.laid]; laid.splice(k, 0, { id, ok: !t.told })
    const hits = t.hits + (t.told ? 0 : 1), dead = t.lives <= 0, nextHand = dead ? null : t.queue[0] ?? null
    if (!t.told) { const r = run + 1; setRun(r); if (r > longest) setLongest(r); chimeRight() } else pluck(2)
    setNote(t.told ? '' : `${yearOf(start(id))}，放对了。`); setFresh(id)
    setT({ ...t, laid, hand: nextHand, queue: t.queue.slice(1), told: false, hits }); setSlot(s => Math.min(s, laid.length))
    if (!nextHand) finish(hits, !dead)
  }
  useEffect(() => { roll.current?.querySelector('.is-fresh')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }, [fresh])
  useEffect(() => { if (over) again.current?.focus({ preventScroll: true }) }, [over])
  useEffect(() => { if (keys) roll.current?.querySelector(`[data-slot="${slot}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, [slot, keys])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (over || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { setKeys(true); setSlot(s => Math.max(0, Math.min(t.laid.length, s + (e.key === 'ArrowLeft' ? -1 : 1)))); e.preventDefault() }
      else if (e.key === 'Enter' && keys && !(e.target as HTMLElement).closest?.('a, button')) { put(slot); e.preventDefault() }
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  })
  const nearest = (x: number, y: number) => {
    const r = roll.current!.getBoundingClientRect(); if (y > r.bottom + 40 || y < r.top - 60) return -1
    let hit = -1, d0 = Infinity
    roll.current!.querySelectorAll<HTMLElement>('[data-slot]').forEach(el => { const b = el.getBoundingClientRect(), d = Math.abs(b.left + b.width / 2 - x); if (d < d0) { d0 = d; hit = +el.dataset.slot! } })
    return hit
  }
  const down = (e: RPE) => { if (e.button) return; press.current = { x: e.clientX, y: e.clientY, on: false }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: RPE) => {
    const p = press.current; if (!p) return
    if (!p.on && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
    p.on = true; setKeys(false); setDrag({ x: e.clientX, y: e.clientY })
    const k = nearest(e.clientX, e.clientY); setSlot(k)
    // 拖到卷边就让长卷自己走
    const r = roll.current!.getBoundingClientRect(); if (e.clientX > r.right - 50) roll.current!.scrollLeft += 14; else if (e.clientX < r.left + 50) roll.current!.scrollLeft -= 14
  }
  const up = (e: RPE) => { const p = press.current; press.current = null; setDrag(null); if (p?.on) { const k = nearest(e.clientX, e.clientY); if (k >= 0) put(k); else setSlot(1) } }
  const lit = drag || keys ? slot : -1

  return <div className="sc">
    <GameBar name="时序排卷"><div className="sc-spans" role="group" aria-label="卷子的跨度">{SPANS.map(s => <button key={s.id} aria-pressed={s.id === t.span.id} title={s.note} onClick={() => open(s)}>{s.name}</button>)}</div><span>连对<b>{run}</b></span><span>最长<b>{longest}</b></span></GameBar>
    <div className="sc-scroll">
      <div className="sc-rod" aria-hidden />
      <div className="sc-silk" ref={roll}>
        <div className="sc-paint" role="list" aria-label="长卷，左早右晚">
          <span className="sc-end" aria-hidden>早</span>
          {Array.from({ length: t.laid.length + 1 }, (_, k) => <Fragment key={k === 0 ? 'head' : t.laid[k - 1].id}>
            {k > 0 && (() => { const l = t.laid[k - 1], n = ix.node.get(l.id)!; return <a role="listitem" className={`sc-item ${l.ok ? '' : 'is-ink'} ${l.id === fresh ? 'is-fresh' : ''}`} href={href(`node/${l.id}`)} onClick={e => { if (!over) e.preventDefault() }} tabIndex={over ? 0 : -1} style={{ '--t': tall(l.id) } as React.CSSProperties}>
              <b>{n.title}</b><Peak id={l.id} mode={l.ok ? 'color' : 'ink'} /><i>{yearOf(n.start)}</i></a> })()}
            {!over && <button data-slot={k} className={`sc-slot ${lit === k ? 'is-lit' : ''}`} onClick={() => put(k)} onFocus={() => setSlot(k)}
              aria-label={k === 0 ? `插到最前面，${title(t.laid[0].id)}之前` : k === t.laid.length ? `插到最后面，${title(t.laid[k - 1].id)}之后` : `插在${title(t.laid[k - 1].id)}和${title(t.laid[k].id)}之间`} />}
          </Fragment>)}
          <span className="sc-end" aria-hidden>晚</span>
        </div>
      </div>
      <div className="sc-rod" aria-hidden />
    </div>
    {t.hand ? <div className="sc-hand">
      <div className="sc-side"><p className={`sc-note ${t.told ? 'is-bad' : ''}`} aria-live="polite">{note || (t.laid.length < 2 ? `${t.span.note}。看开始的那一年，左边早，右边晚。` : '它该插在哪里？')}</p></div>
      <button key={`${t.hand}${shake}`} className={`sc-card ${shake && t.told ? 'is-shaking' : ''} ${drag ? 'is-away' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; setDrag(null) }} aria-label={`手里这座：${title(t.hand)}${t.told ? '，' + yearOf(start(t.hand)) : ''}。按左右键选位置，回车插入`} onClick={() => keys && put(slot)}>
        <Peak id={t.hand} mode="ink" /><b>{title(t.hand)}</b><i>{t.told ? yearOf(start(t.hand)) : '哪一年？'}</i></button>
      <div className="sc-count"><p><span className="sc-marks" role="img" aria-label={`还能错 ${t.lives} 次`}>{Array.from({ length: LIVES }, (_, i) => <i key={i} className={i < t.lives ? '' : 'is-gone'} />)}</span>{t.lives ? `还能错 ${t.lives} 次` : '放好这座就合卷'}</p><p>还剩 {t.queue.length + 1} 座</p></div>
    </div> : <div className="sc-done" aria-live="polite">
      <span className="sc-seal" aria-hidden>{t.hits === total ? '一气呵成' : t.lives > 0 ? '卷成' : '半卷'}</span>
      <div><h2>{t.hits === total ? '整卷无误' : t.lives > 0 ? `放对${t.hits}座，留了${total - t.hits}座墨稿` : `错满三次，卷子停在第${t.laid.length}座`}</h2>
        <p>「{t.span.name}」的最好成绩是 {Math.max(bests[t.span.id] ?? 0, t.hits)} 座，一共 {total} 座。{t.hits < total ? '墨色的山可以点进去读，记住它为什么发生在那时候。' : t.span.id !== 'near' ? '试试跨度更小的卷子，山和山挨得更近。' : '两三个时代之内的先后你都分得清了。'}</p>
        <div className="sc-act"><button className="btn" ref={again} onClick={() => open(t.span)}>再展一卷</button>{t.hits === total && t.span.id !== 'near' && <button className="btn ghost" onClick={() => open(SPANS[SPANS.indexOf(t.span) + 1])}>换「{SPANS[SPANS.indexOf(t.span) + 1].name}」</button>}</div></div>
    </div>}
    {drag && t.hand && createPortal(<div className="sc-drag" style={{ left: drag.x, top: drag.y }}><Peak id={t.hand} mode="ink" /><b>{title(t.hand)}</b></div>, document.body)}
  </div>
}

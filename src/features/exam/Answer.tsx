import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Question } from '../../lib/types'
import { type Ans, cn, connect, layoutOf, markOption, move } from './grade'

/** 键盘处理交给当前题型：返回 true 表示这个键已经用掉 */
export type KeyFn = (e: KeyboardEvent) => boolean
interface P<Q = Question> { q: Q; seed: string; value: Ans | undefined; onChange: (a: Ans) => void; locked: boolean; keys: RefObject<KeyFn | null> }
type Of<T extends Question['type']> = Extract<Question, { type: T }>
const digit = (e: KeyboardEvent) => /^[1-9]$/.test(e.key) ? +e.key - 1 : -1

export function Answer(p: P) {
  switch (p.q.type) {
    case 'order': return <Order {...p as P<Of<'order'>>} />
    case 'match': return <Match {...p as P<Of<'match'>>} />
    default: return <Choice {...p as P<Of<'single' | 'multi' | 'judge' | 'source'>>} />
  }
}

const Ring = () => <svg className="ex-ring" viewBox="0 0 44 44" aria-hidden="true"><path d="M23 4C12 3 4 11 4 22s8 19 19 18 18-9 17-19S33 5 20 6" /></svg>
const Cross = () => <svg className="ex-ring" viewBox="0 0 44 44" aria-hidden="true"><path d="M8 9c9 8 18 17 28 27M36 8C27 16 17 26 7 37" /></svg>
const SAY = { hit: '选对了', miss: '这项该选', wrong: '选错了', '': '' }

function Choice({ q, seed, value, onChange, locked, keys }: P<Of<'single' | 'multi' | 'judge' | 'source'>>) {
  const order = layoutOf(q, seed), multi = q.type === 'multi'
  const text = (i: number) => q.type === 'judge' ? ['对', '错'][i] : q.options[i]
  const on = (i: number) => q.type === 'judge' ? value === (i === 0) : multi ? Array.isArray(value) && value.includes(i) : value === i
  const pick = (i: number) => {
    if (locked) return
    if (q.type === 'judge') onChange(i === 0)
    else if (multi) { const v = (value as number[] | undefined) ?? []; onChange(v.includes(i) ? v.filter(x => x !== i) : [...v, i]) }
    else onChange(i)
  }
  useEffect(() => { keys.current = e => { const d = digit(e); if (d < 0 || d >= order.length) return false; pick(order[d]); return true } })
  return <div className={`ex-opts${q.type === 'judge' ? ' ex-judge' : ''}`} role={multi ? 'group' : 'radiogroup'} aria-label={multi ? '选项，可选多项' : '选项'}>
    {order.map((i, shown) => {
      const m = locked ? markOption(q, value, i) : ''
      return <button key={i} type="button" data-pick className={`ex-opt${on(i) ? ' on' : ''}${m ? ' ' + m : ''}`} role={multi ? 'checkbox' : 'radio'} aria-checked={on(i)} aria-disabled={locked} onClick={() => pick(i)}>
        <span className={`ex-num${multi ? ' sq' : ''}`} aria-hidden="true">{q.type !== 'judge' && cn(shown + 1)}{m === 'hit' || m === 'miss' ? <Ring /> : m === 'wrong' ? <Cross /> : null}</span>
        <span className="ex-opt-t">{text(i)}</span>{m && <span className="ex-say">{SAY[m]}</span>}
      </button>
    })}
  </div>
}

function Order({ q, seed, value, onChange, locked, keys }: P<Of<'order'>>) {
  // 没答就看讲评：直接摆出正确顺序，不去批改那个乱序
  const blank = value === undefined, cur = (value as number[] | undefined) ?? (locked ? q.items.map((_, i) => i) : layoutOf(q, seed))
  const [held, setHeld] = useState<number | null>(null)               // 键盘拿起的那一项（原题下标）
  const [drag, setDrag] = useState<{ i: number; from: number; to: number; dy: number; h: number } | null>(null)
  const list = useRef<HTMLOListElement>(null), refocus = useRef<string | null>(null)
  const shift = (from: number, to: number) => { if (!locked && to >= 0 && to < cur.length && from !== to) onChange(move(cur, from, to)) }
  useEffect(() => {
    keys.current = e => {
      const d = digit(e)
      if (d >= 0 && d < cur.length) { setHeld(h => h === cur[d] ? null : cur[d]); return true }
      if (held != null && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { const at = cur.indexOf(held); shift(at, at + (e.key === 'ArrowUp' ? -1 : 1)); return true }
      if (held != null && e.key === 'Escape') { setHeld(null); return true }
      return false
    }
  })
  // 行被挪动后浏览器会丢焦点，补回来，才能连续按「上移」
  useLayoutEffect(() => { if (refocus.current) { list.current?.querySelector<HTMLElement>(refocus.current)?.focus(); refocus.current = null } })
  const nudge = (at: number, by: number) => {
    const last = at + by === 0 || at + by === cur.length - 1
    refocus.current = `[data-i="${cur[at]}"] [data-by="${last ? -by : by}"]`; shift(at, at + by)
  }
  const grab = (e: React.PointerEvent, from: number) => {
    if (locked || e.button || (e.target as HTMLElement).closest('[data-by]')) return
    if (e.pointerType === 'touch' && !(e.target as HTMLElement).closest('.ex-grip')) return
    e.preventDefault()
    const rows = [...list.current!.children].map(x => x.getBoundingClientRect()), y0 = e.clientY, mid = (r: DOMRect) => r.top + r.height / 2
    let to = from; const h = rows[from].height + (rows[1].top - rows[0].bottom)
    const mv = (ev: PointerEvent) => {
      const dy = ev.clientY - y0, top = rows[from].top + dy, bot = rows[from].bottom + dy
      to = from
      rows.forEach((r, i) => { if (i > from && bot > mid(r)) to = Math.max(to, i); if (i < from && top < mid(r)) to = Math.min(to, i) })
      setDrag({ i: cur[from], from, to, dy, h })
    }
    const up = (ev: PointerEvent) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setDrag(null); if (ev.type === 'pointerup') shift(from, to) }
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); setHeld(null)
  }
  const off = (at: number) => !drag ? 0 : at === drag.from ? drag.dy : at > drag.from && at <= drag.to ? -drag.h : at < drag.from && at >= drag.to ? drag.h : 0
  return <div className="ex-order">
    <p className="ex-axis">最早</p>
    <ol ref={list}>{cur.map((i, at) => {
      const ok = locked && i === at
      return <li key={i} data-i={i} onPointerDown={e => grab(e, at)} className={`${held === i && !locked ? 'held ' : ''}${drag?.i === i ? 'drag ' : ''}${locked ? blank ? 'miss' : ok ? 'hit' : 'wrong' : ''}`} style={drag ? { transform: `translateY(${off(at)}px)` } : undefined}>
        <span className="ex-num" aria-hidden="true">{cn(at + 1)}{locked && (ok ? <Ring /> : <Cross />)}</span>
        <span className="ex-opt-t">{q.items[i]}</span>
        {locked ? !ok && <span className="ex-say">应在第{cn(i + 1)}</span> : <>
          <button type="button" data-by="-1" disabled={at === 0} onClick={() => nudge(at, -1)} aria-label={`把「${q.items[i]}」上移`}><Chev up /></button>
          <button type="button" data-by="1" disabled={at === cur.length - 1} onClick={() => nudge(at, 1)} aria-label={`把「${q.items[i]}」下移`}><Chev /></button>
          <span className="ex-grip" aria-hidden="true"><i /><i /><i /></span></>}
      </li>
    })}</ol>
    <p className="ex-axis">最晚</p>
    <p className="sr-only" aria-live="polite">{held != null ? `拿起「${q.items[held]}」，现在第 ${cur.indexOf(held) + 1} 位，按上下键移动` : ''}</p>
  </div>
}
const Chev = ({ up }: { up?: boolean }) => <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d={up ? 'M4 13l6-6 6 6' : 'M4 7l6 6 6-6'} fill="none" stroke="currentColor" strokeWidth="2" /></svg>

interface Pt { x: number; y: number }
const curve = (a: Pt, b: Pt) => { const k = (b.x - a.x) * .45; return `M${a.x} ${a.y}C${a.x + k} ${a.y} ${b.x - k} ${b.y} ${b.x} ${b.y}` }
function Match({ q, seed, value, onChange, locked, keys }: P<Of<'match'>>) {
  const n = q.pairs.length, right = layoutOf(q, seed), m = (value as (number | null)[] | undefined) ?? Array<number | null>(n).fill(null)
  const [sel, setSel] = useState<{ side: 'l' | 'r'; i: number } | null>(null)
  const [pull, setPull] = useState<{ side: 'l' | 'r'; i: number; to: Pt } | null>(null)
  const box = useRef<HTMLDivElement>(null), [pts, setPts] = useState<{ l: Pt[]; r: Pt[] } | null>(null)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => {
      const o = el.getBoundingClientRect(), at = (s: string, i: number, edge: 'left' | 'right') => { const b = el.querySelector(`[data-${s}="${i}"]`)!.getBoundingClientRect(); return { x: b[edge] - o.left, y: b.top + b.height / 2 - o.top } }
      setPts({ l: q.pairs.map((_, i) => at('l', i, 'right')), r: q.pairs.map((_, i) => at('r', i, 'left')) })
    }
    measure(); const ob = new ResizeObserver(measure); ob.observe(el); el.querySelectorAll('button').forEach(b => ob.observe(b)); return () => ob.disconnect()
  }, [q, seed, locked])
  const link = (l: number, r: number) => { onChange(connect(m, l, r)); setSel(null) }
  const tap = (side: 'l' | 'r', i: number) => {
    if (locked) return
    if (sel && sel.side !== side) side === 'l' ? link(i, sel.i) : link(sel.i, i)
    else setSel(sel?.side === side && sel.i === i ? null : { side, i })
  }
  useEffect(() => {
    keys.current = e => {
      const d = digit(e)
      if (d >= 0 && d < n) { if (!sel) setSel({ side: 'l', i: d }); else if (sel.side === 'l') link(sel.i, right[d]); else link(d, sel.i); return true }
      if (sel && e.key === 'Escape') { setSel(null); return true }
      return false
    }
  })
  const skip = useRef(false)
  const start = (e: React.PointerEvent, side: 'l' | 'r', i: number) => {
    if (locked || e.button || (e.pointerType === 'touch' && !(e.target as HTMLElement).closest('.ex-knob'))) return
    const o = box.current!, x0 = e.clientX, y0 = e.clientY; let far = false
    const mv = (ev: PointerEvent) => { far ||= Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6; if (!far) return; const b = o.getBoundingClientRect(); setPull({ side, i, to: { x: ev.clientX - b.left, y: ev.clientY - b.top } }) }
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setPull(null)
      if (!far || ev.type !== 'pointerup') return
      skip.current = true; setTimeout(() => { skip.current = false })
      const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>(side === 'l' ? '[data-r]' : '[data-l]')
      if (t && o.contains(t)) { const j = +(side === 'l' ? t.dataset.r! : t.dataset.l!); side === 'l' ? link(i, j) : link(j, i) }
    }
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const item = (side: 'l' | 'r', i: number, shown: number, t: ReactNode) => {
    const used = side === 'l' ? m[i] != null : m.includes(i), mate = side === 'l' ? m[i] != null ? q.pairs[m[i]!][1] : '' : m.indexOf(i) >= 0 ? q.pairs[m.indexOf(i)][0] : ''
    const st = locked && side === 'l' ? m[i] === i ? ' hit' : ' wrong' : ''
    return <button key={i} type="button" data-pick {...{ [`data-${side}`]: i }} className={`ex-end ${side}${sel?.side === side && sel.i === i ? ' sel' : ''}${used ? ' used' : ''}${st}${sel && sel.side !== side ? ' open' : ''}`}
      aria-pressed={sel?.side === side && sel.i === i} aria-disabled={locked} aria-label={`${side === 'l' ? '左' : '右'}${cn(shown + 1)}，${t}${mate ? `，已连「${mate}」` : ''}`} onPointerDown={e => start(e, side, i)} onClick={() => { if (!skip.current) tap(side, i) }}>
      <span className="ex-num" aria-hidden="true">{cn(shown + 1)}</span><span className="ex-opt-t">{t}</span><i className="ex-knob" aria-hidden="true" /></button>
  }
  const from = pull && pts && pts[pull.side][pull.i]
  return <div className="ex-match" ref={box}>
    <div>{q.pairs.map((p, i) => item('l', i, i, p[0]))}</div><div>{right.map((i, shown) => item('r', i, shown, q.pairs[i][1]))}</div>
    <svg className="ex-lines" aria-hidden="true">{pts && <>
      {m.map((r, l) => r != null && <path key={`${l}-${r}`} d={curve(pts.l[l], pts.r[r])} className={locked ? r === l ? 'ok' : 'bad' : ''} pathLength={1} />)}
      {locked && m.map((r, l) => r !== l && <path key={`fix${l}`} d={curve(pts.l[l], pts.r[l])} className="fix" pathLength={1} />)}
      {from && <path d={pull.side === 'l' ? curve(from, pull.to) : curve(pull.to, from)} className="pull" />}</>}
    </svg>
  </div>
}

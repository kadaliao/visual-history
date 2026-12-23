import { useEffect, useMemo, useRef, useState } from 'react'
import { nodeById } from '../../lib/data'
import { chimeDone, chimeRight, chimeWrong, pluck } from '../../lib/sound'
import { href } from '../../lib/router'
import type { Question } from '../../lib/types'
import { Answer, type KeyFn } from './Answer'
import { LEVEL_NAME, Modal, River, TYPE_NAME } from './bits'
import { cn, isBlank, isComplete, remark } from './grade'
import { type Bank, type Paper, getQ, handIn, nameOf, patch, readPaper, rivers, submitOne, usePaper, useWho } from './session'

/** [怎么答, 键盘怎么按]；后一半在触屏上不显示 */
const HINT: Record<Question['type'], [string, string]> = {
  single: ['', '按数字键选，回车确定。'], source: ['', '按数字键选，回车确定。'], judge: ['', '按 1 是对，按 2 是错，回车确定。'],
  multi: ['至少两项，全部选对才算对。', '按数字键选，回车确定。'],
  order: ['拖动或用箭头挪位置。', '键盘：按数字拿起一行，再按上下键移动，回车确定。'],
  match: ['先点左边一项，再点右边一项；也可以从圆点拖出线来。', '键盘：先按左边的数字，再按右边的，回车确定。'],
}
export const left = (ms: number) => ms >= 6e4 ? `${Math.ceil(ms / 6e4)} 分` : `${Math.max(0, Math.ceil(ms / 1000))} 秒`

/** 答题与回看共用。review 为真时只看不答。 */
export function Runner({ slot, bank, review, onExit }: { slot: Paper['slot']; bank: Bank; review?: boolean; onExit?: () => void }) {
  const p = usePaper(slot)!, exam = slot !== 'drill', who = useWho()
  const id = p.qids[p.cur], q = useMemo(() => getQ(bank, id), [bank, id]), n = p.qids.length, last = p.cur >= n - 1
  const graded = q ? q.id in p.graded : false, locked = !!review || graded
  const [ask, setAsk] = useState(false), keys = useRef<KeyFn | null>(null), stem = useRef<HTMLHeadingElement>(null), note = useRef<HTMLElement>(null)
  const value = q ? p.answers[q.id] : undefined

  // 计时：只在答题时走，离开就停，回来接着烧
  const t0 = useRef({ at: performance.now(), used: p.used }), used = () => t0.current.used + performance.now() - t0.current.at
  const [now, setNow] = useState(p.used), timed = !review && p.limit > 0
  useEffect(() => {
    if (!timed) return
    const flush = () => patch(slot, x => x.done ? {} : { used: used() })
    let k = 0
    const iv = setInterval(() => { const u = used(); setNow(u); if (u >= p.limit) { clearInterval(iv); handIn(slot, bank, p.limit, true) } else if (++k % 10 === 0) flush() }, 1000)
    addEventListener('pagehide', flush); return () => { clearInterval(iv); removeEventListener('pagehide', flush); flush() }
  }, [timed, slot, bank, p.limit])

  const jump = (i: number) => { if (i >= 0 && i < n) patch(slot, () => ({ cur: i })) }
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } stem.current?.focus({ preventScroll: true }); scrollTo(0, 0) }, [p.cur])

  const submit = () => {
    if (!q) return
    submitOne(readPaper(slot)!, q) ? chimeRight() : chimeWrong()
    setTimeout(() => { const el = note.current; if (el && el.getBoundingClientRect().top > innerHeight - 160) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, 350)
  }
  const main: { t: string; go: () => void; off?: boolean } = !q ? { t: last ? '到此为止' : '下一题', go: () => last ? exam && !review ? setAsk(true) : onExit?.() : jump(p.cur + 1) }
    : review ? { t: last ? '回成绩单' : '下一题', go: () => last ? onExit?.() : jump(p.cur + 1) }
    : exam ? { t: last ? '交卷' : '下一题', go: () => last ? setAsk(true) : jump(p.cur + 1) }
    : graded ? { t: last ? '看结果' : '下一题', go: () => { if (last) { patch(slot, () => ({ done: Date.now() })); chimeDone() } else jump(p.cur + 1) } }
    : { t: '请先生批改', go: submit, off: !isComplete(q, value) }

  const doubt = () => q && patch(slot, x => ({ doubts: x.doubts.includes(q.id) ? x.doubts.filter(d => d !== q.id) : [...x.doubts, q.id] }))
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
      const t = e.target as HTMLElement; if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (e.key === 'Enter') { const own = t.closest('a,button,summary'); if (own && !t.closest('[data-pick]')) return; if (main.off) return; e.preventDefault(); if (!e.repeat) main.go(); return }
      if (!locked && keys.current?.(e)) {
        // 焦点若停在别的按钮上，接下来的回车会按到它，所以先收回到题干
        e.preventDefault(); if (t.closest('a,button') && !t.closest('[data-pick],[data-by]')) stem.current?.focus({ preventScroll: true }); return
      }
      if ((exam || review) && e.key === 'ArrowLeft') return jump(p.cur - 1)
      if ((exam || review) && e.key === 'ArrowRight') return jump(p.cur + 1)
      if (exam && !review && e.key.toLowerCase() === 'f') doubt()
    }
    addEventListener('keydown', on); return () => removeEventListener('keydown', on)
  })

  const blanks = p.qids.filter(i => { const x = getQ(bank, i); return x && !isComplete(x, p.answers[i]) }), rest = p.limit - now
  const grid = <nav className="ex-grid" aria-label="题号">{p.qids.map((i, k) => {
    const st = review ? p.graded[i] ? 'ok' : 'no' : !blanks.includes(i) ? 'done' : ''
    return <button key={i} type="button" onClick={() => jump(k)} className={st + (p.doubts.includes(i) ? ' doubt' : '')} aria-current={k === p.cur ? 'step' : undefined} aria-label={`第 ${k + 1} 题${review ? p.graded[i] ? '，对' : '，错' : st ? '，已答' : '，未答'}${p.doubts.includes(i) ? '，存疑' : ''}`}>{k + 1}</button>
  })}</nav>

  return <div className={`ex-run${exam ? ' exam' : ''}`}>
    <div className="ex-leaf">{exam && <aside className="ex-seal" aria-label="弥封"><span>{review ? nameOf(who) : '弥封'}</span><span>{p.cell}</span></aside>}
    <article className="ex-paper">
      <header className="ex-bar">
        <span className="ex-bar-t">{p.title}</span><span>第 {p.cur + 1} 题，共 {n} 题</span>
        {timed && <span className={`ex-clock${rest < 3e5 ? ' hot' : ''}`}>香还能烧 {left(rest)}</span>}
        {!exam && <a href={href('exam')} className="ex-quiet">歇一歇</a>}
        {review && <button type="button" className="ex-quiet" onClick={onExit}>回成绩单</button>}
      </header>
      {timed ? <div className="ex-incense" aria-hidden="true"><i style={{ transform: `scaleX(${Math.max(0, rest / p.limit)})` }} /><b style={{ left: `${Math.max(0, rest / p.limit) * 100}%` }} /></div>
        : !exam && <ol className="ex-dots" aria-hidden="true">{p.qids.map((i, k) => <li key={i} className={`${i in p.graded ? p.graded[i] ? 'ok' : 'no' : ''}${k === p.cur ? ' cur' : ''}`} />)}</ol>}

      {!q ? <p className="ex-gone">这道题已经从题库里撤掉了，不计分，跳过就好。</p> : <div className="ex-q" key={q.id}>
        {p.why?.[q.id] && <p className="ex-why">今天为什么考它：{p.why[q.id]}</p>}
        {locked && <Verdict ok={!!p.graded[q.id]} />}
        <p className="ex-kind">{TYPE_NAME[q.type]}题，难度{LEVEL_NAME[q.level]}</p>
        {q.type === 'source' && <Passage text={q.passage.text} from={q.passage.from} />}
        <h2 ref={stem} tabIndex={-1}>{q.stem}</h2>
        <Answer q={q} seed={p.seed} value={value} locked={locked} keys={keys} onChange={a => { pluck(6, .08); patch(slot, x => ({ answers: { ...x.answers, [q.id]: a } })) }} />
        {!locked && <p className="ex-hint">{HINT[q.type][0]}<span className="ex-kb">{HINT[q.type][1]}</span></p>}
        {locked && !p.graded[q.id] && (q.type === 'match' || q.type === 'order') && (isBlank(q, value) ? <p className="ex-hint">{q.type === 'match' ? '朱线是正解。' : '这是正确的顺序。'}</p> : q.type === 'match' && <p className="ex-hint">朱线是正解，虚线是你连错的。</p>)}
      </div>}

      <footer className="ex-act">
        {(exam || review) && <button type="button" className="btn ghost" disabled={p.cur === 0} onClick={() => jump(p.cur - 1)}>上一题</button>}
        {exam && !review && q && <button type="button" className="ex-quiet" aria-pressed={p.doubts.includes(q.id)} onClick={doubt}>{p.doubts.includes(q.id) ? '取消存疑' : '存疑'}</button>}
        {!exam && !locked && q && <button type="button" className="ex-quiet" onClick={() => { patch(slot, x => ({ answers: Object.fromEntries(Object.entries(x.answers).filter(([k]) => k !== q.id)) })); submit() }}>不会，看讲评</button>}
        <button type="button" className="btn ex-main" disabled={main.off} onClick={main.go}>{main.t}</button>
      </footer>
    </article></div>

    <aside className="ex-margin">
      <div aria-live="polite">{locked && q && <section className="ex-note" ref={note} key={q.id}>
        <p className="ex-remark">{remark(q, value)}</p>
        <p>{q.explain}</p>
        {rivers(q).length > 0 && <><h3>这题考的江河</h3>{rivers(q).map(e => <River key={e.from + e.to} e={e} />)}</>}
        <h3>去看讲解</h3>
        <ul className="ex-links">{q.nodes.map(i => <li key={i}><a href={href(`node/${i}`)}>{nodeById.get(i)!.title}</a></li>)}</ul>
      </section>}</div>
      {(exam || review) && <section className="ex-card"><h3>{review ? '逐题回看' : `答题卡，已答${cn(n - blanks.length)}题`}</h3>{grid}
        {!review && <><button type="button" className="btn ghost" onClick={() => setAsk(true)}>交卷</button><p className="ex-hint">离开科场时香会停，回来接着答。<span className="ex-kb">左右键翻题，F 键存疑。</span></p></>}</section>}
    </aside>

    {ask && <Modal label="交卷" onClose={() => setAsk(false)}>
      <h2>现在交卷？</h2>
      <p>{blanks.length ? `还有 ${blanks.length} 题没答完：第 ${blanks.slice(0, 12).map(i => p.qids.indexOf(i) + 1).join('、')} 题${blanks.length > 12 ? '等' : ''}。空着按错算。` : '每题都答了。'}{p.doubts.length > 0 && `有 ${p.doubts.length} 题你标了存疑。`}交了就不能再改。</p>
      <div className="ex-row"><button type="button" className="btn" data-focus={blanks.length ? undefined : ''} onClick={() => { setAsk(false); handIn(slot, bank, used()) }}>交卷</button><button type="button" className="btn ghost" data-focus={blanks.length ? '' : undefined} onClick={() => setAsk(false)}>再检查一遍</button></div>
    </Modal>}
  </div>
}

function Verdict({ ok }: { ok: boolean }) {
  return <svg className={`ex-verdict ${ok ? 'ok' : 'no'}`} viewBox="0 0 120 120" role="img" aria-label={ok ? '答对' : '答错'}>
    {ok ? <path pathLength={1} d="M66 12C36 8 12 30 11 60s22 50 50 49 49-24 47-52S82 13 48 18" /> : <><path pathLength={1} d="M22 24c26 22 50 46 74 74" /><path pathLength={1} d="M94 20C70 44 46 70 24 98" /></>}
  </svg>
}
function Passage({ text, from }: { text: string; from: string }) {
  const [big, setBig] = useState(false)
  return <figure className="ex-passage"><blockquote>{text}</blockquote><figcaption>{from}<button type="button" className="ex-quiet" onClick={() => setBig(true)}>放大看</button></figcaption>
    {big && <Modal label="史料原文" className="ex-big" onClose={() => setBig(false)}><div className="ex-scroll" tabIndex={0}><p>{text}</p><p className="ex-big-from">{from}</p></div><button type="button" className="btn" onClick={() => setBig(false)}>合上</button></Modal>}
  </figure>
}

import { useMemo, useState } from 'react'
import type { Question } from '../../lib/types'
import { useStore } from '../../lib/store'
import { chimeRight, chimeWrong } from '../../lib/sound'

type Q = Extract<Question, { type: 'single' | 'judge' | 'multi' | 'source' }>
const NUM = ['甲', '乙', '丙', '丁', '戊', '己']
/** 随堂三题：先挑没答对过的，由易到难，题型尽量不重样 */
export function pickThree(all: Question[], id: string): Q[] {
  const at = useStore.getState().attempts
  const pool = all.filter((q): q is Q => q.nodes[0] === id && ['single', 'judge', 'multi', 'source'].includes(q.type))
    .sort((a, b) => +!!at[a.id]?.right - +!!at[b.id]?.right || a.level - b.level)
  const out: Q[] = []
  for (const q of pool) if (out.length < 3 && !out.some(o => o.type === q.type) && !at[q.id]?.right) out.push(q)
  for (const q of pool) if (out.length < 3 && !out.includes(q)) out.push(q)
  return out.sort((a, b) => a.level - b.level)
}
const mix = (n: number) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }

export function Quiz({ q, n, onDone }: { q: Q; n: number; onDone: (right: boolean) => void }) {
  const answer = useStore(s => s.answer), [picked, setPicked] = useState<number[]>([]), [done, setDone] = useState<null | boolean>(null)
  const opts = q.type === 'judge' ? ['对', '不对'] : q.options, order = useMemo(() => q.type === 'judge' ? [0, 1] : mix(opts.length), [q]) // eslint-disable-line
  const key = q.type === 'judge' ? [q.answer ? 0 : 1] : q.type === 'multi' ? q.answer : [q.answer], multi = q.type === 'multi'
  const settle = (p: number[]) => {
    const right = p.length === key.length && p.every(i => key.includes(i))
    setPicked(p); setDone(right); answer(q.id, q.nodes[0], right); (right ? chimeRight : chimeWrong)(); onDone(right)
  }
  const tap = (i: number) => { if (done !== null) return; if (multi) setPicked(p => p.includes(i) ? p.filter(x => x !== i) : [...p, i]); else settle([i]) }
  return <div className="qz" role="group" aria-label={`第 ${n} 题`}>
    <span className="qz-n" aria-hidden="true">{['一', '二', '三'][n - 1]}</span>
    {q.type === 'source' && <blockquote className="qz-src">{q.passage.text}<cite>{q.passage.from}</cite></blockquote>}
    <p className="qz-stem">{q.stem}{multi && <em>（不止一个）</em>}</p>
    <ul className={q.type === 'judge' ? 'qz-opts judge' : 'qz-opts'}>
      {order.map((i, k) => {
        const on = picked.includes(i), ok = key.includes(i), cls = done === null ? (on ? 'on' : '') : ok ? 'ok' : on ? 'bad' : 'mute'
        return <li key={i}><button className={cls} aria-pressed={on} aria-disabled={done !== null} onClick={() => tap(i)}>
          {q.type !== 'judge' && <b>{NUM[k]}</b>}<span>{opts[i]}</span>{done !== null && (ok || on) && <i>{ok ? (on || !multi ? '正解' : '漏了这项') : '选错了'}</i>}
        </button></li>
      })}
    </ul>
    {multi && done === null && <button className="btn" disabled={!picked.length} onClick={() => settle(picked)}>选好了</button>}
    <div aria-live="polite">{done !== null && <p className="qz-why"><b className={done ? 'yes' : 'no'}>{done ? '答对了。' : '没答对。'}</b>{q.explain}</p>}</div>
  </div>
}

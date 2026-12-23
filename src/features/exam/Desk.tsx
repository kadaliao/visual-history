// 书案：自己组卷、今日温书、错题本、强弱分析
import { useMemo, useState } from 'react'
import { THREAD_COLOR, graph, nodeById } from '../../lib/data'
import { go, href } from '../../lib/router'
import { useStore } from '../../lib/store'
import type { Question, Thread } from '../../lib/types'
import { Empty, Head, LEVEL_NAME, TYPE_NAME } from './bits'
import { cn } from './grade'
import { dueNow, whyToday } from './plan'
import { type Bank, eraOf, freshFirst, getQ, startDrill } from './session'
import { Sheet } from './Result'

interface Filter { eras: string[]; threads: string[]; levels: number[]; types: string[]; n: number; only: 'any' | 'new' }
const ALL: Filter = { eras: [], threads: [], levels: [], types: [], n: 10, only: 'any' }
const run = (key: string, title: string, ids: string[], why?: Record<string, string>) => { startDrill(key, title, ids, why); go('exam?mode=drill') }

export function Composer({ bank }: { bank: Bank }) {
  const saved = useStore(s => s.flags['exam.filter'] as Filter | undefined), [f, set] = useState<Filter>({ ...ALL, ...saved }), at = useStore(s => s.attempts)
  const hit = useMemo(() => [...bank.values()].filter(q => (!f.eras.length || f.eras.includes(eraOf(q))) && (!f.threads.length || f.threads.includes(nodeById.get(q.nodes[0])!.thread)) && (!f.levels.length || f.levels.includes(q.level)) && (!f.types.length || f.types.includes(q.type)) && (f.only === 'any' || !at[q.id])), [bank, f, at])
  const pick = <T,>(k: 'eras' | 'threads' | 'levels' | 'types', name: string, opts: [T, string, string?][]) => { const v = f[k] as T[]; return <fieldset><legend>{name}</legend><div>
    <button type="button" aria-pressed={!v.length} onClick={() => set({ ...f, [k]: [] })}>不限</button>
    {opts.map(([id, t, c]) => <button key={String(id)} type="button" aria-pressed={v.includes(id)} style={c ? { '--c': c } as React.CSSProperties : undefined} onClick={() => set({ ...f, [k]: v.includes(id) ? v.filter(x => x !== id) : [...v, id] })}>{t}</button>)}</div></fieldset> }
  const go10 = () => { useStore.getState().setFlag('exam.filter', f); run('compose', '自己组的卷', freshFirst(hit).slice(0, f.n).map(q => q.id)) }
  return <div className="ex-desk"><Head title="自己组卷">挑好范围就开始，一题一批。没做过的题先出，做错过的其次。</Head>
    <div className="ex-filter">
      {pick('eras', '时代', graph.eras.map(e => [e.id, e.name]))}
      {pick('threads', '主题', (Object.keys(graph.threads) as Thread[]).map(k => [k, graph.threads[k], THREAD_COLOR[k]]))}
      {pick('levels', '难度', [1, 2, 3].map(l => [l, LEVEL_NAME[l]]))}
      {pick('types', '题型', (Object.keys(TYPE_NAME) as Question['type'][]).map(t => [t, TYPE_NAME[t]]))}
      <fieldset><legend>题量</legend><div>{[5, 10, 20, 30].map(n => <button key={n} type="button" aria-pressed={f.n === n} onClick={() => set({ ...f, n })}>{n} 题</button>)}</div></fieldset>
      <fieldset><legend>做过的</legend><div><button type="button" aria-pressed={f.only === 'any'} onClick={() => set({ ...f, only: 'any' })}>也可以出</button><button type="button" aria-pressed={f.only === 'new'} onClick={() => set({ ...f, only: 'new' })}>不要出</button></div></fieldset>
    </div>
    <p className="ex-go"><button type="button" className="btn" disabled={!hit.length} onClick={go10}>开始，{cn(Math.min(f.n, hit.length))}题</button><span>{hit.length ? `合条件的有 ${hit.length} 题。` : bank.size ? '没有合条件的题。放宽一两项再试。' : '题库还是空的，等题目写好再来。'}</span></p>
  </div>
}

export function Review({ bank }: { bank: Bank }) {
  const at = useStore(s => s.attempts), now = Date.now(), all = dueNow(at, now).filter(([id]) => getQ(bank, id)), batch = all.slice(0, 20)
  const soon = Object.values(at).filter(a => a.due > now).sort((a, b) => a.due - b.due)[0]
  const why = Object.fromEntries(batch.map(([id, a]) => [id, whyToday(a, now)]))
  return <div className="ex-desk"><Head title="今日温书">刚要忘的时候再想一遍，记得最牢。答对一次，隔 1 天再问；接着对，隔 3 天、7 天、21 天；答错就回到今天重来。</Head>
    {!all.length ? <Empty><p>{soon ? `今天没有到期的题。下一批在 ${new Date(soon.due).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })}。` : '还没有做过题，所以没有可以温的书。先去练一组，明天它们就会回来找你。'}</p><a className="btn" href={href('exam?mode=practice')}>去组一卷</a></Empty>
      : <><p className="ex-go"><button type="button" className="btn" onClick={() => run('review', '今日温书', batch.map(x => x[0]), why)}>开始温书，{cn(batch.length)}题</button>{all.length > batch.length && <span>到期的共 {all.length} 题，一次最多温 20 题。</span>}</p>
        <ol className="ex-list">{batch.map(([id, a]) => { const q = getQ(bank, id)!; return <li key={id}><p>{q.stem}</p><small>{nodeById.get(a.node)?.title}：{why[id]}</small></li> })}</ol></>}
  </div>
}

export function WrongBook({ bank }: { bank: Bank }) {
  const at = useStore(s => s.attempts), [tab, setTab] = useState<'bad' | 'fixed'>('bad')
  const all = Object.entries(at).filter(([id, a]) => a.wrong > 0 && getQ(bank, id)), bad = all.filter(x => !x[1].right), fixed = all.filter(x => x[1].right), list = tab === 'bad' ? bad : fixed
  const by = graph.eras.map(e => [e, list.filter(([, a]) => nodeById.get(a.node)?.era === e.id).sort((p, q) => q[1].wrong - p[1].wrong)] as const).filter(x => x[1].length)
  return <div className="ex-desk"><Head title="错题本">{all.length ? '答错的题都在这里，改对了就移到「已改对」。' : undefined}</Head>
    {!all.length ? <Empty><p>一道错题也没有。去考一场，错了的会自动记在这里。</p><a className="btn" href={href('exam')}>回科场</a></Empty> : <>
      <div className="ex-tabs"><button type="button" aria-pressed={tab === 'bad'} onClick={() => setTab('bad')}>没改对，{bad.length}</button><button type="button" aria-pressed={tab === 'fixed'} onClick={() => setTab('fixed')}>已改对，{fixed.length}</button>
        {list.length > 0 && <button type="button" className="btn" onClick={() => run('wrong', '重做错题', list.slice(0, 20).map(x => x[0]))}>重做{list.length > 20 ? '前二十题' : '这些题'}</button>}</div>
      {!list.length && <Empty><p>{tab === 'bad' ? '错过的题都改对了。' : '还没有改对的题。先重做一遍错题。'}</p></Empty>}
      {by.map(([e, qs]) => <section key={e.id} className="ex-wrong"><h2>{e.name}</h2><ol className="ex-list">{qs.map(([id, a]) => <li key={id}><button type="button" onClick={() => run('wrong', '重做错题', [id])}>{getQ(bank, id)!.stem}</button><small>错过 {a.wrong} 次，考的是 <a className="ex-a" href={href(`node/${a.node}`)}>{nodeById.get(a.node)?.title}</a></small></li>)}</ol></section>)}
    </>}</div>
}

export function Report() {
  const at = useStore(s => s.attempts), rs = useMemo(() => Object.values(at).map(a => ({ node: a.node, right: a.right })), [at])
  return <div className="ex-desk"><Head title="强弱分析">{rs.length ? `按每道题最近一次的对错算，一共 ${rs.length} 题。` : undefined}</Head>
    {rs.length ? <Sheet results={rs} title="到今天为止" /> : <Empty><p>还没有做过题，没有可以分析的。先做十题，这里就能看出强弱。</p><a className="btn" href={href('exam?mode=practice')}>去组一卷</a></Empty>}</div>
}

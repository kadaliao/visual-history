import { useEffect, useMemo, useRef, useState } from 'react'
import { eraById, graph, loadContent } from '../../lib/data'
import { go, href } from '../../lib/router'
import { chimeDone, pluck } from '../../lib/sound'
import type { Dilemma } from '../../lib/types'
import { hash, rng, shuffle } from './logic'
import { GameBar, ix, title, useFlag } from './shared'

export interface Seen { pick: number; same: boolean; at: number }
interface Letter extends Dilemma { key: string; era: string }
/** 陆续读入各时代的抉择。哪个时代的内容还没写好，就先空着。 */
function useLetters() {
  const [got, set] = useState<{ list: Letter[]; ready: boolean }>({ list: [], ready: false })
  useEffect(() => {
    let on = true
    void Promise.all(graph.eras.map(e => loadContent(e.id).catch(() => null).then(c => (c?.dilemmas ?? [])
      .filter(d => d?.title && d.setup && (d.options?.length ?? 0) > 1 && d.options.some(o => o.real))
      .map((d): Letter => ({ ...d, era: e.id, key: `${d.node}.${hash(d.title).toString(36)}` }))))).then(a => on && set({ list: a.flat(), ready: true }))
    return () => { on = false }
  }, [])
  return got
}
/** 直排里的数字：两位以内横着并排，再长就逐字竖立。 */
const V = ({ t }: { t: string }) => <>{t.split(/(\d+)/).map((s, i) => i % 2 ? <span key={i} className={s.length < 3 ? 'tcy' : 'upr'}>{s}</span> : s)}</>
const NUM = ['其一', '其二', '其三', '其四', '其五']

export function Choice({ open }: { open: string | null }) {
  const { list, ready } = useLetters(), [seen, setSeen] = useFlag<Record<string, Seen>>('play.choice.seen', {})
  const cur = list.find(d => d.key === open), all = Object.values(seen), same = all.filter(s => s.same).length
  const rest = list.filter(d => !seen[d.key] && d.key !== open)
  const draw = () => { const p = rest.length ? rest : list.filter(d => d.key !== open), d = p[Math.floor(Math.random() * p.length)]; if (d) { pluck(3); go(`play?game=choice&d=${d.key}`) } }
  const bar = <GameBar name="历史抉择">{all.length > 0 && <><span>同古人<b>{same}</b></span><span>另择路<b>{all.length - same}</b></span></>}</GameBar>
  if (!ready) return <div className="cx">{bar}<p className="cx-wait">正在取信</p></div>
  if (cur) return <Open key={cur.key} d={cur} bar={bar} more={list.length > 1} draw={draw} done={(pick, s) => { if (!seen[cur.key]) setSeen({ ...seen, [cur.key]: { pick, same: s, at: Date.now() } }) }} />
  if (!list.length) return <div className="cx">{bar}<div className="cx-none"><div className="cx-seal" aria-hidden><span>封</span></div>
    <h2>信使还在路上</h2><p>各朝的密信正在誊写，写好一封送来一封。等信的工夫，可以先去补一条断流的江。</p><a className="btn" href={href('play?game=chain')}>去补江</a></div></div>
  return <div className="cx">{bar}
    <div className="cx-lead"><p>{open ? '这封信找不到了。另挑一封拆开。' : '每封信都把你放到一个真实的关口上。选的时候不用猜「标准答案」：古人走的那条路，有时候恰恰是条弯路。'}</p><button className="btn" onClick={draw}>{rest.length ? '随手拆一封' : '重读一封'}</button></div>
    <div className="cx-desk">{graph.eras.map(e => { const l = list.filter(d => d.era === e.id); return l.length > 0 && <section key={e.id} className="cx-pile"><h2>{e.name}</h2>
      <div>{l.map(d => { const s = seen[d.key]; return <a key={d.key} className={`cx-spine ${s ? 'is-read' : ''}`} href={href(`play?game=choice&d=${d.key}`)}><span className="cx-label"><V t={d.title} /></span>{s && <span className="cx-stamp">{s.same ? '同' : '异'}</span>}<span className="sr-only">{s ? s.same ? '，拆过，和古人选的一样' : '，拆过，和古人选的不同' : '，未拆'}</span></a> })}</div></section> })}</div>
  </div>
}

function Open({ d, bar, draw, done, more }: { d: Letter; bar: React.ReactNode; draw: () => void; done: (pick: number, same: boolean) => void; more: boolean }) {
  const [stage, setStage] = useState<'sealed' | 'open' | 'road' | 'truth'>('sealed'), [pick, setPick] = useState(-1)
  const opts = useMemo(() => shuffle(d.options.map((o, i) => ({ ...o, i })), rng(hash(d.key))), [d])
  const road = useRef<HTMLDivElement>(null), truth = useRef<HTMLDivElement>(null), first = useRef<HTMLDivElement>(null)
  const mine = opts.find(o => o.i === pick), real = opts.find(o => o.real)!, same = !!mine?.real
  const role = d.role.replace(/^你是/, '')
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' as const : 'smooth' as const
  useEffect(() => { const el = stage === 'road' ? road.current : stage === 'truth' ? truth.current : stage === 'open' ? first.current : null; if (!el) return; el.focus({ preventScroll: true }); if (stage !== 'open') el.scrollIntoView({ behavior: calm(), block: 'nearest' }) }, [stage])
  if (stage === 'sealed') return <div className="cx">{bar}<div className="cx-cover">
    <button className="cx-envelope" onClick={() => { setStage('open'); pluck(2); pluck(5, .16, .12) }}><span className="cx-label"><V t={d.title} /></span><span className="cx-wax" aria-hidden>拆</span><span className="sr-only">，拆开这封信</span></button>
    <div className="cx-who"><p>{eraById.get(d.era)?.name}，你的身份是</p><h2>{role}</h2><button className="btn" onClick={() => { setStage('open'); pluck(2); pluck(5, .16, .12) }}>拆开</button><a className="play-link" href={href('play?game=choice')}>换一封</a></div>
  </div></div>
  return <div className="cx">{bar}
    <article className={`cx-memo at-${stage}`}>
      <div className="cx-letter" ref={first} tabIndex={-1}><h2><V t={d.title} /></h2><p className="cx-role"><V t={`你是${role}`} /></p><p className="cx-setup"><V t={d.setup} /></p></div>
      <div className="cx-opts" role="group" aria-label="你怎么选">{opts.map((o, k) => {
        const on = o.i === pick
        return <button key={o.i} className={`cx-slip ${on ? 'is-mine' : ''} ${stage === 'truth' && o.real ? 'is-real' : ''}`} style={{ '--k': k } as React.CSSProperties} disabled={stage !== 'open'} aria-pressed={on}
          onClick={() => { setPick(o.i); setStage('road'); pluck(4) }}><i>{NUM[k]}</i><span><V t={o.text} /></span>{stage === 'truth' && o.real && <em>史实</em>}{on && <u>我选</u>}</button>
      })}</div>
    </article>
    {stage === 'open' && <p className="cx-hint">从这几张票签里挑一条路。落笔之后不能改。</p>}
    {mine && <section className="cx-road" ref={road} tabIndex={-1}><h3>这条路通向</h3><p>{mine.outcome}</p>
      {stage === 'road' && <button className="btn" onClick={() => { setStage('truth'); done(mine.i, same); chimeDone() }}>看古人怎么选</button>}</section>}
    {stage === 'truth' && mine && <section className="cx-truth" ref={truth} tabIndex={-1}>
      <h3>{same ? '你和古人想到一起了' : '古人走了另一条路'}</h3>
      <p className="cx-word">{same ? '想到一起，只说明你读懂了当时的处境，不说明这条路就走对了。' : `历史上选的是${NUM[opts.indexOf(real)]}。你没这么选，不等于你错：后来的事你知道，当事人不知道。`}</p>
      <div className="cx-back"><div>{d.epilogue && <p className="cx-epi">{d.epilogue}</p>}
        <div className="cx-act">{more && <button className="btn" onClick={draw}>再拆一封</button>}<a className="play-link" href={href(`node/${d.node}`)}>{ix.node.has(d.node) ? `读「${title(d.node)}」` : '去读讲解'}</a><a className="play-link" href={href('play?game=choice')}>回到案头</a></div></div>
        <dl>{opts.filter(o => o.i !== pick).map(o => <div key={o.i} className={o.real ? 'is-real' : ''}><dt>{o.real && <em>史实</em>}{o.text}</dt><dd>{o.outcome}</dd></div>)}</dl></div>
    </section>}
  </div>
}

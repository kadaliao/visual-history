import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { THREAD_COLOR, eraById, fmtSpan, graph, nodeById, nodesOfEra } from '../../lib/data'
import type { GNode, NodeContent } from '../../lib/types'
import { href } from '../../lib/router'
import { useStore } from '../../lib/store'
import { chimeDone, pluck } from '../../lib/sound'
import { useMastery } from '../../ui/useMastery'
import { LEARNED, Waters } from './Waters'
import { Peak } from './Peak'
import { Quiz, pickThree } from './Quiz'
import { Source } from './Source'
import { useNarration } from './useNarration'
import { splitTitle, useEraContent, useEraQuestions, useMedia, useWhy } from './hooks'
import './lesson.css'

export default function Lesson({ id }: { id: string }) {
  const node = nodeById.get(id)
  useEffect(() => { if (!node) return; const t = document.title; document.title = `${node.title}｜山河设色`; return () => { document.title = t } }, [node])
  if (!node) return <div className="ls-lost"><h1>图上没有这座山</h1><p>链接里的名字可能写错了。</p><a className="btn" href={href('')}>回江山图</a></div>
  return <Page node={node} key={id} />
}

/** 正文里术语第一次出现的地方，点开是一段夹注 */
function Term({ t, d }: { t: string; d: string }) {
  const [open, set] = useState(false)
  const flip = () => set(v => !v)
  // 用 span 而不是 button：按钮在行内是整块，后面的标点会被挤到下一行行首
  return <><span className="term" role="button" tabIndex={0} aria-expanded={open} onClick={flip} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } }}>{t}</span>{open && <span className="jiazhu">{d}</span>}</>
}
function weave(paras: string[], terms: { t: string; d: string }[]) {
  const left = new Map(terms.map(x => [x.t, x.d]))
  const out = paras.map(p => {
    const hits: { i: number; t: string }[] = []
    for (const t of [...left.keys()].sort((a, b) => b.length - a.length)) {
      let i = p.indexOf(t); while (i >= 0 && hits.some(h => i < h.i + h.t.length && h.i < i + t.length)) i = p.indexOf(t, i + 1)
      if (i >= 0) hits.push({ i, t })
    }
    hits.sort((a, b) => a.i - b.i)
    const seg: ReactNode[] = []; let c = 0
    for (const h of hits) { seg.push(p.slice(c, h.i), <Term key={h.t} t={h.t} d={left.get(h.t)!} />); left.delete(h.t); c = h.i + h.t.length }
    seg.push(p.slice(c)); return seg
  })
  return { out, rest: [...left].map(([t, d]) => ({ t, d })) }
}

const Row = ({ h, children, note, className = '' }: { h?: ReactNode; children: ReactNode; note?: ReactNode; className?: string }) =>
  <section className={`ls-row ${className}`}>{h ? <h2 className="ls-h">{h}</h2> : null}<div className="ls-text">{children}</div>{note ? <aside className="ls-note">{note}</aside> : null}</section>

function Page({ node }: { node: GNode }) {
  const era = eraById.get(node.era)!, content = useEraContent(node.era), c = content === undefined ? undefined : content?.nodes?.[node.id] ?? null
  const questions = useEraQuestions(node.era), mastery = useMastery(), own = mastery[node.id] ?? 0
  const vertical = useMedia('(max-width: 1160px)'), noMargin = useMedia('(max-width: 1180px)'), why = useWhy([...node.prereqs.map(p => `${p}>${node.id}`), ...node.children.map(k => `${node.id}>${k}`)])
  const [main, sub] = splitTitle(node.title)
  // 进页面时缺哪一块就提哪一块；读的途中不再变动
  const [missing] = useState(() => node.prereqs.map(p => nodeById.get(p)!).filter(p => (mastery[p.id] ?? 0) < LEARNED).sort((a, b) => b.weight - a.weight || b.start - a.start))
  const lack = missing[0], lackWhy = lack && (c?.links?.[lack.id] || why(lack.id, node.id))

  const passages = useMemo(() => c ? ['hook', ...c.body.map((_, i) => 'b' + i), ...(c.memo ? ['memo'] : [])] : [], [c])
  const voice = useNarration(node.id, passages), reading = (k: string) => voice.key === k ? ' reading' : ''
  useEffect(() => { if (voice.key) document.querySelector(`[data-say="${voice.key}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [voice.key])
  const woven = useMemo(() => c ? weave(c.body.map(b => b.p), c.terms ?? []) : null, [c])

  const size = main.length <= 4 ? 'xl' : main.length <= 7 ? 'l' : main.length <= 10 ? 'm' : 's'
  const title = <header className={`ls-title ${size}`}>
    <h1>{main.split(/(?<=[、与])/).map((s, i) => <span key={i}>{s}</span>)}{sub && <small>{sub}</small>}</h1>
    <p className="ls-when">{fmtSpan(node)}<a href={href('era/' + era.id)}>{era.name}</a><b style={{ color: THREAD_COLOR[node.thread] }}>{graph.threads[node.thread]}</b></p>
  </header>
  const listen = voice.ok && voice.state === 'idle' && <button className="ls-listen" onClick={voice.play}>听讲解</button>
  const hint = lack && <p className="ls-hint">建议先看<a href={href('node/' + lack.id)}>{lack.title}</a>。{lackWhy}{missing.length > 1 && <span>另外还缺{missing.slice(1).map((m, i) => <Fragment key={m.id}>{i > 0 && '、'}<a href={href('node/' + m.id)}>{m.title}</a></Fragment>)}。</span>}</p>
  const lead = c ? <p className={'ls-hook' + reading('hook')} data-say="hook">{c.hook}</p>
    : c === null ? <p className="ls-hook">这一篇还在誊写。{node.gist || '可以先看它从哪里来、往哪里去，沿着水走到上下游，那里也许已经写好了。'}</p> : <p className="ls-hook ls-wait">展卷中</p>

  return <article className="ls" style={{ '--tc': THREAD_COLOR[node.thread] } as CSSProperties}>
    {vertical ? <>{title}<div className="ls-lead">{lead}{listen}{hint}</div><Waters node={node} mastery={mastery} vertical /></>
      : <><Waters node={node} mastery={mastery} vertical={false}>{title}</Waters><div className="ls-lead">{lead}{listen}{hint}</div></>}

    {c && woven && <div className="ls-body">
      {c.body.map((b, i) => <Row key={i} h={b.h} className={'ls-sec' + reading('b' + i)} note={i === 0 && !noMargin ? <Facts c={c} id={node.id} rest={woven.rest} /> : undefined}>
        <p data-say={'b' + i}>{woven.out[i]}</p>
      </Row>)}
      {noMargin && <Row className="ls-facts"><Facts c={c} id={node.id} rest={woven.rest} /></Row>}
      {c.source && <Source s={c.source} />}
      {c.myth && <Row h="容易误会" className="ls-myth"><p className="wrong">{c.myth.wrong}</p><p>{c.myth.right}</p></Row>}
      {c.aside && <Row h="趣闻" className="ls-aside"><p>{c.aside}</p></Row>}
      {c.disputed && <Row h="学界还在争" className="ls-disputed"><p>{c.disputed}</p></Row>}
      {c.memo && <div className={'ls-memo' + reading('memo')} data-say="memo"><p>{(c.memo.match(/[^，。；：、？！]+[，。；：、？！」]*/g) ?? [c.memo]).map((s, i) => <span key={i}>{s}</span>)}</p></div>}
    </div>}

    <Finish node={node} own={own} ready={!!c} questions={questions} />
    <Onward node={node} mastery={mastery} why={why} places={!!c?.places?.length} />

    {voice.state !== 'idle' && <div className="ls-player" role="group" aria-label="讲解录音（AI 合成语音）">
      <span>{voice.state === 'failed' ? '录音没取到，请检查网络。停在' : voice.state === 'paused' ? '停在' : '正在读'}{voice.key === 'hook' ? '开头' : voice.key === 'memo' ? '记忆抓手' : `「${c?.body[+(voice.key ?? 'b0').slice(1)]?.h}」`}</span><small>AI 合成语音</small>
      {voice.state === 'playing' ? <button onClick={voice.pause}>暂停</button> : <button onClick={voice.play}>{voice.state === 'failed' ? '重试' : '继续'}</button>}
      <button onClick={voice.stop}>不听了</button>
    </div>}
  </article>
}

/** 旁注：时、地、人，像写在书眉上的批语 */
function Facts({ c, id, rest }: { c: NodeContent; id: string; rest: { t: string; d: string }[] }) {
  return <dl className="facts">
    <div><dt>时</dt><dd>{c.facts.time}</dd></div>
    <div><dt>地</dt><dd>{c.facts.place}
      {!!c.places?.length && <ul>{c.places.map(p => <li key={p.name}>{p.name}{p.modern && p.modern !== p.name && <span>今{p.modern.replace(/^今/, '')}</span>}</li>)}</ul>}
      {!!c.places?.length && <a className="ls-link" href={href('atlas?node=' + id)}>在舆图上看</a>}</dd></div>
    {!!c.facts.people?.length && <div><dt>人</dt><dd><ul>{c.facts.people.map(p => <li key={p.name}><b>{p.name}</b>{p.role && <span>{p.role}</span>}</li>)}</ul></dd></div>}
    {!!rest.length && <div><dt>词</dt><dd><ul>{rest.map(t => <li key={t.t}><b>{t.t}</b><span>{t.d}</span></li>)}</ul></dd></div>}
  </dl>
}

/** 读到末尾上第一层颜色，三题把颜色补足 */
function Finish({ node, own, ready, questions }: { node: GNode; own: number; ready: boolean; questions: ReturnType<typeof useEraQuestions> }) {
  const end = useRef<HTMLDivElement>(null), markRead = useStore(s => s.markRead), [fresh, setFresh] = useState(false), [score, setScore] = useState<boolean[]>([])
  const [round, setRound] = useState(0)
  const three = useMemo(() => questions ? pickThree(questions, node.id) : undefined, [questions, node.id, round])
  useEffect(() => {
    if (!ready || !end.current) return
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return
      io.disconnect()
      if (useStore.getState().read[node.id]) return
      markRead(node.id); setFresh(true)
      if (navigator.userActivation?.hasBeenActive !== false) [0, 4, 7].forEach((s, i) => pluck(s, .16, i * .16))
    }, { threshold: .6 })
    io.observe(end.current); return () => io.disconnect()
  }, [ready, node.id, markRead])
  const full = own >= .99, was = useRef(full)
  useEffect(() => { if (full && !was.current) { was.current = true; chimeDone() } }, [full])
  const left = Math.max(0, Math.round((1 - own - (own < .29 ? .3 : 0)) / .7 * 3))
  const line = !ready ? '讲解写好以后，读完就会给这座山上色。' : full ? '青绿已足，山脊描了金。' : own >= .29 ? `${fresh && own < .35 ? '这座山上了第一层颜色。' : '这座山已经有了颜色。'}再答对 ${left} 道不同的题，就能染满描金。` : '读到这里，山就开始上色。'
  if (!ready && !three?.length) return null
  return <section className="ls-finish">
    <div className="ls-mount">
      <div ref={end}><Peak id={node.id} color={own} detail className={fresh ? 'fresh' : ''} label={`${node.title}，设色 ${Math.round(own * 100)}%`} /></div>
      <p aria-live="polite">{line}</p>
    </div>
    <div className="ls-quiz">
      <h2>随堂三题</h2>
      {three === undefined ? null : three.length ? <>{three.map((q, i) => <Quiz key={round + q.id} q={q} n={i + 1} onDone={r => setScore(s => [...s, r])} />)}
        {score.length === three.length && <p className="qz-sum">{score.every(Boolean) ? `${three.length} 道全对。` : `答对 ${score.filter(Boolean).length} 道，错 ${score.filter(r => !r).length} 道。`}{!full && <button className="ls-link" onClick={() => { setScore([]); setRound(r => r + 1) }}>再来一组</button>}<a className="ls-link" href={href(`exam?mode=practice&node=${node.id}`)}>去科场专练这一处</a></p>}</>
        : <p className="ls-empty">这一篇的题目还没出好。先顺着水往下游走，回头再来答。</p>}
    </div>
  </section>
}

function Onward({ node, mastery, why, places }: { node: GNode; mastery: Record<string, number>; why: (a: string, b: string) => string; places: boolean }) {
  const kin = useMemo(() => nodesOfEra(node.era).slice().sort((a, b) => a.start - b.start || a.end - b.end), [node.era]), i = kin.findIndex(n => n.id === node.id)
  const eras = graph.eras, ei = eras.findIndex(e => e.id === node.era), prev = kin[i - 1], next = kin[i + 1]
  // 先推前因已齐、分量重的
  const gap = (n: GNode) => n.prereqs.filter(p => p !== node.id && (mastery[p] ?? 0) < LEARNED).length
  const on = node.children.map(k => nodeById.get(k)!).sort((a, b) => +((mastery[a.id] ?? 0) >= LEARNED) - +((mastery[b.id] ?? 0) >= LEARNED) || gap(a) - gap(b) || b.weight - a.weight).slice(0, 3)
  return <nav className="ls-on" aria-label="下一步">
    <h2>下一步去哪</h2>
    <div className="ls-on-main">
      {on.length ? <ol>{on.map((n, k) => <li key={n.id} className={k ? '' : 'first'}><a href={href('node/' + n.id)}><b>{n.title}</b><span>{why(node.id, n.id) || fmtSpan(n)}</span></a></li>)}</ol>
        : <p className="ls-empty">这股水没有下游了。{next ? '按时间接着往下读就好。' : '换一个时代看看。'}</p>}
      <p className="ls-doors"><a className="btn" href={href('?focus=' + node.id)}>在江山图上溯源</a>{places && <a className="btn ghost" href={href('atlas?node=' + node.id)}>在舆图上看</a>}</p>
    </div>
    <div className="ls-turn">
      {prev ? <a href={href('node/' + prev.id)}><span>上一处</span><b>{prev.title}</b></a> : ei > 0 ? <a href={href('era/' + eras[ei - 1].id)}><span>上一个时代</span><b>{eras[ei - 1].name}</b></a> : <i />}
      {next ? <a href={href('node/' + next.id)}><span>下一处</span><b>{next.title}</b></a> : ei < eras.length - 1 ? <a href={href('era/' + eras[ei + 1].id)}><span>下一个时代</span><b>{eras[ei + 1].name}</b></a> : <i />}
    </div>
  </nav>
}

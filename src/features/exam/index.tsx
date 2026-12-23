import { useEffect, useState } from 'react'
import { eraById, nodeById } from '../../lib/data'
import { href, useRoute } from '../../lib/router'
import { useStore } from '../../lib/store'
import { ERA_EXAM, LEVELS } from './compose'
import { Composer, Report, Review, WrongBook } from './Desk'
import { Hall, Ticket } from './Hall'
import { DrillResult, EraResult, LevelResult } from './Result'
import { Runner } from './Runner'
import { type Bank, type Slot, eraOf, freshFirst, readPaper, startDrill, startEra, useBank, usePaper } from './session'
import './exam.css'

/** #/exam：不带 mode 是大厅；level&n、era&era、practice[&node]、drill、review、wrong、report */
export default function Exam() {
  const { query } = useRoute(), bank = useBank(), get = (k: string) => query.get(k) ?? ''
  const mode = get('mode'), n = +get('n'), node = get('node'), era = get('era'), last = get('view') === 'last', key = `${mode}/${n}/${node}/${era}/${last}`
  useEffect(() => { scrollTo(0, 0) }, [key])
  if (!bank) return <div className="loading">备卷中</div>
  const page = mode === 'level' && LEVELS[n - 1] ? <LevelRoom n={n} bank={bank} last={last} />
    : mode === 'era' && eraById.has(era) ? <EraRoom era={era} bank={bank} last={last} />
    : mode === 'practice' && nodeById.has(node) ? <NodeRoom node={node} bank={bank} />
    : mode === 'practice' ? <Composer bank={bank} /> : mode === 'drill' ? <DrillRoom bank={bank} />
    : mode === 'review' ? <Review bank={bank} /> : mode === 'wrong' ? <WrongBook bank={bank} /> : mode === 'report' ? <Report /> : <Hall bank={bank} />
  return <div className={`ex${mode === 'level' && n >= 5 ? ' night' : ''}`} key={key}>{page}</div>
}

/**
 * 考试卷的去留。上一场考完再进来，看到的是新卷的入口，不是旧成绩；
 * 刚交的卷子把地址换成 view=last，刷新页面仍能看到成绩单。
 */
function useMine(slot: Slot, key: string, last: boolean) {
  const p = usePaper(slot), mine = p?.key === key ? p : null, [stale] = useState(() => mine?.done && !last ? mine.at : 0)
  const fresh = !!mine?.done && mine.at !== stale && !last
  useEffect(() => { if (fresh) location.replace(`${location.hash}&view=last`) }, [fresh])
  return mine && mine.at !== stale ? mine : null
}
function LevelRoom({ n, bank, last }: { n: number; bank: Bank; last: boolean }) {
  const p = useMine('level', String(n), last), [review, setReview] = useState(false)
  if (!p) return <Ticket n={n} bank={bank} />
  if (!p.done) return <Runner slot="level" bank={bank} />
  return review ? <Runner slot="level" bank={bank} review onExit={() => setReview(false)} /> : <LevelResult p={p} bank={bank} onReview={() => setReview(true)} />
}
function EraRoom({ era, bank, last }: { era: string; bank: Bank; last: boolean }) {
  const p = useMine('era', era, last), [review, setReview] = useState(false), e = eraById.get(era)!, best = useStore(s => s.flags[`exam.era.${era}`]) as { score: number; total: number } | undefined
  const again = () => { startEra(era, bank); if (last) location.replace(`#/exam?mode=era&era=${era}`) }
  if (!p) {
    const have = [...bank.values()].filter(q => eraOf(q) === era).length, n = Math.min(have, ERA_EXAM.count), other = readPaper('era')
    return <div className="ex-ticket"><div><a className="ex-back" href={href('exam')}>回科场</a><h1>{e.name}小考</h1>
      {have ? <><p>{n} 题，对 {Math.ceil(n * ERA_EXAM.need)} 题算过，不限时，交卷后统一批改。每座山轮着问，不会盯着一处。</p>{best && <p>你最好的一次是 {best.score}/{best.total}。</p>}
        {other && !other.done && <p>没交的「{other.title}」会作废。</p>}
        <div className="ex-row"><button type="button" className="btn" onClick={again}>开卷</button><a className="btn ghost" href={href(`era/${era}`)}>先看看{e.name}</a></div></>
        : <><p>这个时代的题还没有入库，先去别处看看。</p><div className="ex-row"><a className="btn" href={href(`era/${era}`)}>去看{e.name}</a></div></>}</div></div>
  }
  if (!p.done) return <Runner slot="era" bank={bank} />
  return review ? <Runner slot="era" bank={bank} review onExit={() => setReview(false)} /> : <EraResult p={p} bank={bank} onReview={() => setReview(true)} onAgain={again} />
}
function DrillView({ bank, onAgain }: { bank: Bank; onAgain?: () => void }) {
  const p = usePaper('drill')!, [review, setReview] = useState(false)
  if (!p.done) return <Runner slot="drill" bank={bank} key={p.at} onExit={() => useStore.getState().setFlag('exam.save.drill', { ...p, done: Date.now() })} />
  return review ? <Runner slot="drill" bank={bank} review onExit={() => setReview(false)} /> : <DrillResult p={p} bank={bank} onReview={() => setReview(true)} onAgain={onAgain} />
}
const DrillRoom = ({ bank }: { bank: Bank }) => usePaper('drill') ? <DrillView bank={bank} /> : <Composer bank={bank} />

/** 练一个知识点：以它为主的题在前，牵涉到它的题补足到十道 */
function NodeRoom({ node, bank }: { node: string; bank: Bank }) {
  const p = usePaper('drill'), nd = nodeById.get(node)!, all = [...bank.values()], main = all.filter(q => q.nodes[0] === node), side = all.filter(q => q.nodes.indexOf(node) > 0)
  const start = () => startDrill(node, nd.title, [...freshFirst(main), ...freshFirst(side)].slice(0, 10).map(q => q.id)), any = main.length + side.length > 0
  const [ready, setReady] = useState(() => { const o = readPaper('drill'); return !!o && !o.done && o.key === node })
  useEffect(() => { if (!ready && any) { start(); setReady(true) } }, [])
  if (!any) return <div className="ex-ticket"><div><a className="ex-back" href={href('exam')}>回科场</a><h1>{nd.title}</h1><p>这座山还没有题。先去读讲解，读过也会添颜色。</p><div className="ex-row"><a className="btn" href={href(`node/${node}`)}>读讲解</a><a className="btn ghost" href={href('exam?mode=practice')}>练别的</a></div></div></div>
  return ready && p?.key === node ? <DrillView bank={bank} onAgain={start} /> : null
}

import { useMemo, type CSSProperties } from 'react'
import { href, useRoute } from '../../lib/router'
import { Chain } from './Chain'
import { Choice, type Seen } from './Choice'
import { Scroll, type Bests } from './Scroll'
import { GiltFilter, Outline, Peak, river, useFlag, usePeakRatio, useSize } from './shared'

export default function Play() {
  const { query } = useRoute(), game = query.get('game'), given = query.get('seed')
  const seed = useMemo(() => given ? +given : Math.floor(Math.random() * 2 ** 31), [given, game])
  if (game === 'chain') return <Chain seed={seed} key={seed} />
  if (game === 'choice') return <Choice open={query.get('d')} />
  if (game === 'scroll') return <Scroll seed={seed} key={seed} />
  return <Hall />
}
function Hall() {
  const [best] = useFlag('play.chain.best', 0), [wins] = useFlag('play.chain.wins', 0)
  const [seen] = useFlag<Record<string, Seen>>('play.choice.seen', {}), [run] = useFlag('play.scroll.run', 0), [bests] = useFlag<Bests>('play.scroll.best', {})
  const n = Object.keys(seen).length, same = Object.values(seen).filter(s => s.same).length, played = Object.keys(bests).length
  return <div className="hall"><GiltFilter /><h1 className="sr-only">推演</h1>
    <a className="hall-chain" href={href('play?game=chain')}>
      <HallRiver />
      <div className="hall-text"><h2>断流补江</h2><p>一条因果江，几座山被搬走了，水断在半路。把对的山放回去，水就冲过去。</p><small>{wins ? `补通过 ${wins} 条江，最长连通 ${best} 条` : '先从四座山的小溪开始'}</small></div>
    </a>
    <a className="hall-choice" href={href('play?game=choice')}>
      <div className="hall-slip" aria-hidden><span>局中人亲启</span></div>
      <div className="hall-text"><h2>历史抉择</h2><p>拆开一封密信，你就是局中人。先选，再看这条路通向哪里，最后和古人对一对。</p><small>{n ? `拆过 ${n} 封，${same} 次和古人想到一起` : '没有标准答案，史实也不等于正确'}</small></div>
    </a>
    <a className="hall-scroll" href={href('play?game=scroll')}>
      <div className="hall-strip" aria-hidden>{['pre-farm', 'cq-iron', 'st-canal', 'ls-city', 'mi-zhenghe', 'wq-xinhai'].map((id, i) => <Peak key={id} id={id} mode={i > 3 ? 'ink' : 'color'} />)}</div>
      <div className="hall-text"><h2>时序排卷</h2><p>每次拿到一座山，把它插进长卷里该在的年代。插错三次，卷子就合上。</p><small>{played ? `最长一气放对 ${run} 座` : '只问先后，不背年份'}</small></div>
    </a>
  </div>
}
/** 入口处的样江：和玩法里同一套画法，第三座山被搬走了。 */
function HallRiver() {
  const [ref, { w, h }] = useSize<HTMLDivElement>(), ratio = usePeakRatio(), thin = w < 500
  const at = ([[-.08, .5], [.23, thin ? .72 : .64], [.53, thin ? .82 : .74], [.82, thin ? .9 : .88], [1.1, .95]] as const).map(([x, y]) => [x * w, y * h] as [number, number])
  const water = river(at)
  const box = (i: number, r: number, tall: number) => { const hh = Math.min(tall * h, w * .3 / r); return { left: at[i][0], top: at[i][1], '--w': `${hh * r}px`, '--h': `${hh}px` } as CSSProperties }
  return <div className="hall-river" ref={ref} aria-hidden>{w > 0 && <>
    <div className="ch-spot is-wet" style={box(1, ratio('qh-unify'), thin ? .23 : .34)}><Peak id="qh-unify" mode="gilt" className="ch-shape" /></div>
    <div className="ch-spot ch-gap is-active" style={box(2, 1.25, thin ? .2 : .28)}><span className="ch-shape"><Outline dashed /></span></div>
    <div className="ch-spot" style={box(3, ratio('st-anshi'), .3)}><Peak id="st-anshi" mode="gilt" className="ch-shape" /></div>
    <svg className="ch-river" width={w} height={h}><path className="ch-moat" d={water.bank} />{water.segs.map((l, i) => <g key={i}><path className="ch-bed" d={l[0]} /><path className="ch-bed" d={l[l.length - 1]} />
      {l.map((d, k) => <path key={k} className="ch-water" d={d} pathLength={1} style={{ strokeDashoffset: i === 0 ? 0 : i === 1 ? .5 + (k * 7 % 5) * .04 : 1 }} />)}</g>)}</svg></>}
  </div>
}

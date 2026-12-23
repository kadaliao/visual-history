import { useMemo, useState } from 'react'
import { THREAD_COLOR, edgeByKey, graph, nodeById } from '../../lib/data'
import { go, href } from '../../lib/router'
import type { Thread } from '../../lib/types'
import { useMastery } from '../../ui/useMastery'
import { RANKS } from '../../lib/store'
import { LEVELS, placeOf, ringSeat } from './compose'
import { cn } from './grade'
import { type Advice, type Result, prescribe, tally } from './plan'
import { type Bank, type Paper, getQ, nameOf, savePaper, scoreOf, startDrill, useWho } from './session'

/** 榜上的前人。都是确实取得过这一级功名（或考过这一级）的人 */
const PEERS: { cap: string; list: [string, string][] }[] = [
  { cap: '', list: [] },
  { cap: '县试、府试的榜写成圆圈，五十人一圈，叫「团案」。鲁迅 1898 年考过会稽县试，榜上写着「三图三十七」，就是第三圈第三十七名。', list: [] },
  { cap: '这几位不同年，凑成一榜给你作伴。', list: [['顾炎武', '十四岁进学'], ['蒲松龄', '县、府、院三试都是第一，此后乡试屡考不中'], ['吴敬梓', '后来写了《儒林外史》'], ['陈独秀', '1896 年院试第一']] },
  { cap: '乡试在秋天放榜，正逢桂花开，所以叫桂榜。这几位不同年，凑成一榜。', list: [['唐寅', '1498 年应天府解元'], ['海瑞', '1549 年中举，会试没有考上'], ['左宗棠', '1832 年中举，三次会试都没中'], ['梁启超', '1889 年中举，虚岁十七']] },
  { cap: '会试在春天放榜，正逢杏花开，所以叫杏榜。这几位不同年，凑成一榜。', list: [['王鏊', '1475 年会试第一'], ['唐顺之', '1529 年会试第一'], ['徐光启', '1604 年考中'], ['林则徐', '1811 年考中'], ['蔡元培', '1890 年会试考中，1892 年补殿试']] },
  { cap: '借宋仁宗嘉祐二年（1057）这一榜和你同年。它常被称作科举史上最耀眼的一榜。', list: [['苏轼', ''], ['苏辙', ''], ['曾巩', ''], ['张载', ''], ['程颢', ''], ['吕惠卿', ''], ['曾布', ''], ['王韶', '']] },
  { cap: '历代状元里的几位。', list: [['文天祥', '1256 年状元'], ['杨慎', '1511 年状元'], ['张謇', '1894 年状元'], ['刘春霖', '1904 年，最后一名状元']] },
]
const FAILED = ['', '', '', '蒲松龄考乡试，从青年考到白头也没有中。', '左宗棠三次会试都没中，后来带兵收复了新疆。', '北宋中期以前，殿试也会黜落人。', '']

export function LevelResult({ p, bank, onReview }: { p: Paper; bank: Bank; onReview: () => void }) {
  const lv = LEVELS[+p.key - 1], score = scoreOf(p), pass = score >= p.need, who = useWho(), night = lv.n >= 5
  const [open, setOpen] = useState(() => Date.now() - p.done > 6e4), next = LEVELS[lv.n]
  if (!open) return <div className="ex-unseal">
    <div className="ex-flap"><span>弥封</span><b>{p.cell}</b></div>
    <h1>{p.late ? '香尽，收卷' : '卷子交上去了'}</h1>
    <p>{lv.n >= 3 && lv.n <= 4 ? '姓名糊住，再由誊录生用朱笔重抄一遍，考官看不到名字，也认不出笔迹。现在卷子已经批完。' : '姓名糊住了，考官只看得到座号。现在卷子已经批完。'}</p>
    <button type="button" className="btn" autoFocus onClick={() => setOpen(true)}>拆弥封，看榜</button>
  </div>
  return <div className={`ex-result${night ? ' on-night' : ''}`}>
    <section className="ex-board-wrap">
      <div className="ex-board-t">
        <h1>{pass ? `${lv.board}有名` : '榜上无名'}</h1>
        <p className="ex-score"><b>{score}</b> / {p.qids.length} 题，及格 {p.need} 题</p>
        <p>{pass ? `${placeOf(lv, score, cn)}。${lv.n === 6 ? '' : '从今天起你是'}${lv.n === 6 ? '' : RANKS[lv.n] + '。'}` : `差 ${p.need - score} 题。${p.late ? '香先烧完了，下次把拿不准的先跳过去。' : ''}${FAILED[lv.n]}`}</p>
        {lv.n === 5 && <Examiners lost={p.qids.length - score} />}
        <div className="ex-row">
          {pass && next && <a className="btn" href={href(`exam?mode=level&n=${next.n}`)}>去考{next.name}</a>}
          {!pass && <button type="button" className="btn" onClick={() => { savePaper('level', null); go(`exam?mode=level&n=${lv.n}`) }}>再考一次</button>}
          <button type="button" className="btn ghost" onClick={onReview}>逐题回看</button>
        </div>
      </div>
      {pass ? lv.n === 1 ? <Ring seat={ringSeat(lv, score)} name={nameOf(who)} /> : <div className={`ex-board b${lv.n}`} role="list" aria-label={lv.board}>
        <h2 aria-hidden="true">{lv.board}</h2>
        <p role="listitem" className="me"><b>{nameOf(who)}</b><small>{who.from ? `${who.from}人，` : ''}{placeOf(lv, score, cn).split('，')[0]}</small></p>
        {PEERS[lv.n].list.map(([n, d]) => <p role="listitem" key={n}><b>{n}</b>{d && <small>{d}</small>}</p>)}
      </div> : <div className="ex-board none" aria-hidden="true"><h2>{lv.board}</h2>{Array.from({ length: 6 }, (_, i) => <p key={i} />)}</div>}
      {pass && <p className="ex-cap">{PEERS[lv.n].cap}</p>}
    </section>
    <Sheet results={resultsOf(p, bank)} title="成绩单" />
  </div>
}
/** 榜上的老写法：二十写廿，三十写卅，四十写卌 */
const seatNo = (n: number) => n < 20 || n === 50 ? cn(n) : '廿卅卌'[Math.floor(n / 10) - 2] + (n % 10 ? cn(n % 10) : '')
function Ring({ seat, name }: { seat: number; name: string }) {
  return <div className="ex-ringboard" role="img" aria-label={`团案，${name}在第 ${seat} 位`}><b className="mid">中</b>
    {Array.from({ length: 50 }, (_, i) => { const a = (i / 50) * 2 * Math.PI, me = i + 1 === seat, r = me ? 37 : 44; return <span key={i} className={me ? 'me' : ''} style={{ left: `${50 + r * Math.sin(a)}%`, top: `${50 - r * Math.cos(a)}%` }}>{me ? name : seatNo(i + 1)}</span> })}</div>
}
/** 清代殿试由八位读卷大臣各画记号，好的画圈，往下是尖、点、直、叉 */
function Examiners({ lost }: { lost: number }) {
  const pen = Math.round(lost / 6 * 8), M = ['○', '△', '、', '｜', '✕'], marks = Array.from({ length: 8 }, (_, i) => M[Math.min(4, Math.floor((pen + i) / 8))])
  return <p className="ex-examiners"><span aria-label={`八位读卷大臣的记号：${marks.join('')}`}>{marks.join(' ')}</span>清代殿试由八位读卷大臣各画一个记号，圈最好，往下是尖、点、直、叉。</p>
}

export function EraResult({ p, bank, onReview, onAgain }: { p: Paper; bank: Bank; onReview: () => void; onAgain: () => void }) {
  const score = scoreOf(p), pass = score >= p.need, era = graph.eras.find(e => e.id === p.key)!
  return <div className="ex-result"><section className="ex-board-wrap"><div className="ex-board-t">
    <h1>{pass ? `${era.name}，过了` : p.need - score <= 2 ? `${era.name}，还差一点` : `${era.name}，还没过`}</h1>
    <p className="ex-score"><b>{score}</b> / {p.qids.length} 题，及格 {p.need} 题</p>
    <p>{pass ? '答对的题已经给这一带的山添了颜色。' : `再对 ${p.need - score} 题就过。先看看错在哪几座山。`}</p>
    <div className="ex-row"><button type="button" className="btn" onClick={onReview}>逐题回看</button><button type="button" className="btn ghost" onClick={onAgain}>换一卷再考</button><a className="btn ghost" href={href(`era/${era.id}`)}>回{era.name}</a></div>
  </div></section><Sheet results={resultsOf(p, bank)} title="成绩单" /></div>
}

export function DrillResult({ p, bank, onReview, onAgain }: { p: Paper; bank: Bank; onReview: () => void; onAgain?: () => void }) {
  const score = scoreOf(p), bad = p.qids.filter(id => !p.graded[id]), m = useMastery(), nd = nodeById.get(p.key)
  return <div className="ex-result"><section className="ex-board-wrap"><div className="ex-board-t">
    <h1>{bad.length === 0 ? `${cn(p.qids.length)}题全对` : score ? `${cn(p.qids.length)}题，对了${cn(score)}题` : `${cn(p.qids.length)}题都没答对`}</h1>
    <p>{nd ? `「${nd.title}」现在设色 ${Math.round(m[nd.id] * 100)}%。${m[nd.id] >= 1 ? '这座山已经染满。' : '读过讲解、答对三道不同的题，就会染满。'}` : bad.length ? '错的题已经记进错题本，今天就会再问你。' : '这几题隔些天会再来问你一次。'}</p>
    <div className="ex-row">
      {bad.length > 0 && <button type="button" className="btn" onClick={() => { startDrill(p.key, p.title, bad); go('exam?mode=drill') }}>错的{cn(bad.length)}题再做一遍</button>}
      <button type="button" className="btn ghost" onClick={onReview}>逐题回看</button>
      {nd && <a className="btn ghost" href={href(`node/${nd.id}`)}>读讲解</a>}
      {onAgain && <button type="button" className="btn ghost" onClick={onAgain}>再来一组</button>}
      <a className="btn ghost" href={href('exam')}>回科场</a>
    </div>
    {nd && nd.children.length > 0 && !bad.length && <p>顺流往下，可以接着练 {nd.children.slice(0, 3).map((c, i) => <span key={c}>{i > 0 && '、'}<a className="ex-a" href={href(`exam?mode=practice&node=${c}`)}>{nodeById.get(c)!.title}</a></span>)}。</p>}
  </div></section>{(!nd || bad.length > 0) && <Sheet results={resultsOf(p, bank)} title="这一组的成绩" brief={!!nd} />}</div>
}
export const resultsOf = (p: Paper, bank: Bank): Result[] => p.qids.flatMap(id => { const q = getQ(bank, id); return q && id in p.graded ? [{ node: q.nodes[0], right: p.graded[id] }] : [] })

/** 成绩单：先补哪几座山、六个主题、各时代 */
export function Sheet({ results, title, brief }: { results: Result[]; title: string; brief?: boolean }) {
  const m = useMastery(), adv = useMemo(() => prescribe(results, m, id => nodeById.get(id)), [results, m])
  const th = tally(results, id => nodeById.get(id)?.thread), er = tally(results, id => nodeById.get(id)?.era)
  const row = (k: string, name: string, color: string, t?: { right: number; total: number }) => <li key={k} className={t ? '' : 'nil'}><span>{name}</span><i><b style={{ width: `${t ? t.right / t.total * 100 : 0}%`, background: color }} /></i><em>{t ? `${t.right}/${t.total}` : '没考到'}</em></li>
  const worst = [...th].filter(([, t]) => t.total >= 3).sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total)[0]
  const worstE = [...er].filter(([, t]) => t.total >= 3).sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total)[0]
  const say = (x: typeof worst, nm: (k: string) => string, many: boolean) => x && many && x[1].right / x[1].total < .75 ? `${nm(x[0])}最弱，${x[1].total} 题对了 ${x[1].right} 题。` : x && many ? '没有明显的短板。' : '题还太少，看不出强弱。'
  return <section className="ex-sheet"><h2>{title}</h2>
    <div className="ex-sheet-g">
      <div className="ex-advice"><h3>先补哪几座山</h3>{adv.length ? <><p>按上游到下游排。前因没立稳，后果就记不牢，所以从第一座补起。</p><ol>{adv.map(a => <AdviceRow key={a.id} a={a} />)}</ol></> : <p>{results.every(r => r.right) ? '没有答错的知识点。可以去考下一级，或者自己组一卷难题。' : '没有特别薄弱的山，零星几处错题重做一遍就好。'}</p>}</div>
      {!brief && <div><h3>六个主题</h3><p>{say(worst, k => graph.threads[k as Thread], th.size > 1)}</p><ul className="ex-bars">{(Object.keys(graph.threads) as Thread[]).map(k => row(k, graph.threads[k], THREAD_COLOR[k], th.get(k)))}</ul></div>}
      {!brief && er.size > 1 && <div><h3>各个时代</h3><p>{say(worstE, k => graph.eras.find(e => e.id === k)!.name, true)}</p><ul className="ex-bars">{graph.eras.filter(e => er.has(e.id)).map(e => row(e.id, e.name, 'var(--ink-2)', er.get(e.id)))}</ul></div>}
    </div></section>
}
function AdviceRow({ a }: { a: Advice }) {
  const n = nodeById.get(a.id)!, to = a.blocks[0], t = to && nodeById.get(to)!.title, why = to && edgeByKey.get(`${a.id}>${to}`)?.why
  const many = a.blocks.length > 1, more = many ? `等 ${a.blocks.length} 处` : ''
  return <li><a href={href(`node/${a.id}`)}>{n.title}</a>
    <p>{!to ? `错了 ${a.wrong} 题。前因没看出问题，先补它自己。` : a.unlearned ? `你错在「${t}」${more}，${many ? '它们' : '它'}的前因「${n.title}」还没学过。${why ?? ''}` : `它自己错了 ${a.wrong} 题，又是「${t}」${more}的上游。${why ?? ''}`}</p>
    <p className="ex-row"><a className="ex-a" href={href(`node/${a.id}`)}>读讲解</a><a className="ex-a" href={href(`exam?mode=practice&node=${a.id}`)}>练几题</a><a className="ex-a" href={href(`?focus=${a.id}`)}>溯源</a></p></li>
}

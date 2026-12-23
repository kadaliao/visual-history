import { useState } from 'react'
import { graph } from '../../lib/data'
import { go, href } from '../../lib/router'
import { RANKS, useStore } from '../../lib/store'
import { useMastery } from '../../ui/useMastery'
import { LEVELS, type Level, ZHUANGYUAN_MASTERY } from './compose'
import { Modal } from './bits'
import { dueNow } from './plan'
import { type Bank, FACES, type Who, nameOf, poolOf, readPaper, savePaper, saveWho, scoreOf, startLevel, usePaper, useWho } from './session'
import { left } from './Runner'

/** 还不能进场的原因；null＝可以考 */
function useGate(bank: Bank) {
  const rank = useStore(s => s.rank), exams = useStore(s => s.exams), m = useMastery()
  const avg = graph.nodes.reduce((s, n) => s + m[n.id], 0) / graph.nodes.length
  return (lv: Level): string | null => {
    if (rank < lv.n - 1) {
      const prev = LEVELS[lv.n - 2], best = Math.max(-1, ...exams.filter(e => e.level === prev.n).map(e => e.score))
      return `要先过${prev.name}，得了${RANKS[prev.n]}的功名才能来。${rank < prev.n - 1 ? '' : best < 0 ? `${prev.name}你还没考过。` : `${prev.name}你最好对了 ${best} 题，再多对 ${prev.need - best} 题就过。`}`
    }
    if (lv.n === 6 && avg < ZHUANGYUAN_MASTERY) return `状元要通晓全局：整幅江山的设色要到 ${ZHUANGYUAN_MASTERY * 100}%，你现在是 ${Math.floor(avg * 100)}%。读讲解、答对题都会添颜色。`
    const have = poolOf(lv.n, bank).length, want = lv.count - lv.chains
    return have < want ? `这一关要从题库里抽 ${want} 题，现在合适的只有 ${have} 题，等题库补上再开。` : null
  }
}

export function Hall({ bank }: { bank: Bank }) {
  const rank = useStore(s => s.rank), at = useStore(s => s.attempts), flags = useStore(s => s.flags), gate = useGate(bank)
  const lvP = usePaper('level'), eraP = usePaper('era'), drP = usePaper('drill')
  const next = LEVELS[Math.min(rank, 5)], [sel, setSel] = useState(next.n), lv = LEVELS[sel - 1], shut = gate(lv)
  const due = dueNow(at, Date.now()).filter(([id]) => bank.has(id) || id.startsWith('ce:')), wrong = Object.values(at).filter(a => a.wrong > 0), unfixed = wrong.filter(a => !a.right).length
  const open = [lvP && !lvP.done && { p: lvP, to: `mode=level&n=${lvP.key}` }, eraP && !eraP.done && { p: eraP, to: `mode=era&era=${eraP.key}` }, drP && !drP.done && { p: drP, to: 'mode=drill' }].filter(x => !!x)
  return <div className="ex-hall">
    <section className="ex-gate">
      <div className="ex-gate-t"><h1>科场</h1>
        <p>{rank === 0 ? '你现在是白身，没有功名。六级考试一级一级往上考，考过了，榜上写你的名字。' : rank === 6 ? '你已是状元。再往上没有功名了，可以回来温书，或者重考任何一级。' : `你现在是${RANKS[rank]}。再过一关，就是${RANKS[rank + 1]}。`}</p>
        {open.length > 0 && <div className="ex-open"><h2>没答完的卷子</h2>{open.map(({ p, to }) => <a key={to} href={href(`exam?${to}`)}><b>{p.title}</b><span>答到第 {p.cur + 1} 题，共 {p.qids.length} 题{p.limit ? `，香还剩 ${left(p.limit - p.used)}` : ''}</span></a>)}</div>}
        <div className="ex-now" id="ex-level" role="tabpanel" aria-labelledby={`ex-tab${sel}`}><h2>{lv.name}</h2><p>{lv.pitch}</p>
        {shut ? <p className="ex-shut">{shut}</p> : <a className="btn" href={href(`exam?mode=level&n=${lv.n}`)}>{lvP && !lvP.done && lvP.key === String(lv.n) ? '接着答' : rank >= lv.n ? '再考一次' : '领考引进场'}</a>}
        {lvP && lvP.done > 0 && lvP.key === String(lv.n) && <p>上次对了 {scoreOf(lvP)} 题。<a className="ex-a" href={href(`exam?mode=level&n=${lv.n}&view=last`)}>看那张卷子</a></p>}
      </div>
      </div>
      <div className="ex-steps" role="tablist" aria-label="六级考试">{LEVELS.map(l => {
        const st = rank >= l.n ? 'past' : rank === l.n - 1 ? 'now' : 'far'
        return <button key={l.n} type="button" role="tab" id={`ex-tab${l.n}`} aria-controls="ex-level" aria-selected={sel === l.n} tabIndex={sel === l.n ? 0 : -1} className={`${st}${l.n > 4 ? ' night' : ''}`} style={{ '--s': l.n } as React.CSSProperties} onClick={() => setSel(l.n)}
          onKeyDown={e => { const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const k = (l.n - 1 + d + 6) % 6 + 1; setSel(k); document.getElementById(`ex-tab${k}`)?.focus() }}>
          <span><b>{l.name}</b><em>{l.scope.split('，')[0]}</em></span><small>{st === 'past' ? `已得${RANKS[l.n]}` : `得${RANKS[l.n]}`}</small>{st === 'past' && <i aria-hidden="true">中</i>}</button>
      })}</div>
    </section>

    <section className="ex-level" aria-label={`${lv.name}的规矩`}>
      <dl><div><dt>范围</dt><dd>{lv.scope}</dd></div><div><dt>题量</dt><dd>{lv.count} 题</dd></div><div><dt>难度</dt><dd>{[lv.mix[0] && `易 ${lv.mix[0]}`, lv.mix[1] && `中 ${lv.mix[1]}`, lv.mix[2] && `难 ${lv.mix[2]}`, lv.chains && `策问 ${lv.chains}`].filter(Boolean).join('，')}</dd></div><div><dt>限时</dt><dd>一炷香，{lv.minutes} 分钟</dd></div><div><dt>及格</dt><dd>答对 {lv.need} 题</dd></div></dl>
      <p className="ex-truth"><b>和真的科举不一样</b>{lv.truth}</p>
    </section>

    <section className="ex-desks">
      <a href={href('exam?mode=review')}><h2>今日温书</h2><b>{due.length}</b><p>{due.length ? '题到了该再想一遍的日子。' : Object.keys(at).length ? '题到期。今天不用温书。' : '题到期。做过题以后，这里会按日子排好复习。'}</p></a>
      <a href={href('exam?mode=wrong')}><h2>错题本</h2><b>{unfixed}</b><p>{unfixed ? '题还没改对。' : wrong.length ? '题没改对，旧账都清了。' : '题。答错的会自动记在这里。'}</p></a>
      <a href={href('exam?mode=practice')}><h2>自己组卷</h2><b>{bank.size}</b><p>题任你挑，按时代、主题、难度、题型。</p></a>
      <a href={href('exam?mode=report')}><h2>强弱分析</h2><b>{Object.keys(at).length}</b><p>题做过，看看哪里薄弱、先补哪座山。</p></a>
    </section>

    <section className="ex-eras"><h2>时代小考</h2><p>每个时代十二题，对九题算过，不限时。</p>
      <ul>{graph.eras.map(e => { const r = flags[`exam.era.${e.id}`] as { score: number; total: number; passed: boolean } | undefined; return <li key={e.id}><a href={href(`exam?mode=era&era=${e.id}`)} className={r?.passed ? 'pass' : ''}>{e.name}<small>{r ? r.passed ? `过了，${r.score}/${r.total}` : `最好 ${r.score}/${r.total}` : '没考过'}</small></a></li> })}</ul>
    </section>
  </div>
}

/** 考引：进场凭证 */
export function Ticket({ n, bank }: { n: number; bank: Bank }) {
  const lv = LEVELS[n - 1], shut = useGate(bank)(lv), saved = useWho(), [w, setW] = useState<Who>(saved), old = readPaper('level'), [warn, setWarn] = useState(false)
  if (shut) return <div className="ex-ticket"><div><a className="ex-back" href={href('exam')}>回科场</a><h1>{lv.name}还进不去</h1><p>{shut}</p><div className="ex-row"><a className="btn" href={href(n > 1 && useStore.getState().rank < n - 1 ? `exam?mode=level&n=${useStore.getState().rank + 1}` : 'exam?mode=practice')}>{n > 1 && useStore.getState().rank < n - 1 ? `先去${LEVELS[useStore.getState().rank].name}` : '先去练习'}</a></div></div></div>
  const enter = () => { saveWho(w); startLevel(n, bank); scrollTo(0, 0) }
  const busy = old && !old.done
  return <div className="ex-ticket">
    <form onSubmit={e => { e.preventDefault(); busy ? setWarn(true) : enter() }}>
      <a className="ex-back" href={href('exam')}>回科场</a>
      <h1>{lv.name}</h1><p>进场要凭考引。上面写清姓名、籍贯和相貌，防人替考；进场以后，卷子上的姓名会被糊住。</p>
      <label>姓名<input value={w.name} maxLength={6} autoComplete="off" placeholder="不写就叫无名氏" onChange={e => setW({ ...w, name: e.target.value })} /></label>
      <label>籍贯<input value={w.from} maxLength={6} autoComplete="off" placeholder="可以不写，比如 吴县" onChange={e => setW({ ...w, from: e.target.value })} /></label>
      <fieldset><legend>相貌</legend>{FACES.map(f => <label key={f}><input type="radio" name="face" checked={w.face === f} onChange={() => setW({ ...w, face: f })} />{f}</label>)}</fieldset>
      <button className="btn">进场，点香</button>
      <p className="ex-small">只存在这台设备上。{lv.count} 题，{lv.minutes} 分钟，对 {lv.need} 题算过。交卷后统一批改。</p>
    </form>
    <div className="ex-pass" aria-hidden="true"><p className="big">{lv.name}考引</p><p>姓名<b>{nameOf(w)}</b></p><p>籍贯<b>{w.from.trim() || '未填'}</b></p><p>相貌<b>{w.face === '不写' ? '未填' : w.face}</b></p><p>考场<b>{lv.place}</b></p><i>{lv.place.slice(-2)}<br />验讫</i></div>
    {warn && old && <Modal label="作废旧卷" onClose={() => setWarn(false)}><h2>{old.title}的卷子还没交</h2><p>答到第 {old.cur + 1} 题。现在进{lv.name}，那张卷子就作废，不记成绩。</p><div className="ex-row"><button type="button" className="btn" onClick={() => go(`exam?mode=level&n=${old.key}`)}>回去答完</button><button type="button" className="btn ghost" onClick={() => { savePaper('level', null); enter() }}>作废，进{lv.name}</button></div></Modal>}
  </div>
}

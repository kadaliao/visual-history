import { useStore } from '../../lib/store'
import { useMedia } from './hooks'
/** 史料原文。竖排时像刻本：双边栏、界行，从右往左读 */
export function Source({ s }: { s: { text: string; from: string; plain: string } }) {
  const narrow = useMedia('(max-width: 1160px)'), saved = useStore(v => v.flags['lesson.vertical']) as boolean | undefined, setFlag = useStore(v => v.setFlag)
  const v = saved ?? !narrow
  const text = s.text.replace(/\s*\n\s*/g, '')
  return <section className={`src ${v ? 'src-v' : 'src-h'}`} aria-label="史料">
    <div className="src-in">
      <div className="src-page" tabIndex={v ? 0 : undefined} role={v ? 'group' : undefined} aria-label={v ? '刻本竖排，从右往左读' : undefined}>
        <blockquote>{text}<cite>{s.from}</cite></blockquote>
      </div>
      <div className="src-side">
        <h2>原文在说什么</h2>
        <p>{s.plain}</p>
        <button className="ls-link" onClick={() => setFlag('lesson.vertical', !v)}>{v ? '改成横排' : '改成竖排'}</button>
      </div>
    </div>
  </section>
}

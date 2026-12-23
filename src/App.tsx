import { lazy, Suspense, useEffect } from 'react'
import { useRoute, href } from './lib/router'
import { useStore, RANKS } from './lib/store'
const Shanhe = lazy(() => import('./features/shanhe'))
const Lesson = lazy(() => import('./features/lesson'))
const EraPage = lazy(() => import('./features/lesson/EraPage'))
const Exam = lazy(() => import('./features/exam'))
const Atlas = lazy(() => import('./features/atlas'))
const Chronicle = lazy(() => import('./features/atlas/Chronicle'))
const Play = lazy(() => import('./features/play'))
const Treasury = lazy(() => import('./features/play/Treasury'))
const NAV: [string, string, string[]][] = [['', '江山图', ['', 'node', 'era']], ['exam', '科场', ['exam']], ['play', '推演', ['play']], ['atlas', '舆图', ['atlas']], ['chronicle', '年表', ['chronicle']], ['treasury', '图鉴', ['treasury']]]

export function App() {
  const r = useRoute(); const sound = useStore(s => s.sound), toggle = useStore(s => s.toggleSound), rank = useStore(s => s.rank)
  // 江山图常驻：切到别的页面只是藏起来，返回时不重建场景
  const home = r.page === ''
  useEffect(() => { if (!home) window.scrollTo(0, 0) }, [r.page, r.arg, home])
  return <div className="app">
    <nav className="spine" aria-label="主导航">
      <a className="spine-title" href={href('')} aria-label="山河设色，回到江山图">山河设色</a>
      <div className="spine-links">{NAV.map(([p, t, on]) => <a key={p} href={href(p)} aria-current={on.includes(r.page) ? 'page' : undefined}>{t}</a>)}</div>
      <div className="spine-foot"><span className="spine-rank" title="科场功名">{RANKS[rank]}</span><button onClick={toggle} aria-pressed={sound} aria-label="声音">{sound ? '有声' : '静音'}</button></div>
    </nav>
    <main className="stage">
      <Suspense fallback={<div className="loading">展卷中</div>}>
        <Shanhe active={home} />
        {r.page === 'node' && <Lesson id={r.arg} key={r.arg} />}
        {r.page === 'era' && <EraPage id={r.arg} key={r.arg} />}
        {r.page === 'exam' && <Exam />}
        {r.page === 'atlas' && <Atlas />}
        {r.page === 'chronicle' && <Chronicle />}
        {r.page === 'play' && <Play />}
        {r.page === 'treasury' && <Treasury />}
      </Suspense>
    </main>
  </div>
}

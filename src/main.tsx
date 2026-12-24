import { createRoot } from 'react-dom/client'
import '@chinese-fonts/jhlst/dist/京華老宋体v2_002/result.css'
import '@chinese-fonts/lxgwwenkai/dist/LXGWWenKai-Regular/result.css'
import '@chinese-fonts/syst/dist/SourceHanSerifCN/result.css'
import './styles.css'
import { App } from './App'

// 直接打开江山图时，趁脚本还在下载就先取山峰图
if (/^#?\/?(\?|$)/.test(location.hash)) for (const f of ['tex/silk', ...Array.from({ length: 10 }, (_, i) => `peaks/p${String(i + 1).padStart(2, '0')}`)]) { const im = new Image(); im.fetchPriority = 'high'; im.src = `${import.meta.env.BASE_URL}img/${f}.webp` }
createRoot(document.getElementById('root')!).render(<App />)

import { createRoot } from 'react-dom/client'
import '@chinese-fonts/jhlst/dist/京華老宋体v2_002/result.css'
import '@chinese-fonts/lxgwwenkai/dist/LXGWWenKai-Regular/result.css'
import '@chinese-fonts/syst/dist/SourceHanSerifCN/result.css'
import './styles.css'
import { App } from './App'
createRoot(document.getElementById('root')!).render(<App />)

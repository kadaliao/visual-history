import { useCallback, useEffect, useRef, useState } from 'react'
import voice from '../../data/voice.json'
// 播放预先录好的讲解（AI 合成语音）。一段正文一个文件：public/voice/<知识点>/<段>.m4a，
// voice.json 记着每段的文字指纹，跟在地址后面，重录以后浏览器不会拿到旧的。
const table = voice as Record<string, Record<string, string>>
const src = (id: string, key: string) => `${import.meta.env.BASE_URL}voice/${id}/${key}.m4a?v=${table[id][key]}`
const GAP = 550   // 段与段之间停一停，毫秒

export function useNarration(id: string, keys: string[]) {
  const [at, setAt] = useState(-1), [state, setState] = useState<'idle' | 'playing' | 'paused' | 'failed'>('idle')
  const el = useRef<HTMLAudioElement | null>(null), next = useRef<HTMLAudioElement | null>(null), timer = useRef(0), run = useRef(0)
  const ok = keys.length > 0 && keys.every(k => table[id]?.[k])
  const halt = useCallback(() => { run.current++; clearTimeout(timer.current); el.current?.pause() }, [])
  useEffect(() => () => { halt(); el.current?.removeAttribute('src'); el.current = null }, [halt])

  const start = useCallback((i: number) => {
    halt()
    if (i >= keys.length) { setAt(-1); setState('idle'); return }
    // 始终用同一个 audio：手机浏览器只放行用户点过的那一个
    const a = el.current ??= new Audio(), me = run.current, live = () => run.current === me
    const fail = () => { if (live()) setState('failed') }
    a.onended = () => { if (live()) timer.current = window.setTimeout(() => live() && start(i + 1), GAP) }
    a.onerror = fail
    a.src = src(id, keys[i]); setAt(i); setState('playing')
    a.play().catch(e => { if (e?.name !== 'AbortError') fail() })
    if (keys[i + 1]) { const n = next.current = new Audio(); n.preload = 'auto'; n.src = src(id, keys[i + 1]) }   // 先把下一段取回来
  }, [halt, id, keys])

  const play = useCallback(() => {
    const a = el.current
    if (state !== 'paused' || !a) return start(Math.max(0, at))
    if (a.ended) return start(at + 1)   // 正好停在两段之间
    const me = ++run.current, live = () => run.current === me
    a.onended = () => { if (live()) timer.current = window.setTimeout(() => live() && start(at + 1), GAP) }
    a.onerror = () => { if (live()) setState('failed') }
    setState('playing'); a.play().catch(e => { if (live() && e?.name !== 'AbortError') setState('failed') })
  }, [at, start, state])
  return { ok, state, key: at >= 0 ? keys[at] : undefined, play, pause: () => { halt(); setState('paused') }, stop: () => { halt(); setAt(-1); setState('idle') } }
}

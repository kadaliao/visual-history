import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
// 用系统自带的中文声音朗读。逐句播放：长段一次塞进去，部分浏览器会在十几秒后哑掉。
export interface Passage { key: string; text: string }
const zh = (v: SpeechSynthesisVoice) => /^zh|^cmn/i.test(v.lang)
const rank = (v: SpeechSynthesisVoice) => (/CN|Hans/i.test(v.lang) ? 0 : 4) + (/premium|enhanced|natural|自然|优质/i.test(v.name) ? 0 : 1) + (v.default ? 0 : .5)

export function useNarration(items: Passage[]) {
  const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const [at, setAt] = useState(-1), [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle'), run = useRef(0)
  const lines = useMemo(() => items.flatMap(p => (p.text.match(/[^。！？；\n]+[。！？；]?[」』”）]*/g) ?? []).map(t => ({ key: p.key, text: t.trim() })).filter(l => l.text)), [items])
  useEffect(() => {
    if (!synth) return
    const pick = () => setVoice(synth.getVoices().filter(zh).sort((a, b) => rank(a) - rank(b))[0] ?? null)
    pick(); synth.addEventListener?.('voiceschanged', pick)
    return () => { synth.removeEventListener?.('voiceschanged', pick); run.current++; synth.cancel() }
  }, [synth])
  const speak = useCallback((i: number) => {
    if (!synth || !voice) return
    const me = ++run.current; synth.cancel()
    if (i >= lines.length) { setAt(-1); setState('idle'); return }
    const u = new SpeechSynthesisUtterance(lines[i].text); u.voice = voice; u.lang = voice.lang; u.rate = .95
    u.onend = () => { if (run.current === me) speak(i + 1) }
    u.onerror = () => { if (run.current === me) { setState('idle'); setAt(-1) } }
    setAt(i); setState('playing'); synth.speak(u)
  }, [synth, voice, lines])
  return {
    ok: !!voice && lines.length > 0, state, key: at >= 0 ? lines[at]?.key : undefined,
    play: () => speak(Math.max(0, at)),
    pause: () => { run.current++; synth?.cancel(); setState('paused') },   // 停在这一句，继续时从句首再读
    stop: () => { run.current++; synth?.cancel(); setAt(-1); setState('idle') },
  }
}

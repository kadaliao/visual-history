import { useEffect, useState, useSyncExternalStore } from 'react'
import { edgeByKey, edgeKey, loadContent, loadQuestions, nodeById } from '../../lib/data'
import type { EraContent, Question } from '../../lib/types'

export function useMedia(q: string) {
  return useSyncExternalStore(f => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(q).matches)
}
/** undefined＝还在取，null＝没有内容 */
export function useEraContent(era: string | undefined) {
  const [c, set] = useState<EraContent | null | undefined>(undefined)
  useEffect(() => { let on = true; set(undefined); if (!era) return set(null); loadContent(era).then(v => on && set(v), () => on && set(null)); return () => { on = false } }, [era])
  return c
}
export function useEraQuestions(era: string | undefined) {
  const [q, set] = useState<Question[] | undefined>(undefined)
  useEffect(() => { let on = true; set(undefined); if (!era) return set([]); loadQuestions(era).then(v => on && set(v), () => on && set([])); return () => { on = false } }, [era])
  return q
}
/** 江河上的那句话。graph.json 里还没编进来时，直接去下游时代的内容里取 */
export function useWhy(keys: string[]) {
  const [extra, set] = useState<Record<string, string>>({}), sig = keys.join()
  useEffect(() => {
    let on = true
    const miss = sig.split(',').filter(k => k && !edgeByKey.get(k)?.why), eras = new Set(miss.map(k => nodeById.get(k.split('>')[1])!.era))
    eras.forEach(e => loadContent(e).then(c => {
      if (!on || !c) return
      const got: Record<string, string> = {}
      for (const k of miss) { const [a, b] = k.split('>'); const w = c.nodes?.[b]?.links?.[a]; if (w) got[k] = w }
      if (Object.keys(got).length) set(s => ({ ...s, ...got }))
    }, () => {}))
    return () => { on = false }
  }, [sig])
  return (from: string, to: string) => edgeByKey.get(edgeKey(from, to))?.why || extra[edgeKey(from, to)] || ''
}
/** 冒号前是主名，冒号后是副题 */
export const splitTitle = (t: string) => { const [a, ...b] = t.split('：'); return [a, b.join('：')] as const }

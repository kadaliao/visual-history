import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { graph, img } from '../../lib/data'
import { href } from '../../lib/router'
import { useStore } from '../../lib/store'
import { hash, indexGraph } from './logic'
import './play.css'

export const ix = indexGraph(graph)
export const title = (id: string) => ix.node.get(id)?.title ?? id
export const q = (id: string) => `「${title(id)}」`
/** 界面上写年份：公元后也带「年」，史前写约数。 */
export const yearOf = (y: number) => y <= -10000 ? `约 ${Math.round(-y / 10000)} 万年前` : y < 0 ? `前 ${-y} 年` : `${y} 年`

/** 夹在汉字中间的年份：数字开头的前面空一格。 */
export const yr = (y: number) => (y > 0 ? ' ' : '') + yearOf(y)

export function useFlag<T>(key: string, init: T): [T, (v: T) => void] {
  const v = useStore(s => s.flags[key]) as T | undefined, set = useStore(s => s.setFlag)
  return [v ?? init, useCallback((x: T) => set(key, x), [set, key])]
}
export function useSize<E extends HTMLElement>() {
  const ref = useRef<E>(null), [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const read = () => set(s => s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight })
    read(); const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

const hs = graph.nodes.map(n => n.h), H0 = Math.min(...hs), H1 = Math.max(...hs)
/** 山高归一到 0–1，和江山图用同一个 h。 */
export const tall = (id: string) => ((ix.node.get(id)?.h ?? H0) - H0) / (H1 - H0)
const missing = new Set<string>()
const peakSrc = (id: string) => `peaks/p${String(hash(id) % 10 + 1).padStart(2, '0')}.webp`
/** 十张山图的宽高比。山名要落在山顶上，得先知道山有多高。 */
const ratios = new Map<string, number>(); let asked: Promise<void> | null = null
export function usePeakRatio() {
  const [, tick] = useState(0)
  useEffect(() => {
    let on = true
    asked ??= Promise.all([...new Set(graph.nodes.map(n => peakSrc(n.id)))].map(src => new Promise<void>(ok => {
      const im = new Image(); im.onload = () => { ratios.set(src, im.naturalWidth / im.naturalHeight); ok() }; im.onerror = () => ok(); im.src = img(src)
    }))).then(() => {})
    void asked.then(() => on && tick(x => x + 1)); return () => { on = false }
  }, [])
  return (id: string) => ratios.get(peakSrc(id)) ?? 1.25
}
type Pt = [number, number]
/** 每段江取几股水纹，源头细，越往下游越宽。横着走的江沿山脚起伏，竖着走的江绕着山脚折返。 */
export function river(p: Pt[], down = false) {
  const at = (i: number): Pt => p[Math.max(0, Math.min(p.length - 1, i))], N = 36, mid: Pt[] = [], n = down ? 2 : 3
  for (let i = 0; i < p.length - 1; i++) {
    const a = at(i), b = at(i + 1), pre = at(i - 1), nxt = at(i + 2), dx = b[0] - a[0]
    const c1: Pt = down ? [a[0] + dx * 1.25, a[1] + 2] : [a[0] + (b[0] - pre[0]) / 5, a[1] + (b[1] - pre[1]) / 5]
    const c2: Pt = down ? [b[0] + dx * .3, b[1]] : [b[0] - (nxt[0] - a[0]) / 5, b[1] - (nxt[1] - a[1]) / 5]
    for (let k = i ? 1 : 0; k <= N; k++) { const t = k / N, u = 1 - t; mid.push([0, 1].map(d => u ** 3 * a[d] + 3 * u * u * t * c1[d] + 3 * u * t * t * c2[d] + t ** 3 * b[d]) as Pt) }
  }
  const rail = (s: number, pad = 0): Pt[] => mid.map(([x, y], k) => {
    const u = mid[Math.max(0, k - 2)], v = mid[Math.min(mid.length - 1, k + 2)], L = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, g = k / N
    const half = ((down ? 2.4 : 4.4) + g * (down ? .5 : .75)) * Math.min(1, .3 + g * 1.4), off = s * half + Math.sin(g * 7 + s * 1.7) * (down ? 1.1 : 2) * Math.min(1, g * 2) + Math.sign(s) * pad
    return [x - (v[1] - u[1]) / L * off, y + (v[0] - u[0]) / L * off]
  })
  const d = (l: Pt[]) => 'M' + l.map(q => q.map(c => c.toFixed(1)).join(' ')).join('L'), rails = Array.from({ length: 2 * n + 1 }, (_, k) => rail(k - n))
  return { bank: d([...rail(-n, 4), ...rail(n, down ? 4 : 70).reverse()]) + 'Z', segs: p.slice(1).map((_, i) => rails.map(r => d(r.slice(i * N, (i + 1) * N + 1)))) }
}
/** 一座山。color 青绿，ink 墨稿，gilt 磁青泥金。图没到时用手勾的山形顶上。 */
export function Peak({ id, mode, className = '', style }: { id: string; mode: 'color' | 'ink' | 'gilt'; className?: string; style?: CSSProperties }) {
  const k = hash(id), src = peakSrc(id)
  const [bad, setBad] = useState(missing.has(src))
  const flip = k & 64 ? { scale: '-1 1' } : null
  return <span className={`pk pk-${mode} ${className}`} style={style} aria-hidden>
    {bad ? <Outline style={flip ?? undefined} /> : <img src={img(src)} alt="" draggable={false} style={flip ?? undefined} onError={() => { missing.add(src); setBad(true) }} />}
  </span>
}
export function Outline({ dashed, style }: { dashed?: boolean; style?: CSSProperties }) {
  return <svg className={dashed ? 'pk-line is-dashed' : 'pk-line'} viewBox="0 0 200 160" preserveAspectRatio="xMidYMax meet" style={style} aria-hidden>
    <path className="pk-body" d="M4 158C22 150 28 118 44 108C54 102 58 84 66 62C74 40 84 14 100 8C116 12 122 34 130 52C136 68 146 74 152 92C158 110 176 146 196 158Z" />
    {!dashed && <path className="pk-fold" d="M100 8C94 40 82 74 74 158M100 12C108 48 112 90 108 158M66 62C62 92 52 124 42 158M130 52C134 92 142 126 150 158M152 92C156 118 166 140 172 158" />}
  </svg>
}
/** 把青绿山的金线提出来，落在磁青底上。整页放一份即可。 */
export function GiltFilter() {
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden><filter id="play-gilt" colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
    <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.5 .9 -.9 0 -.52" result="line" />
    <feFlood style={{ floodColor: 'var(--gold-lt)' }} /><feComposite in2="line" operator="in" result="gold" />
    <feFlood style={{ floodColor: 'var(--night-2)' }} /><feComposite in2="SourceAlpha" operator="in" result="body" />
    <feMerge><feMergeNode in="body" /><feMergeNode in="gold" /></feMerge>
  </filter></svg>
}
export function GameBar({ name, children }: { name: string; children?: ReactNode }) {
  return <header className="play-bar"><a className="play-back" href={href('play')}>推演</a><h1>{name}</h1><div className="play-bar-side">{children}</div></header>
}

import { useMemo, useState } from 'react'
import { img } from '../../lib/data'
import { peakFile } from '../../lib/peaks'
import { hash, rng, smooth, type Pt } from './river'

// 一座山：墨线稿 + 青绿设色层。color 0–1 为设色程度，满了描金。
interface Ridge { d: string; folds: string[] }
function build(id: string, detail: boolean): Ridge[] {
  const r = rng(hash(id)), n = detail ? 4 : 2, out: Ridge[] = []
  const slots = detail ? [[62, 92, 62], [118, 80, 74], [36, 56, 46], [150, 48, 42]] : [[88, 88, 70], [132, 56, 48]]
  for (let k = 0; k < n; k++) {
    const [cx0, h0, half0] = slots[k], cx = cx0 + 16 + (r() - .5) * 14, h = h0 * (.9 + r() * .22), half = half0 * (.86 + r() * .2)
    const steps = detail ? 14 : 9, jag = Array.from({ length: steps + 1 }, () => (r() - .5)), lean = (r() - .5) * .3
    const line = (s: number, from = 0, to = 1): Pt[] => {
      const p: Pt[] = []
      for (let i = 0; i <= steps; i++) {
        const t = i / steps; if (t < from || t > to) continue
        const u = t * 2 - 1, prof = Math.pow(Math.max(0, 1 - Math.abs(u - lean * (1 - u * u))), .82)
        p.push({ x: cx + u * half * s + jag[i] * 5 * s, y: 118 - (prof * h + jag[i] * h * .1 * (prof > .05 ? 1 : 0)) * s })
      }
      return p
    }
    const folds = (detail ? [.84, .68, .52, .36] : [.7]).map((s, i) => smooth(line(s, .16 + r() * .16, .62 + r() * .24 - i * .02)))
    out.push({ d: smooth(line(1)), folds })
  }
  return out
}
function Drawn({ id, color, detail = false, className, label }: { id: string; color: number; detail?: boolean; className?: string; label?: string }) {
  const ridges = useMemo(() => build(id, detail), [id, detail]), g = 'pk' + hash(id) + (detail ? 'd' : '')
  const back = [...ridges].map((v, i) => ({ ...v, i })).reverse(), gold = color >= .99
  return <svg className={`peak ${className ?? ''}`} viewBox="0 0 200 122" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <defs>
      <linearGradient id={g + 'a'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--azurite)" /><stop offset=".42" stopColor="var(--malachite)" /><stop offset="1" stopColor="var(--silk-dk)" /></linearGradient>
      <linearGradient id={g + 'b'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--malachite)" /><stop offset=".6" stopColor="var(--malachite)" stopOpacity=".75" /><stop offset="1" stopColor="var(--ochre)" stopOpacity=".5" /></linearGradient>
    </defs>
    {back.map(v => <g key={v.i}>
      <path d={v.d} className="peak-paper" />
      <path d={v.d} fill={`url(#${g}${v.i % 2 ? 'b' : 'a'})`} className="peak-paint" style={{ opacity: color <= 0 ? 0 : .3 + color * .7 }} />
      {v.folds.map((f, j) => <path key={j} d={f} className={gold ? 'peak-fold gold' : 'peak-fold'} />)}
      <path d={v.d} className={gold ? 'peak-line gold' : 'peak-line'} />
    </g>)}
  </svg>
}

/** 水墨滤镜：亮度换成浓淡墨，原画的金线反成墨线，外轮廓勾一道。每页放一份 */
export const InkDefs = () => <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}><filter id="ls-ink" x="-4%" y="-4%" width="108%" height="104%" colorInterpolationFilters="sRGB">
  <feColorMatrix in="SourceGraphic" values=".3 .55 .15 0 0 .3 .55 .15 0 0 .3 .55 .15 0 0 0 0 0 1 0" result="g" />
  <feComponentTransfer in="g" result="wash"><feFuncR type="table" tableValues=".11 .11 .15 .34 .62 .82 .9 .92 .92" /><feFuncG type="table" tableValues=".1 .1 .13 .31 .57 .76 .84 .87 .87" /><feFuncB type="table" tableValues=".08 .08 .1 .25 .48 .65 .73 .76 .76" /></feComponentTransfer>
  <feFlood floodColor="#8a8a8a" result="mid" /><feMerge result="flat"><feMergeNode in="mid" /><feMergeNode in="g" /></feMerge>
  <feGaussianBlur in="flat" stdDeviation="1.1" result="soft" />
  <feComposite in="flat" in2="soft" operator="arithmetic" k1="0" k2="-5" k3="5" k4="1" result="diff" />
  <feColorMatrix in="diff" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1" result="lines" />
  <feBlend in="lines" in2="wash" mode="multiply" /><feComposite in2="SourceAlpha" operator="in" result="body" />
  <feGaussianBlur in="SourceAlpha" stdDeviation=".9" /><feColorMatrix values="0 0 0 0 .13 0 0 0 0 .114 0 0 0 0 .09 0 0 0 3 -.3" result="rim" />
  <feMerge><feMergeNode in="rim" /><feMergeNode in="body" /></feMerge>
</filter></svg>

const lost = new Set<string>()
/** 一座山。没学时是水墨稿，学得越多颜色越足；图没到时用线稿代替 */
export function Peak({ id, color, detail = false, className = '', label }: { id: string; color: number; detail?: boolean; className?: string; label?: string }) {
  const src = peakFile(id), [bad, setBad] = useState(lost.has(src)), full = color >= .99
  if (bad) return <Drawn id={id} color={color} detail={detail} className={className} label={label} />
  const c = color <= 0 ? 0 : .2 + color * .8
  return <span className={`peak peak-img ${full ? 'full' : ''} ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <img className="ink" src={img(src)} alt="" onError={() => { lost.add(src); setBad(true) }} /><img className="hue" src={img(src)} alt="" style={{ opacity: c }} />
  </span>
}

// 水系的几何：把几段首尾相接的贝塞尔曲线变成一条有宽窄、有岸线的河
export interface Pt { x: number; y: number }
export type Seg = [Pt, Pt, Pt, Pt]
export interface Ribbon { bed: string; bankA: string; bankB: string; flow: string[] }

export const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
export const rng = (seed: number) => { let s = (seed % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

/** 水面宽度：后世用到它的地方越多，水越宽 */
export const riverWidth = (influence: number) => 7 + Math.sqrt(influence) * 1.7

const f = (n: number) => n.toFixed(1)
/** 过各点的平滑曲线 */
export function smooth(p: Pt[], move = true) {
  let d = `${move ? 'M' : 'L'}${f(p[0].x)} ${f(p[0].y)}`
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)]
    d += `C${f(b.x + (c.x - a.x) / 6)} ${f(b.y + (c.y - a.y) / 6)} ${f(c.x - (e.x - b.x) / 6)} ${f(c.y - (e.y - b.y) / 6)} ${f(c.x)} ${f(c.y)}`
  }
  return d
}

/** 直段 */
export const run = (a: Pt, b: Pt): Seg => [a, { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 }, { x: a.x + (b.x - a.x) * 2 / 3, y: a.y + (b.y - a.y) * 2 / 3 }, b]
/** S 形弯，两端都是水平（或竖直）的 */
export const bend = (a: Pt, b: Pt, vertical = false, k = .52): Seg => vertical
  ? [a, { x: a.x, y: a.y + (b.y - a.y) * k }, { x: b.x, y: b.y - (b.y - a.y) * k }, b]
  : [a, { x: a.x + (b.x - a.x) * k, y: a.y }, { x: b.x - (b.x - a.x) * k, y: b.y }, b]
/** 直角弯。横着出发的拐向竖直，firstVertical 则相反 */
export const turn = (a: Pt, b: Pt, firstVertical = false): Seg => {
  const c = firstVertical ? { x: a.x, y: b.y } : { x: b.x, y: a.y }, m = (p: Pt): Pt => ({ x: p.x + (c.x - p.x) * .56, y: p.y + (c.y - p.y) * .56 })
  return [a, m(a), m(b), b]
}

const at = ([a, b, c, d]: Seg, t: number): Pt => { const u = 1 - t; return { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y } }

/** w0、w1 为两端水面宽；tip0、tip1 表示这一端是源头或尽头，水面收成细流 */
export function course(segs: Seg[], w0: number, w1: number, seed: string, tip0 = false, tip1 = false): Ribbon {
  const r = rng(hash(seed)), ph = r() * 6.28, ph2 = r() * 6.28, path: Pt[] = []
  for (const s of segs) { const n = Math.max(3, Math.min(30, Math.round((Math.abs(s[3].x - s[0].x) + Math.abs(s[3].y - s[0].y)) / 14))); for (let i = path.length ? 1 : 0; i <= n; i++) path.push(at(s, i / n)) }
  const dist = [0]; for (let i = 1; i < path.length; i++) dist.push(dist[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y))
  const len = dist.at(-1)! || 1, A: Pt[] = [], B: Pt[] = [], L: Pt[][] = [[], [], []], taper = Math.min(64, len * .4)
  path.forEach((p, i) => {
    const t = dist[i] / len, q = path[Math.min(path.length - 1, i + 1)], o = path[Math.max(0, i - 1)]
    const dx = q.x - o.x, dy = q.y - o.y, m = Math.hypot(dx, dy) || 1, nx = -dy / m, ny = dx / m
    const ease = (d: number) => { const e = Math.min(1, d / taper); return .1 + .9 * e * (2 - e) }
    const w = (w0 + (w1 - w0) * t) * (tip0 ? ease(dist[i]) : 1) * (tip1 ? ease(len - dist[i]) : 1), calm = Math.min(1, dist[i] / 60, (len - dist[i]) / 60)   // 两端不晃，便于和山脚、别的水接上
    const sway = Math.sin(t * 9 + ph) * w * .18 * calm, a = w / 2 + Math.sin(t * 13 + ph2) * w * .09 * calm, b = w / 2 + Math.sin(t * 11 + ph) * w * .09 * calm
    const put = (to: Pt[], k: number) => to.push({ x: p.x + nx * k, y: p.y + ny * k })
    put(A, a + sway); put(B, sway - b); put(L[0], a * .66 + sway); put(L[1], sway - b * .66); put(L[2], sway + Math.sin(dist[i] / 11 + ph) * w * .13 * calm)
  })
  return { bed: smooth(A) + smooth([...B].reverse(), false) + 'Z', bankA: smooth(A), bankB: smooth(B), flow: L.map(l => smooth(l)) }
}
export const sRiver = (p0: Pt, p1: Pt, w0: number, w1: number, seed: string, vertical = false) => course([bend(p0, p1, vertical)], w0, w1, seed)

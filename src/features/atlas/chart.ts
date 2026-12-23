import { graph, THREAD_COLOR } from '../../lib/data'
import type { GNode, Thread } from '../../lib/types'
import { PEOPLE, type Person } from './data/people'
import { POLITIES, type Polity } from './data/polities'
import { WORLD, type WorldEvent } from './data/world'
import { C } from './mapview'
import { astro, fmtY, hist, span, THIS_YEAR } from './time'

export type Hit = { kind: 'node'; n: GNode } | { kind: 'person'; p: Person } | { kind: 'polity'; p: Polity } | { kind: 'world'; w: WorldEvent }
export const hitKey = (h: Hit | null) => !h ? '' : h.kind === 'node' ? h.n.id : h.kind === 'person' ? 'p' + h.p.name : h.kind === 'world' ? 'w' + h.w.name : GID.get(h.p)!
export interface Mark { from: number; to: number; text: string; main: boolean }
const DISPLAY = "'KingHwa_OldSong','Source Han Serif CN VF','Songti SC',serif", BODY = "'Source Han Serif CN VF','Songti SC',serif"
const TH = Object.keys(graph.threads) as Thread[], A0 = astro(-10000), A1 = THIS_YEAR + 1, OLDEST = 1700000
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** 每条水道固定三行。行号与缩放无关，缩放时知识点不会上下跳。 */
const ROWS = 3
const rowOf = new Map<string, number>()
for (const t of TH) { const rows: [number, number][][] = Array.from({ length: ROWS }, () => []); for (const n of graph.nodes.filter(n => n.thread === t).sort((a, b) => a.start - b.start)) { const a = Math.max(-12000, n.start), b = Math.max(n.end, a + (a > 1840 ? 9 : a > -800 ? 46 : 420)); let best = 0, bv = Infinity; rows.forEach((r, i) => { const v = r.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0) + i * .01; if (v < bv) { bv = v; best = i } }); rows[best].push([a, b]); rowOf.set(n.id, best) } }
const pack = <T,>(l: T[], f: (t: T) => [number, number], n: number) => { const ends: number[] = Array(n).fill(-1e9), out = new Map<T, number>(); for (const t of l) { const [a, b] = f(t); let i = ends.findIndex(e => e <= a); if (i < 0) i = ends.indexOf(Math.min(...ends)); ends[i] = b; out.set(t, i) } return out }
/** 同一政权因为让位拆成几块画，合成一组：只在最大的一块上写名字 */
const GID = new Map<Polity, string>(), LEAD = new Set<Polity>()
for (const p of POLITIES) if (!GID.has(p)) { const grp = [p]; for (let i = 0; i < grp.length; i++) for (const q of POLITIES) if (q.name === p.name && !grp.includes(q) && q.from <= grp[i].to && q.to >= grp[i].from) grp.push(q); grp.forEach(q => GID.set(q, 'd' + p.name + p.from)); LEAD.add(grp.reduce((a, b) => (b.to - b.from) * (b.y1 - b.y0) > (a.to - a.from) * (a.y1 - a.y0) ? b : a)) }
const PRI = [...graph.nodes].sort((a, b) => b.weight - a.weight || b.influence - a.influence), WPRI = [...WORLD].sort((a, b) => b.w - a.w)
const PEOPLE_S = [...PEOPLE].sort((a, b) => a.b - b.b)
export const NODES_BY_TIME = [...graph.nodes].sort((a, b) => a.start - b.start || a.end - b.end)

interface Lay { gut: number; ruler: number; strip: number; dyn: [number, number]; lanes: [number, number][]; people: [number, number] | null; pr: number; world: [number, number] | null; wr: number; over: [number, number]; brk: number }

export class Chart {
  x0 = astro(-2350); ppy = .27; W = 1; H = 1
  mastery: Record<string, number> = {}
  sel: Hit | null = null; showWorld = true; showPeople = true; marks: Mark[] = []; measuring = false
  onHit: (h: Hit | null) => void = () => {}; onMeasure: (a: number, b: number, done: boolean) => void = () => {}; onView: () => void = () => {}; onHover: (h: Hit | null) => void = () => {}
  private g: CanvasRenderingContext2D; private dpr = 1; private raf = 0; private off: (() => void)[] = []; private ro: ResizeObserver
  private L!: Lay; private boxes: { b: [number, number, number, number]; h: Hit }[] = []
  private hover: Hit | null = null; private mx = -1; private alpha = new Map<string, number>(); private widths = new Map<string, number>()
  private anim: { c0: number; c1: number; k0: number; k1: number; t0: number; ms: number } | null = null
  private vel = 0; private last = 0; private pr = new Map<Person, number>(); private wr = new Map<WorldEvent, number>()

  constructor(private cv: HTMLCanvasElement) {
    this.g = cv.getContext('2d', { alpha: false })!
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(cv); this.resize(); this.bind()
    const txt = [...new Set([...graph.nodes.map(n => n.title), ...PEOPLE.map(p => p.name), ...POLITIES.map(p => p.name + (p.short ?? '')), ...WORLD.map(w => w.name), Object.values(graph.threads).join(''), '0123456789前公元年人物世界约万断裂刻度以前压缩了照现在的左边还有屏处'].join(''))].join('')
    void Promise.all([document.fonts.load(`450 13px ${BODY}`, txt), document.fonts.load(`600 13px ${BODY}`, txt), document.fonts.load(`16px ${DISPLAY}`, txt)]).then(() => { this.widths.clear(); this.kick() })
  }
  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.off.forEach(f => f()) }
  kick() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame) } }
  private resize() { const r = this.cv.getBoundingClientRect(); if (r.width < 2) return; const first = this.W === 1; const c = this.center; this.W = r.width; this.H = r.height; this.dpr = Math.min(2, devicePixelRatio || 1); this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr); this.layout(); if (first) this.fit(-2300, THIS_YEAR, 0); else { this.center = c; this.clampView() } this.kick() }
  layout() {
    const s = this.W < 700, gut = s ? 26 : 58, ruler = s ? 30 : 34, strip = this.marks.length ? (this.marks.length > 1 ? 50 : 30) : 0, ov = s ? 32 : 40, dynH = s ? 84 : clamp(this.H * .168, 96, 150)
    let y = ruler + strip; const dyn: [number, number] = [y, y + dynH]; y += dynH + 4
    const prows = s ? 8 : 9, pr = s ? 11.5 : clamp((this.H - 540) / 19, 12, 15), wr = s ? 17 : 19, ph = this.showPeople ? prows * pr + 10 : 0, wh = this.showWorld ? 3 * wr + 8 : 0
    const rowsFor = () => { const v = ph ? [y, y + ph] as [number, number] : null; y += ph; return v }
    // 手机上卡片从底部升起，选中人物时把人物挪到朝代下面，免得被遮住
    const lift = s && this.sel?.kind === 'person', early = lift ? rowsFor() : null, lh = Math.max(s ? 44 : 48, (this.H - y - ov - (lift ? 0 : ph) - wh - 6) / 6), lanes = TH.map((_, i) => [y + lh * i, y + lh * (i + 1)] as [number, number]); y += lh * 6
    const people = lift ? early : rowsFor(), world = wh ? [y, y + wh] as [number, number] : null
    this.L = { gut, ruler, strip, dyn, lanes, people, pr, world, wr, over: [this.H - ov, this.H], brk: s ? 74 : 132 }
    this.pr = pack(PEOPLE_S, p => [p.b, p.d + 6], prows); this.wr = pack([...WORLD].sort((a, b) => a.from - b.from), w => [w.from, w.to + (w.from > 1450 ? 25 : 120)], 3)
  }
  get minPpy() { return (this.W - this.L.gut - this.L.brk - this.tail) / (A1 - A0) }
  private get tail() { return this.W < 700 ? 60 : 110 }
  get center() { return this.x0 + (this.W - (this.L?.gut ?? 0)) / 2 / this.ppy }
  set center(c: number) { this.x0 = c - (this.W - this.L.gut) / 2 / this.ppy }
  private clampView() { const lo = A0 - this.L.brk / this.ppy, hi = A1 + this.tail / this.ppy - (this.W - this.L.gut) / this.ppy; this.x0 = clamp(this.x0, lo, Math.max(lo, hi)) }
  X = (a: number) => this.L.gut + (a - this.x0) * this.ppy
  /** 历史年份 → 像素；一万年以前落进断裂段，用对数刻度 */
  Xh = (y: number) => y >= -10000 ? this.X(astro(y)) : this.X(A0) - this.L.brk * .94 * Math.log(Math.min(OLDEST, -y) / 10000) / Math.log(OLDEST / 10000)
  yearAt(px: number) { return hist(clamp(this.x0 + (px - this.L.gut) / this.ppy, A0, THIS_YEAR)) }
  pan(px: number) { this.anim = null; this.x0 -= px / this.ppy; this.clampView(); this.kick(); this.onView() }
  zoom(px: number, f: number) { this.anim = null; const a = this.x0 + (px - this.L.gut) / this.ppy; this.ppy = clamp(this.ppy * f, this.minPpy, 90); this.x0 = a - (px - this.L.gut) / this.ppy; this.clampView(); this.kick(); this.onView() }
  zoomBy(f: number) { this.goto(this.center, clamp(this.ppy * f, this.minPpy, 90), 260) }
  goto(c: number, ppy: number, ms = 900) { ppy = clamp(ppy, this.minPpy, 90); this.vel = 0; if (!ms || calm()) { this.ppy = ppy; this.center = c; this.clampView(); this.kick(); return } this.anim = { c0: this.center, c1: c, k0: this.ppy, k1: ppy, t0: performance.now(), ms }; this.kick() }
  fit(y0: number, y1: number, ms = 900) { const a = astro(y0), b = astro(y1); const w = this.W - this.L.gut, near = b > astro(1600) ? this.tail : w * .04, far = y0 <= -10000 ? this.L.brk : w * .04, k = (w - far - near) / Math.max(4, b - a); this.goto((a - far / k + b + near / k) / 2, k, ms) }
  reveal(h: Hit) { const [a, b] = h.kind === 'node' ? [h.n.start, h.n.end] : h.kind === 'person' ? [h.p.b, h.p.d] : [h.kind === 'polity' ? h.p.from : h.w.from, h.kind === 'polity' ? h.p.to : h.w.to]; const x = this.Xh(a), x1 = this.Xh(b); if (x < this.L.gut + 20 || x > this.W - (this.W < 700 ? 120 : 400)) this.goto(a < -10000 ? A0 : (astro(a) + Math.min(astro(b), astro(a) + (this.W * .5) / this.ppy)) / 2, this.ppy, 500); void x1 }

  private frame = (now: number) => {
    this.raf = 0; const dt = Math.max(0, Math.min(50, now - this.last)); this.last = now; let again = false
    if (this.anim) {
      const { c0, c1, k0, k1, t0, ms } = this.anim, t = clamp((now - t0) / ms, 0, 1), e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
      this.ppy = k0 * (k1 / k0) ** e; const w = Math.abs(k1 / k0 - 1) < .01 ? e : (1 / this.ppy - 1 / k0) / (1 / k1 - 1 / k0); this.center = c0 + (c1 - c0) * w; this.clampView(); if (t >= 1) this.anim = null; else again = true
    } else if (Math.abs(this.vel) > .02) { this.x0 -= this.vel * dt / this.ppy; this.vel *= Math.exp(-dt / 260); this.clampView(); again = true }
    if (this.draw(dt)) again = true
    if (again) this.kick()
  }
  private tw(s: string, font: string) { const k = font + s; let w = this.widths.get(k); if (w === undefined) { this.g.font = font; w = this.g.measureText(s).width; this.widths.set(k, w) } return w }

  private draw(dt: number): boolean {
    const { g, W, H, L, dpr, ppy } = this, small = W < 700, sk = hitKey(this.sel), hk = hitKey(this.hover); let moving = false; this.boxes = []
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.silkLt; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = g.lineCap = 'round'
    const top = L.ruler + L.strip, bottom = L.over[0], xb = this.X(A0), person = this.sel?.kind === 'person' ? this.sel.p : null
    // 刻度
    const STEP = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000], step = STEP.find(s => s * ppy > (small ? 58 : 74)) ?? 2000, minor = step === 1 ? 1 : step / (String(step)[0] === '2' ? 4 : 5) || 1
    const y0 = this.yearAt(L.gut), y1 = this.yearAt(W), ticks: number[] = []; for (let v = Math.floor(y0 / step) * step; v <= y1; v += step) ticks.push(v || 1)
    g.save(); g.beginPath(); g.rect(L.gut, 0, W - L.gut, H); g.clip()
    g.strokeStyle = C.ink; g.lineWidth = 1; g.globalAlpha = .1; g.beginPath(); for (const v of ticks) { const x = Math.round(this.X(astro(v))) + .5; if (x >= xb) { g.moveTo(x, top); g.lineTo(x, bottom) } } g.stroke(); g.globalAlpha = 1
    // 水道：两岸各画一条缓缓起伏的线
    TH.forEach((t, i) => { const [a, b] = L.lanes[i]; g.fillStyle = THREAD_COLOR[t]; g.globalAlpha = .055; if (i % 2 === 0) g.fillRect(0, a, W, b - a); g.globalAlpha = 1; g.strokeStyle = THREAD_COLOR[t]; for (const [o, al] of [[2, .5], [5, .22]] as const) { g.globalAlpha = al; g.lineWidth = 1; g.beginPath(); for (let x = L.gut - 6; x <= W + 6; x += 6) { const u = x + this.x0 * ppy, v = a + o + Math.sin(u / 34 + i) * 1.3 + Math.sin(u / 87 + i * 2) * 1.2; if (x < L.gut) g.moveTo(x, v); else g.lineTo(x, v) } g.stroke() } g.globalAlpha = 1 })
    // 断裂段
    if (xb > L.gut - 10) { const x = xb - L.brk; g.fillStyle = C.silk; g.fillRect(x - 400, top, L.brk + 400, bottom - top); g.strokeStyle = C.ink3; g.lineWidth = 1.2; for (const o of [0, 4]) { g.beginPath(); for (let y = top, k = 0; y <= bottom; y += 9, k++) { const v = xb + o + (k % 2 ? 4 : -4); if (k) g.lineTo(v, y); else g.moveTo(v, y) } g.stroke() } }
    // 选中人物的一生
    if (person) { const a = this.Xh(person.b), b = this.Xh(person.d); g.fillStyle = C.goldLt; g.globalAlpha = .3; g.fillRect(a, top, b - a, bottom - top); g.globalAlpha = 1; g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(a, top); g.lineTo(a, bottom); g.moveTo(b, top); g.lineTo(b, bottom); g.stroke() }

    // 朝代
    const [d0, d1] = L.dyn, dh = d1 - d0
    for (const p of POLITIES) {
      const a = this.X(astro(p.from)), b = this.X(astro(p.to)); if (b < L.gut || a > W) continue; const y = d0 + p.y0 * dh, h = (p.y1 - p.y0) * dh, key = GID.get(p)!, on = key === sk || key === hk
      g.fillStyle = C.silkLt; g.fillRect(a, y, Math.max(1, b - a), h); g.fillStyle = on ? C.ink : C.ink2; g.globalAlpha = on ? .88 : [.13, .22, .31, .42][p.tone]; g.fillRect(a, y, Math.max(1, b - a - .6), h - .8); g.globalAlpha = 1
      if (p.approx) { g.strokeStyle = C.ink2; g.setLineDash([3, 3]); g.lineWidth = 1; g.strokeRect(a + .5, y + .5, Math.max(1, b - a - 1), h - 1.5); g.setLineDash([]) }
      const vis0 = Math.max(a, L.gut), vis1 = Math.min(b, W), size = h < 26 ? Math.min(13, h * .92) : Math.min(small ? 18 : 24, h * .5); if (h >= 9 && (LEAD.has(p) || b - a > 240)) for (const nm of p.short ? [p.name, p.short] : [p.name]) { const f = `${size}px ${DISPLAY}`, w = this.tw(nm, f); if (w + 6 < vis1 - vis0) { g.font = f; g.fillStyle = on ? C.silkLt : C.ink; g.fillText(nm, clamp((a + b) / 2 - w / 2, vis0 + 3, vis1 - w - 3), y + h / 2 + .5); break } }
      this.boxes.push({ b: [Math.max(a, L.gut), y, b, y + h], h: { kind: 'polity', p } })
    }
    // 知识点：先按重要度决定谁露标题，再画形。没露标题的缩成小点，免得挤成一团
    const rh = (L.lanes[0][1] - L.lanes[0][0] - 7) / ROWS, fs = small ? 12 : 13.5, dimmed = (n: GNode) => person && (n.end < person.b || n.start > person.d) ? .3 : 1
    type S = { n: GNode; a: number; b: number; y: number; dot: boolean; row: number; x: number; w: number; f: string; al: number; ok: boolean }
    const lab: { a: number; b: number }[][] = Array.from({ length: 6 * ROWS }, () => []), seen: S[] = [], gate = (w: number) => w === 3 || (w === 2 ? ppy > .22 : ppy > .55), isOn = (n: GNode) => n.id === sk || n.id === hk
    for (const n of sk || hk ? [...PRI.filter(isOn), ...PRI.filter(n => !isOn(n))] : PRI) {
      const a = this.Xh(n.start), b = this.Xh(n.end); if (b < L.gut - 260 || a > W + 20) continue
      const li = TH.indexOf(n.thread), ri = rowOf.get(n.id)!, row = li * ROWS + ri, on = isOn(n), f = `${n.weight === 3 || on ? 600 : 450} ${fs}px ${BODY}`, w = this.tw(n.title, f), dot = b - a < 13, x = dot ? (a + n.weight + 7 + w > W && a - w - 9 > L.gut ? a - w - n.weight - 7 : a + n.weight + 7) : Math.max(a, Math.min(L.gut + 5, b - w)), bx = { a: dot ? Math.min(x, a - 7) : x - 1, b: Math.max(x + w, a) + 7 }
      const ok = on || (x < W && x + w > L.gut && gate(n.weight) && ![row, ...(rh < 15.5 ? [ri ? row - 1 : -1, ri < 2 ? row + 1 : -1] : [])].some(k => k >= 0 && lab[k].some(o => o.a < bx.b && o.b > bx.a))); if (ok) lab[row].push(bx)
      let al = this.alpha.get(n.id) ?? 0; const to = ok ? 1 : 0; if (al !== to) { al += (to - al) * Math.max(0, Math.min(1, dt / 90)); if (Math.abs(al - to) < .03) al = to; else moving = true; this.alpha.set(n.id, al) }
      seen.push({ n, a, b, y: L.lanes[li][0] + 7 + rh * ri, dot, row, x, w, f, al, ok })
    }
    for (const s of seen) {
      const { n, a, b, y, dot, al } = s, m = this.mastery[n.id] ?? 0, on = isOn(n), col = THREAD_COLOR[n.thread], cy = y + rh * .45, by = y + rh - 3.4, r = 1.8 + (n.weight + .8) * al
      g.globalAlpha = dimmed(n)
      if (dot) { if (on) { g.fillStyle = C.goldLt; g.beginPath(); g.arc(a, cy, r + 4, 0, 7); g.fill() } g.beginPath(); g.arc(a, cy, r, 0, 7); g.fillStyle = al < .5 && !m ? C.ink3 : C.silkLt; g.fill(); if (m > 0) { g.globalAlpha *= .35 + .65 * m; g.fillStyle = col; g.fill(); g.globalAlpha = dimmed(n) } g.lineWidth = 1.3; g.strokeStyle = m >= 1 ? C.gold : m > 0 ? col : al < .5 ? C.ink3 : C.ink; if (al > .3 || m) g.stroke() }
      else {
        // 跨年的一段：没学是一根墨线，学过铺成主题色，学满描金
        const line = (w: number, c2: string) => { g.strokeStyle = c2; g.lineWidth = w; g.beginPath(); g.moveTo(a + 1.5, by); g.lineTo(b - 1.5, by); g.stroke() }
        if (on) line(9, C.goldLt); if (m >= 1) line(6.6, C.gold); if (m > 0) { line(4.4, C.silkLt); g.globalAlpha *= .4 + .6 * m; line(4.4, col); g.globalAlpha = dimmed(n) } else line(on ? 2.4 : .9 + n.weight * .35, al < .5 ? C.ink3 : C.ink)
        if (!m) { g.fillStyle = al < .5 ? C.ink3 : C.ink; g.beginPath(); g.arc(a + 1.5, by, 2.3, 0, 7); g.fill() }
      }
      const pad = small ? 9 : 5; this.boxes.push({ b: dot ? [a - r - pad, y - 2, a + r + pad, y + rh] : [a - 3, by - 5, b + 3, by + 5], h: { kind: 'node', n } })
    }
    for (const { n, y, dot, x, w, f, al, ok } of seen) {
      if (al <= 0) continue; const ty = dot ? y + rh * .45 : y + Math.min(rh * .42, rh - 13), on = isOn(n)
      g.globalAlpha = al * dimmed(n); g.font = f; g.strokeStyle = C.silkLt; g.lineWidth = 3; g.strokeText(n.title, x, ty); g.fillStyle = on ? C.cinnabar : C.ink; g.fillText(n.title, x, ty); g.globalAlpha = 1
      if (ok) this.boxes.push({ b: [x, y - 1, x + w, y + rh], h: { kind: 'node', n } })
    }
    g.globalAlpha = 1
    // 人物
    if (L.people) {
      const [p0] = L.people; g.strokeStyle = C.ink3; g.globalAlpha = .5; g.lineWidth = 1; g.beginPath(); g.moveTo(L.gut, p0 + 1.5); g.lineTo(W, p0 + 1.5); g.stroke(); g.globalAlpha = 1
      for (const p of PEOPLE_S) {
        const a = this.Xh(p.b), b = this.Xh(p.d); if (b < L.gut || a > W) continue; const y = p0 + 6 + this.pr.get(p)! * L.pr, h = L.pr - 1.6, key = 'p' + p.name, on = key === sk || key === hk, mate = person && person !== p && p.b <= person.d && p.d >= person.b
        g.globalAlpha = on ? 1 : person ? mate ? .95 : .12 : .2; g.fillStyle = on ? C.cinnabar : mate ? C.gold : C.ink2; g.fillRect(a, y, b - a, h); g.globalAlpha = person && !mate && !on ? .35 : 1
        g.strokeStyle = g.fillStyle; g.lineWidth = 1; for (const [f, x] of [[p.ab, a], [p.ad, b]] as [boolean | undefined, number][]) if (f) { g.fillStyle = C.silkLt; for (let q = y; q < y + h; q += 4) g.fillRect(x - 1, q, 2.5, 2) }
        const fs = Math.min(13, h - .4), f = `${on ? 600 : 450} ${fs}px ${BODY}`, w = this.tw(p.name, f), vx = Math.max(a, L.gut); if (on || w + 5 < Math.min(b, W) - vx) { const x = on && w + 5 >= b - vx ? b + 4 : vx + 3; g.font = f; g.fillStyle = on && x < b ? C.silkLt : C.ink; g.fillText(p.name, x, y + h / 2 + .8) }
        g.globalAlpha = 1; this.boxes.push({ b: [a - 2, y - .8, b + 2, y + h + .8], h: { kind: 'person', p } })
      }
    }
    // 世界
    if (L.world) {
      const [w0, w1] = L.world; g.fillStyle = C.silk; g.globalAlpha = .75; g.fillRect(L.gut, w0, W, w1 - w0); g.globalAlpha = 1
      const wl: [number, number][][] = [[], [], []], done = new Set<WorldEvent>()
      for (const pass of [0, 1]) for (const e of WPRI) {
        const a = this.Xh(e.from), b = this.Xh(e.to); if (b < L.gut - 200 || a > W) continue; const row = this.wr.get(e)!, y = w0 + 5 + row * L.wr + L.wr / 2, key = 'w' + e.name, on = key === sk || key === hk
        if (!pass) { g.fillStyle = on ? C.cinnabar : C.ink3; if (b - a > 9) g.fillRect(a, y - 2, b - a, 4); else { g.beginPath(); g.moveTo(a, y - 4.5); g.lineTo(a + 4.5, y); g.lineTo(a, y + 4.5); g.lineTo(a - 4.5, y); g.fill() } this.boxes.push({ b: [a - 7, y - 9, Math.max(b, a) + 7, y + 9], h: { kind: 'world', w: e } }); continue }
        if (done.has(e)) continue; done.add(e); const f = `${on ? 600 : 450} ${small ? 11.5 : 12.5}px ${BODY}`, w = this.tw(e.name, f), x = (b - a > 9 ? b : a) + 8, box: [number, number] = [a - 7, x + w + 6]
        if (!on && ((e.w === 1 && ppy < .5) || (e.w === 2 && ppy < .2) || wl[row].some(o => o[0] < box[1] && o[1] > box[0]))) continue; wl[row].push(box); g.font = f; g.lineWidth = 3; g.strokeStyle = C.silk; g.strokeText(e.name, x, y + .5); g.fillStyle = on ? C.cinnabar : C.ink2; g.fillText(e.name, x, y + .5); this.boxes.push({ b: [x, y - 9, x + w, y + 9], h: { kind: 'world', w: e } })
      }
    }
    // 断裂段文字
    if (xb > L.gut + L.brk * .9) { const x = Math.max(L.gut + 8, xb - L.brk + 8), screens = (OLDEST - 10000) * ppy / (W - L.gut), t = ['断裂刻度', '前10000年', '以前压缩了'], u = [`照现在的比例`, `元谋人还在`, `左边${screens >= 10 ? Math.round(screens) : screens.toFixed(1)}屏外`]; g.font = `${small ? 11 : 13}px ${DISPLAY}`; g.fillStyle = C.ink3; t.forEach((s, i) => g.fillText(s, x, d0 + 13 + i * (small ? 13 : 16))); if (!small) u.forEach((s, i) => g.fillText(s, x, d0 + 64 + i * 15)); else g.fillText(u[2], x, d0 + 56) }
    // 标尺
    g.fillStyle = C.silk; g.fillRect(L.gut, 0, W, L.ruler); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.beginPath(); g.moveTo(L.gut, L.ruler - .6); g.lineTo(W, L.ruler - .6)
    for (let v = Math.floor(y0 / minor) * minor; v <= y1 + minor; v += minor) { const x = Math.round(this.X(astro(v || 1))) + .5; if (x < xb - 1 || v > THIS_YEAR) continue; g.moveTo(x, L.ruler); g.lineTo(x, L.ruler - (v % step ? 5 : 11)) } g.stroke()
    g.font = `${small ? 13 : 15}px ${DISPLAY}`; g.fillStyle = C.ink; let lx = -99; for (const v of ticks) { const s = v === 1 ? '公元元年' : fmtY(v), w = this.tw(s, g.font), x = clamp(this.X(astro(v)) - w / 2, L.gut + 3, W - w - 3); if (this.X(astro(v)) < xb - 1 || this.X(astro(v)) < L.gut - 1 || x < lx) continue; g.fillText(s, x, L.ruler - 20); lx = x + w + 8 }
    if (xb > L.gut + 30) for (const v of [-1700000]) { const x = this.Xh(v), s = fmtY(v); g.font = `12px ${DISPLAY}`; g.fillStyle = C.ink3; if (x > L.gut) g.fillText(s, Math.max(L.gut + 2, x - 4), L.ruler - 9) }
    // 量尺
    if (L.strip) { g.fillStyle = C.silkLt; g.fillRect(L.gut, L.ruler, W, L.strip); this.marks.forEach((m, i) => { const a = this.Xh(m.from), b = this.Xh(m.to), y = L.ruler + 15 + i * 21; if (b < L.gut || a > W) return; const col = m.main ? C.cinnabar : C.ink; g.strokeStyle = g.fillStyle = col; g.lineWidth = 1; g.globalAlpha = .55; g.setLineDash([4, 4]); g.beginPath(); for (const x of [a, b]) { g.moveTo(x, y); g.lineTo(x, L.dyn[1]) } g.stroke(); g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = 2; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.moveTo(a, y - 7); g.lineTo(a, y + 7); g.moveTo(b, y - 7); g.lineTo(b, y + 7); g.stroke(); const f = `16px ${DISPLAY}`, w = this.tw(m.text, f); g.font = f; let x = clamp((Math.max(a, L.gut) + Math.min(b, W)) / 2 - w / 2, L.gut + 4, W - w - 6); if (w + 16 > b - a) x = b + 8 + w > W ? a - 8 - w : b + 8; g.fillStyle = C.silkLt; g.fillRect(x - 5, y - 9, w + 10, 18); g.fillStyle = col; g.fillText(m.text, x, y + .5) }) }
    // 光标所在年份
    if (this.mx > L.gut && this.mx < W && !this.anim) { const v = this.yearAt(this.mx), s = `${fmtY(v)}`, f = `15px ${DISPLAY}`, w = this.tw(s, f), x = clamp(this.mx - w / 2, L.gut + 2, W - w - 8); g.strokeStyle = C.cinnabar; g.globalAlpha = .6; g.lineWidth = 1; g.beginPath(); g.moveTo(this.mx + .5, L.ruler); g.lineTo(this.mx + .5, bottom); g.stroke(); g.globalAlpha = 1; if (this.mx >= xb) { g.fillStyle = C.cinnabar; g.fillRect(x - 5, 2, w + 10, 21); g.font = f; g.fillStyle = C.silkLt; g.fillText(s, x, 13) } }
    g.restore()
    // 左侧名签
    g.fillStyle = C.silk; g.fillRect(0, 0, L.gut, bottom); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.beginPath(); g.moveTo(L.gut + .5, 0); g.lineTo(L.gut + .5, bottom); g.stroke(); g.textAlign = 'center'
    const tag = (s: string, y: number, col: string) => { const z = small ? 14 : 18; g.font = `${z}px ${DISPLAY}`; g.fillStyle = col;[...s].forEach((c, i) => g.fillText(c, L.gut / 2, y + (i - (s.length - 1) / 2) * z * 1.12)) }
    tag('朝代', (d0 + d1) / 2, C.ink); TH.forEach((t, i) => tag(graph.threads[t], (L.lanes[i][0] + L.lanes[i][1]) / 2 + 2, THREAD_COLOR[t])); if (L.people) tag('人物', (L.people[0] + L.people[1]) / 2, C.ink2); if (L.world) tag('世界', (L.world[0] + L.world[1]) / 2, C.ink2)
    this.drawOver(); g.textAlign = 'left'
    return moving
  }
  private ox = (a: number) => 8 + (a - A0) / (A1 - A0) * (this.W - 16)
  /** 底部总览：一万两千年全貌，方框是眼前这一段 */
  private drawOver() {
    const { g, W, L } = this, [y0, y1] = L.over; g.fillStyle = C.silk; g.fillRect(0, y0, W, y1 - y0); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, y0 + .5); g.lineTo(W, y0 + .5); g.stroke()
    for (const p of POLITIES) if (p.y1 - p.y0 > .3) { g.fillStyle = C.ink2; g.globalAlpha = [.18, .28, .38, .5][p.tone]; const a = this.ox(astro(p.from)); g.fillRect(a, y0 + 8 + p.y0 * (y1 - y0 - 16), Math.max(.7, this.ox(astro(p.to)) - a - .4), (p.y1 - p.y0) * (y1 - y0 - 16)) } g.globalAlpha = 1
    g.fillStyle = C.ink2; for (const n of graph.nodes) if (n.start >= -10000) g.fillRect(this.ox(astro(n.start)), y1 - 7 - n.weight, 1, n.weight + 2)
    const a = this.ox(this.x0), b = this.ox(this.x0 + (W - L.gut) / this.ppy), x = clamp(a, 1, W - 6), w = Math.max(5, Math.min(W - 1, b) - x); g.fillStyle = C.goldLt; g.globalAlpha = .3; g.fillRect(x, y0 + 4, w, y1 - y0 - 8); g.globalAlpha = 1; g.strokeStyle = C.cinnabar; g.lineWidth = 2; g.strokeRect(x, y0 + 4, w, y1 - y0 - 8)
  }

  hitAt(x: number, y: number): Hit | null { let best: Hit | null = null, ba = Infinity; for (let i = this.boxes.length - 1; i >= 0; i--) { const { b, h } = this.boxes[i]; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) { const a = (b[2] - b[0]) * (b[3] - b[1]); if (a < ba) { ba = a; best = h } } } return best }
  /** 吸附到附近的朝代起止、事件、生卒 */
  private snap(px: number) { let y = this.yearAt(px), d = 7; const t = (v: number) => { const e = Math.abs(this.Xh(v) - px); if (e < d) { d = e; y = v } }; POLITIES.forEach(p => { t(p.from); if (p.to <= THIS_YEAR) t(p.to) }); graph.nodes.forEach(n => n.start >= -10000 && t(n.start)); return y }
  private bind() {
    const c = this.cv, on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { c.addEventListener(t, f, o); this.off.push(() => c.removeEventListener(t, f, o)) }
    const pts = new Map<number, number>(); let mode: 'pan' | 'over' | 'measure' | null = null, moved = 0, lt = 0, m0 = 0
    const at = (e: MouseEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    const over = (x: number) => { this.anim = null; this.center = A0 + (x - 8) / (this.W - 16) * (A1 - A0); this.clampView(); this.kick(); this.onView() }
    on('pointerdown', e => { if (e.button) return; const [x, y] = at(e); c.setPointerCapture(e.pointerId); pts.set(e.pointerId, x); moved = 0; this.vel = 0; this.anim = null; lt = e.timeStamp; if (pts.size > 1) { mode = 'pan'; return } mode = y > this.L.over[0] ? 'over' : this.measuring || y < this.L.ruler ? 'measure' : 'pan'; if (mode === 'over') over(x); if (mode === 'measure') m0 = this.snap(x) })
    on('pointermove', e => {
      const [x, y] = at(e), p = pts.get(e.pointerId); if (e.pointerType === 'mouse') { this.mx = y < this.L.over[0] ? x : -1; this.kick() }
      if (p === undefined) { if (e.pointerType !== 'mouse') return; const h = y > this.L.over[0] ? null : this.hitAt(x, y); if (hitKey(h) !== hitKey(this.hover)) { this.hover = h; this.onHover(h) } c.style.cursor = y > this.L.over[0] ? 'ew-resize' : this.measuring || y < this.L.ruler ? 'crosshair' : h ? 'pointer' : 'grab'; return }
      const dx = x - p; moved += Math.abs(dx)
      if (mode === 'over') over(x); else if (mode === 'measure') { if (moved > 4) this.onMeasure(m0, this.snap(x), false) }
      else if (pts.size === 1) { if (moved > 4) { const dt = Math.max(1, e.timeStamp - lt); this.vel = this.vel * .6 + dx / dt * .4; this.pan(dx) } lt = e.timeStamp }
      else { const o = [...pts].find(([id]) => id !== e.pointerId)![1], d0 = Math.abs(p - o), d1 = Math.abs(x - o); moved += 9; this.pan(dx / 2); if (d0 > 12 && d1 > 12) this.zoom((x + o) / 2, clamp(d1 / d0, .8, 1.25)) }
      pts.set(e.pointerId, x)
    })
    const up = (e: PointerEvent) => { if (!pts.delete(e.pointerId)) return; const [x, y] = at(e); if (mode === 'measure' && moved > 4) this.onMeasure(m0, this.snap(x), true); else if (mode === 'pan' && moved <= 4 && e.type === 'pointerup') { this.vel = 0; this.onHit(this.hitAt(x, y)) } if (mode !== 'pan' || pts.size || e.timeStamp - lt > 60 || calm()) this.vel = 0; if (!pts.size) mode = null; this.kick() }
    on('pointerup', up); on('pointercancel', up); on('pointerleave', () => { this.mx = -1; if (this.hover) { this.hover = null; this.onHover(null) } this.kick() })
    on('wheel', e => { e.preventDefault(); this.vel = 0; const [x] = at(e), u = e.deltaMode ? 16 : 1; if (!e.ctrlKey && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) this.pan(-(e.deltaX || e.deltaY) * u); else this.zoom(x, Math.exp(-e.deltaY * u * (e.ctrlKey ? .012 : .0026))) }, { passive: false })
    on('dblclick', e => { const [x, y] = at(e); if (y > this.L.ruler && y < this.L.over[0] && !this.hitAt(x, y)) this.zoom(x, 2) })
  }
}
export const overlap = (a: Person, b: Person) => Math.max(0, span(Math.max(a.b, b.b), Math.min(a.d, b.d)))

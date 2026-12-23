import { HUANG, ISLETS, LABELS, LAKES, LAND, MTS, PROJ, RIVERS, WORKS, makeProj, smooth, type P2, type Proj } from './geo'
import type { RouteDef } from './data/routes'

export const C = { silk: '#d8c49a', silkLt: '#eadfc3', silkDk: '#b89f6c', ink: '#211d17', ink2: '#4f4636', ink3: '#75684f', azurite: '#1e4e8c', malachite: '#2f7f66', ochre: '#9a5426', cinnabar: '#b5352a', gold: '#c0922f', goldLt: '#e8c874' }
const DISPLAY = "'KingHwa_OldSong','Source Han Serif CN VF','Songti SC',serif", BODY = "'Source Han Serif CN VF','Songti SC',serif"
export interface View extends Proj { lon: number; lat: number; k: number }
export interface Pad { l: number; t: number; r: number; b: number }
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

/** 路线拆成可以按里程推进的折线 */
export interface Track { segs: { leg: number; geo: P2[] }[]; stops: { stop: number; seg: number; i: number }[]; km: number }
const R = 6371, rad = Math.PI / 180
export const kmBetween = (a: P2, b: P2) => { const s = Math.sin((b[1] - a[1]) * rad / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((b[0] - a[0]) * rad / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)) }
export function buildTrack(r: RouteDef): Track {
  const segs: Track['segs'] = [], stops: Track['stops'] = []; let km = 0
  r.legs.forEach((leg, li) => {
    const { line, at } = smooth(leg.pts.map(p => typeof p === 'number' ? [r.stops[p].lon, r.stops[p].lat] as P2 : p))
    leg.pts.forEach((p, i) => { if (typeof p === 'number' && !stops.some(s => s.stop === p)) stops.push({ stop: p, seg: li, i: at[i] }) })
    for (let i = 1; i < line.length; i++) km += kmBetween(line[i - 1], line[i])
    segs.push({ leg: li, geo: line })
  })
  return { segs, stops, km }
}

/** 一座小山：石青石绿罩顶，赭石染脚，墨线勾边加几笔皴。预先画成几张小图反复盖印。 */
function mountainSprites(dpr: number) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: 14 }, (_, v) => {
    const W = 76, H = 56, c = document.createElement('canvas'); c.width = W * dpr * 1.4; c.height = H * dpr * 1.4; const g = c.getContext('2d')!; g.scale(dpr * 1.4, dpr * 1.4)
    const px = 28 + rnd() * 18, py = 6 + rnd() * 7, base = H - 5, L = 3 + rnd() * 5, Rr = W - 3 - rnd() * 5
    const side = (x0: number, y0: number, x1: number, y1: number) => { const o: P2[] = []; for (let i = 1; i <= 5; i++) { const t = i / 5, bump = Math.sin(t * 9 + v) * 1.6 + (rnd() - .5) * 2.4; o.push([x0 + (x1 - x0) * t ** .92 + bump, y0 + (y1 - y0) * t ** 1.18]) } return o }
    const l = side(px, py, L, base).reverse(), r = side(px, py, Rr, base), outline: P2[] = [...l, [px, py], ...r]
    const path = () => { g.beginPath(); g.moveTo(...outline[0]); for (let i = 1; i < outline.length - 1; i++) { const [a, b] = outline[i], [d, e] = outline[i + 1]; g.quadraticCurveTo(a, b, (a + d) / 2, (b + e) / 2) } g.lineTo(...outline[outline.length - 1]) }
    path(); g.closePath()
    const top = v % 5 < 2 ? C.azurite : C.malachite, gr = g.createLinearGradient(0, py, 0, base); gr.addColorStop(0, top + 'd9'); gr.addColorStop(.42, top + '80'); gr.addColorStop(.62, C.ochre + '78'); gr.addColorStop(1, C.ochre + '00')
    g.globalCompositeOperation = 'source-over'; g.fillStyle = C.silkLt; const under = g.createLinearGradient(0, py, 0, base); under.addColorStop(0, C.silkLt); under.addColorStop(.7, C.silkLt); under.addColorStop(1, C.silkLt + '00'); g.fillStyle = under; g.fill(); g.fillStyle = gr; g.fill()
    g.save(); g.clip(); g.strokeStyle = C.ink + '66'; g.lineWidth = .8; for (let i = 0; i < 6; i++) { const t = (i + .6) / 6.4, x = px + (t - .5) * 34, y = py + 9 + Math.abs(t - .5) * 34; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (t - .5) * 5, y + 7, x + (t - .5) * 16, y + 12 + rnd() * 9); g.stroke() }
    g.fillStyle = C.ink + '1f'; g.beginPath(); g.moveTo(px, py); r.forEach(p => g.lineTo(...p)); g.lineTo(px + 7, base); g.lineTo(px - 2, py + 24); g.fill(); g.restore()
    path(); const lg = g.createLinearGradient(0, py, 0, base); lg.addColorStop(0, C.ink); lg.addColorStop(.7, C.ink + 'aa'); lg.addColorStop(1, C.ink + '10'); g.strokeStyle = lg; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke()
    return c
  })
}
function tile(w: number, h: number, dpr: number, draw: (g: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w * dpr; c.height = h * dpr; const g = c.getContext('2d')!; g.scale(dpr, dpr); draw(g); return c }

export class MapView {
  view: View = { ...PROJ.china, lon: 104, lat: 34.5, k: .16 }
  pad: Pad = { l: 0, t: 0, r: 0, b: 0 }
  W = 1; H = 1
  private proj = makeProj(PROJ.china); private projKey = ''
  private c: [number, number] = [0, 0]
  private g: CanvasRenderingContext2D; private fx: CanvasRenderingContext2D
  private dpr = Math.min(2, devicePixelRatio || 1)
  private paths!: { land: Path2D; rivers: { name: string; tiers: Path2D[] }[]; lakes: { l: typeof LAKES[number]; p: Path2D }[]; huang: Path2D[]; works: [Float32Array[], Path2D][]; mts: Float32Array; labels: Float32Array; isl: Float32Array }
  private sprites: HTMLCanvasElement[]; private waves: CanvasPattern; private weave: CanvasPattern
  private raf = 0; private dirty = true; private fxDirty = true
  private anim: { from: View; to: View; t0: number; ms: number; arc: number } | null = null
  private vel = { x: 0, y: 0, on: false }
  private ro: ResizeObserver; private off: (() => void)[] = []
  year = -138
  track: Track | null = null; route: RouteDef | null = null
  /** 路线进度：已走到第几段、第几点（可为小数） */
  head = { seg: 0, i: 0 }
  onFrame: () => void = () => {}
  onUser: () => void = () => {}
  onTick: ((dt: number) => boolean) | null = null
  private last = 0
  gridLi = 1000; onGrid: (li: number) => void = () => {}

  constructor(private host: HTMLElement, private base: HTMLCanvasElement, private over: HTMLCanvasElement) {
    this.g = base.getContext('2d', { alpha: false })!; this.fx = over.getContext('2d')!
    this.sprites = mountainSprites(this.dpr)
    this.waves = this.g.createPattern(tile(44, 22, this.dpr, g => { g.strokeStyle = C.silkLt + '30'; g.lineWidth = 1; for (const [x, y] of [[0, 22], [44, 22], [22, 11], [22, 33], [0, 0], [44, 0]]) for (const r of [20, 14, 8]) { g.beginPath(); g.arc(x, y, r, Math.PI * 1.17, Math.PI * 1.83); g.stroke() } }), 'repeat')!
    this.weave = this.g.createPattern(tile(6, 6, this.dpr, g => { g.fillStyle = C.ink + '07'; g.fillRect(0, 0, 6, 1); g.fillRect(0, 3, 6, 1); g.fillStyle = C.silkDk + '14'; g.fillRect(1, 0, 1, 6); g.fillRect(4, 0, 1, 6) }), 'repeat')!
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize(); this.bind()
    void Promise.all([document.fonts.load(`16px ${DISPLAY}`, LABELS.map(l => l[0]).join('') + '秦汉长城明塞隋唐大运河京杭'), document.fonts.load(`450 13px ${BODY}`, LABELS.map(l => l[0]).join('') + '（以前故道王景治后北宋流夺淮入海年来1855）')]).then(() => this.touch())
  }
  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.off.forEach(f => f()) }
  touch() { this.dirty = this.fxDirty = true; this.kick() }
  touchFx() { this.fxDirty = true; this.kick() }
  kick() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame) } }
  setYear(y: number) { const sig = (v: number) => HUANG.findIndex(h => v >= h.from && v < h.to) + ',' + WORKS.map(w => +(v >= w.from && v <= w.to)) + ',' + LAKES.map(l => +(!l.from || v >= l.from)); const a = sig(this.year), b = sig(y); this.year = y; if (a !== b) this.touch() }
  private resize() {
    const r = this.host.getBoundingClientRect(); if (r.width < 2) return
    this.W = r.width; this.H = r.height; this.dpr = Math.min(2, devicePixelRatio || 1)
    for (const c of [this.base, this.over]) { c.width = Math.round(this.W * this.dpr); c.height = Math.round(this.H * this.dpr) }
    this.touch()
  }

  private rebuild() {
    const v = this.view, key = [v.lon0, v.p1, v.p2].join(); if (key === this.projKey) return
    this.projKey = key; this.proj = makeProj(v); const f = this.proj.fwd
    const add = (p: Path2D, a: Float32Array, close: boolean) => { for (let i = 0; i < a.length; i += 2) { const [x, y] = f(a[i], a[i + 1]); if (i) p.lineTo(x, y); else p.moveTo(x, y) } if (close) p.closePath() }
    const land = new Path2D(); for (const r of LAND) add(land, r, true)
    const flat = (l: P2[]) => Float32Array.from(l.flatMap(p => f(...p)))
    this.paths = {
      land, rivers: RIVERS.map(r => ({ name: r.name, tiers: r.tiers.map(t => { const p = new Path2D(); t.forEach(a => add(p, a, false)); return p }) })),
      lakes: LAKES.map(l => { const p = new Path2D(); add(p, l.p, true); return { l, p } }),
      huang: HUANG.map(h => { const p = new Path2D(); if (h.pts) smooth(h.pts, 8).line.forEach(([a, b], i) => { const [x, y] = f(a, b); if (i) p.lineTo(x, y); else p.moveTo(x, y) }); return p }),
      works: WORKS.map(w => { const p = new Path2D(), ls = w.lines.map(l => flat(smooth(l, 8).line)); for (const l of ls) for (let i = 0; i < l.length; i += 2) if (i) p.lineTo(l[i], l[i + 1]); else p.moveTo(l[i], l[i + 1]); return [ls, p] }),
      mts: (() => { const o = new Float32Array(MTS.length); for (let i = 0; i < MTS.length; i += 3) { const [x, y] = f(MTS[i], MTS[i + 1]); o[i] = x; o[i + 1] = y; o[i + 2] = MTS[i + 2] } return o })(),
      labels: Float32Array.from(LABELS.flatMap(l => f(l[1], l[2]))), isl: flat(ISLETS),
    }
  }
  /** 经纬度 → 屏幕像素 */
  px = (lon: number, lat: number): [number, number] => { const [x, y] = this.proj.fwd(lon, lat); return [this.W / 2 + (x - this.c[0]) * this.view.k, this.H / 2 + (y - this.c[1]) * this.view.k] }
  private geoAt(sx: number, sy: number) { return this.proj.inv(this.c[0] + (sx - this.W / 2) / this.view.k, this.c[1] + (sy - this.H / 2) / this.view.k) }
  private sync() { this.rebuild(); this.c = this.proj.fwd(this.view.lon, this.view.lat) }
  get minK() { return Math.min(.15, Math.max(this.W / 15500, this.H / 14500)) }

  panBy(dx: number, dy: number) { const [lon, lat] = this.geoAt(this.W / 2 - dx, this.H / 2 - dy); this.view = { ...this.view, lon: clamp(lon, 5, 160), lat: clamp(lat, -25, 66) }; this.sync(); this.touch() }
  zoomAt(sx: number, sy: number, f: number) {
    const k = clamp(this.view.k * f, this.minK, 3), a = this.geoAt(sx, sy); this.view = { ...this.view, k }; const [x, y] = this.px(...a); this.panBy(sx - x, sy - y)
  }
  zoomBy(f: number) { this.fly({ ...this.view, k: clamp(this.view.k * f, this.minK, 3) }, 280) }
  fly(to: View, ms = 1100) {
    this.vel.on = false; if (calm()) ms = 0
    if (!ms) { this.view = to; this.sync(); this.touch(); return }
    const from = this.view, d = kmBetween([from.lon, from.lat], [to.lon, to.lat]) * Math.min(from.k, to.k)
    this.anim = { from, to, t0: performance.now(), ms, arc: clamp((d - 500) / 1600, 0, .7) }; this.kick()
  }
  /** 让这些点落在留白以内 */
  viewFor(pts: P2[], proj: Proj = PROJ.china, maxK = .62): View {
    const pr = makeProj(proj), q = pts.map(p => pr.fwd(...p)), xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), { l, t, r, b } = this.pad
    const w = Math.max(80, this.W - l - r), h = Math.max(80, this.H - t - b), k = clamp(Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0)) * .9, this.minK, maxK)
    const [lon, lat] = pr.inv((x0 + x1) / 2 + (r - l) / 2 / k, (y0 + y1) / 2 + (b - t) / 2 / k); return { ...proj, lon, lat, k }
  }
  home(): View { return this.viewFor(this.W < 700 ? [[97, 40], [123, 44], [109, 19.5], [122, 30]] : [[79, 40], [131, 47.5], [109, 19.5], [122, 30], [88, 28.5], [122, 52.5]], PROJ.china, .5) }

  private frame = (now: number) => {
    this.raf = 0; const dt = Math.max(0, Math.min(64, now - this.last)); this.last = now; let again = false
    if (this.anim) {
      const { from, to, t0, ms, arc } = this.anim, t = clamp((now - t0) / ms, 0, 1), e = ease(t), m = (a: number, b: number) => a + (b - a) * e
      this.view = { lon0: m(from.lon0, to.lon0), p1: m(from.p1, to.p1), p2: m(from.p2, to.p2), lon: m(from.lon, to.lon), lat: m(from.lat, to.lat), k: from.k * (to.k / from.k) ** e * (1 - arc * Math.sin(Math.PI * e)) }
      if (t >= 1) { this.view = to; this.anim = null } else again = true
      this.dirty = true
    } else if (this.vel.on) { const f = Math.exp(-dt / 260); this.panBy(this.vel.x * dt, this.vel.y * dt); this.vel.x *= f; this.vel.y *= f; if (Math.hypot(this.vel.x, this.vel.y) < .02) this.vel.on = false; else again = true }
    if (this.onTick?.(dt)) again = true
    this.sync()
    if (this.dirty) { this.drawBase(); this.fxDirty = true }
    if (this.fxDirty) { this.drawFx(); }
    if (this.dirty) this.onFrame()
    this.dirty = this.fxDirty = false
    if (again) this.kick()
  }

  private drawBase() {
    const { g, dpr, W, H, view: { k }, paths: P, c } = this, X = (x: number) => W / 2 + (x - c[0]) * k, Y = (y: number) => H / 2 + (y - c[1]) * k, y = this.year
    const world = () => g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - c[0] * k), dpr * (H / 2 - c[1] * k)), flat = () => g.setTransform(dpr, 0, 0, dpr, 0, 0)
    flat(); g.fillStyle = C.silk; g.fillRect(0, 0, W, H); g.fillStyle = C.azurite; g.globalAlpha = .8; g.fillRect(0, 0, W, H); g.globalAlpha = 1
    this.waves.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, (-c[0] * k) % 44, (-c[1] * k) % 22])); g.fillStyle = this.waves; g.fillRect(0, 0, W, H)
    world(); g.lineJoin = 'round'; g.strokeStyle = C.silkLt
    for (const [w, a] of [[17, .1], [10, .14], [4.5, .3]] as const) { g.globalAlpha = a; g.lineWidth = w / k; g.stroke(P.land) }
    g.globalAlpha = 1; g.fillStyle = C.silkLt; g.fill(P.land, 'evenodd')
    // 计里画方
    flat(); const LI = [100, 200, 500, 1000, 2000, 5000], li = LI.find(l => l / 2 * k > 58) ?? 5000, step = li / 2; if (li !== this.gridLi) { this.gridLi = li; this.onGrid(li) }
    g.fillStyle = this.weave; this.weave.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0])); g.fillRect(0, 0, W, H)
    g.strokeStyle = C.ink; g.globalAlpha = .13; g.lineWidth = 1; g.beginPath()
    for (let i = Math.ceil((c[0] - W / 2 / k) / step); X(i * step) < W; i++) { const x = Math.round(X(i * step)) + .5; g.moveTo(x, 0); g.lineTo(x, H) }
    for (let i = Math.ceil((c[1] - H / 2 / k) / step); Y(i * step) < H; i++) { const v = Math.round(Y(i * step)) + .5; g.moveTo(0, v); g.lineTo(W, v) }
    g.stroke(); g.globalAlpha = 1
    // 水
    world(); g.strokeStyle = C.ink2; g.lineWidth = 1.1 / k; g.stroke(P.land)
    g.lineCap = 'round'; g.strokeStyle = C.azurite; const f = clamp((k / .16) ** .35, .7, 2.2)
    const riv = (p: Path2D, w: number, a: number) => { g.globalAlpha = a; g.lineWidth = w * f / k; g.stroke(p) }
    for (const r of P.rivers) { if (r.name === '黄河今下游' && y < 1855) continue; if (k > .24) riv(r.tiers[2], .8, .55); if (k > .09 || r.name === '~') riv(r.tiers[1], 1.15, .7); riv(r.tiers[0], 2.3, .92) }
    HUANG.forEach((h, i) => { if (h.pts && y >= h.from && y < h.to) riv(P.huang[i], 2.3, .92) })
    for (const { l, p } of P.lakes) if (!l.from || y >= l.from) { g.globalAlpha = 1; g.fillStyle = C.silk; g.fill(p); g.globalAlpha = .7; g.fillStyle = C.azurite; g.fill(p); g.globalAlpha = .9; g.lineWidth = .8 / k; g.stroke(p) }
    g.globalAlpha = 1; flat()
    g.fillStyle = C.ink2; if (k > .1) for (let i = 0; i < P.isl.length; i += 2) { g.beginPath(); g.arc(X(P.isl[i]), Y(P.isl[i + 1]), 1.5, 0, 7); g.fill() }
    // 工程线
    WORKS.forEach((w, i) => {
      if (y < w.from || y > w.to || k < .09) return; const [ls, p] = P.works[i]
      if (w.kind === 'canal') { world(); g.setLineDash([]); g.strokeStyle = C.silkLt; g.lineWidth = 5 / k; g.stroke(p); g.strokeStyle = C.malachite; g.lineWidth = 3.4 / k; g.stroke(p); g.strokeStyle = C.silkLt; g.lineWidth = 1.1 / k; g.setLineDash([5 / k, 4 / k]); g.stroke(p); g.setLineDash([]); flat(); return }
      // 长城：双线加垛口
      world(); g.strokeStyle = C.silkLt; g.lineWidth = 4.6 / k; g.stroke(p); flat(); g.strokeStyle = C.ink; g.lineWidth = 1.3
      for (const l of ls) { let d = 0; g.beginPath(); for (let j = 0; j < l.length; j += 2) if (j) g.lineTo(X(l[j]), Y(l[j + 1])); else g.moveTo(X(l[j]), Y(l[j + 1])); g.stroke(); g.fillStyle = C.ink; for (let j = 2; j < l.length; j += 2) { const ax = X(l[j - 2]), ay = Y(l[j - 1]), bx = X(l[j]), by = Y(l[j + 1]), L = Math.hypot(bx - ax, by - ay), nx = (by - ay) / L, ny = -(bx - ax) / L, s = ny > 0 ? -1 : 1; for (; d < L; d += 6.5) { const t = d / L; g.fillRect(ax + (bx - ax) * t + nx * s * 2.6 - 1.5, ay + (by - ay) * t + ny * s * 2.6 - 1.5, 3, 3) } d -= L } }
    })
    // 山
    const ms = 30 * clamp((k / .16) ** .72, .62, 4.2)
    for (let i = 0; i < P.mts.length; i += 3) { const x = X(P.mts[i]), v = Y(P.mts[i + 1]), w = ms * P.mts[i + 2]; if (x < -w || x > W + w || v < -w || v > H + w) continue; g.drawImage(this.sprites[(i / 3 * 5) % 14], x - w / 2, v - w * .62, w, w * .737) }
    // 地物名
    const boxes: number[][] = []; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
    const text = (s: string, x: number, v: number, size: number, col: string, font: string, halo: string, alpha = 1) => {
      const w = s.length * size; if (x < -w || x > W + w || v < 0 || v > H) return; const b = [x - w / 2, v - size * .6, x + w / 2, v + size * .6]
      if (boxes.some(o => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1])) return; boxes.push(b)
      g.globalAlpha = alpha; g.font = font; if (halo) { g.strokeStyle = halo; g.lineWidth = 3.6; g.strokeText(s, x, v) } g.fillStyle = col; g.fillText(s, x, v); g.globalAlpha = 1
    }
    const small = W < 700
    WORKS.forEach(w => { if (y >= w.from && y <= w.to && k > .13) { const [a, b] = this.px(...w.at); text(w.name, a, b, 14, w.kind === 'wall' ? C.ink : C.malachite, `14px ${DISPLAY}`, C.silkLt) } })
    HUANG.forEach(h => { if (y >= h.from && y < h.to && k > .3) { const [a, b] = this.px(...h.at); text(h.name, a, b, 12.5, C.azurite, `450 12.5px ${BODY}`, C.silkLt) } })
    LABELS.forEach(([s, , , kind, min, from], i) => {
      if (k < min * (small ? .8 : 1) || (from && y < from)) return; const x = X(P.labels[i * 2]), v = Y(P.labels[i * 2 + 1])
      if (kind === 'sea') { const z = small ? 17 : clamp(24 * (k / .16) ** .3, 17, 34); text([...s].join('\u2009'), x, v, z, C.silkLt, `${z}px ${DISPLAY}`, '', .85) }
      else if (kind === 'land') text(s, x, v, 12, C.silkLt, `450 12px ${BODY}`, '')
      else text(s, x, v, kind === 'mt' ? 13.5 : 12.5, kind === 'mt' ? C.ink2 : C.azurite, kind === 'mt' ? `14px ${DISPLAY}` : `450 12.5px ${BODY}`, C.silkLt)
    })
  }

  private drawFx() {
    const { fx: g, dpr, W, H, track: T, route: R0, head } = this; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (!T || !R0) return
    g.fillStyle = C.silkLt; g.globalAlpha = .24; g.fillRect(0, 0, W, H); g.globalAlpha = 1; g.lineJoin = g.lineCap = 'round'
    let hx = 0, hy = 0
    const seg = (i: number) => T.segs[i].geo.map(p => this.px(...p))
    const trace = (p: P2[], to = p.length - 1) => { g.beginPath(); const n = Math.min(p.length - 1, Math.floor(to)); for (let i = 0; i <= n; i++) if (i) g.lineTo(...p[i]); else g.moveTo(...p[i]); hx = p[n][0]; hy = p[n][1]; const f = to - n; if (f > 0 && p[n + 1]) { hx += (p[n + 1][0] - hx) * f; hy += (p[n + 1][1] - hy) * f; g.lineTo(hx, hy) } }
    const all = T.segs.map((_, i) => seg(i))
    all.forEach(p => { trace(p); g.strokeStyle = C.cinnabar; g.globalAlpha = .5; g.lineWidth = 1.4; g.setLineDash([1, 6]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1 })
    all.forEach((p, i) => { if (i > head.seg || (i === head.seg && head.i <= 0)) return; trace(p, i === head.seg ? head.i : undefined); g.strokeStyle = C.silkLt; g.lineWidth = 6.5; g.stroke(); g.strokeStyle = C.cinnabar; g.lineWidth = 3; if (R0.legs[T.segs[i].leg].dash) g.setLineDash([9, 6]); g.stroke(); g.setLineDash([]) })
    if (head.i <= 0) { const p = all[Math.min(head.seg, all.length - 1)]; hx = p[0][0]; hy = p[0][1] } else trace(all[head.seg], head.i)
    g.beginPath(); g.arc(hx, hy, 9, 0, 7); g.fillStyle = C.goldLt; g.fill(); g.lineWidth = 2; g.strokeStyle = C.cinnabar; g.stroke(); g.beginPath(); g.arc(hx, hy, 3.4, 0, 7); g.fillStyle = C.cinnabar; g.fill()
  }

  private bind() {
    const h = this.host, on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { h.addEventListener(t, f, o); this.off.push(() => h.removeEventListener(t, f, o)) }
    const pts = new Map<number, P2>(); let lt = 0
    const local = (e: MouseEvent): P2 => { const r = h.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    on('pointerdown', e => { if (e.button) return; if ((e.target as HTMLElement).closest('button')) return; pts.set(e.pointerId, local(e)); h.setPointerCapture(e.pointerId); this.anim = null; this.vel = { x: 0, y: 0, on: false }; lt = e.timeStamp; this.onUser() })
    on('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return; const q = local(e)
      if (pts.size === 1) { const dt = Math.max(1, e.timeStamp - lt); lt = e.timeStamp; const dx = q[0] - p[0], dy = q[1] - p[1]; this.vel.x = this.vel.x * .6 + dx / dt * .4; this.vel.y = this.vel.y * .6 + dy / dt * .4; this.panBy(dx, dy) }
      else { const o = [...pts].find(([id]) => id !== e.pointerId)![1], m0: P2 = [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], m1: P2 = [(q[0] + o[0]) / 2, (q[1] + o[1]) / 2], d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(q[0] - o[0], q[1] - o[1]); this.panBy(m1[0] - m0[0], m1[1] - m0[1]); if (d0 > 4) this.zoomAt(m1[0], m1[1], d1 / d0) }
      pts.set(e.pointerId, q)
    })
    const up = (e: PointerEvent) => { if (!pts.delete(e.pointerId)) return; if (!pts.size && e.timeStamp - lt < 60 && Math.hypot(this.vel.x, this.vel.y) > .15 && !calm()) { this.vel.on = true; this.kick() } else this.vel = { x: 0, y: 0, on: false } }
    on('pointerup', up); on('pointercancel', up)
    on('wheel', e => { e.preventDefault(); this.anim = null; this.onUser(); const [x, y] = local(e); if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2) return this.panBy(-e.deltaX, 0); this.zoomAt(x, y, Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0022) * (e.deltaMode ? 16 : 1))) }, { passive: false })
    on('dblclick', e => { if ((e.target as HTMLElement).closest('button')) return; const [x, y] = local(e); this.zoomAt(x, y, 1.8) })
    on('keydown', e => { if (e.target !== h) return; const s = 90, m: Record<string, () => void> = { ArrowLeft: () => this.panBy(s, 0), ArrowRight: () => this.panBy(-s, 0), ArrowUp: () => this.panBy(0, s), ArrowDown: () => this.panBy(0, -s), '+': () => this.zoomBy(1.4), '=': () => this.zoomBy(1.4), '-': () => this.zoomBy(1 / 1.4), '0': () => this.fly(this.home()) }; if (m[e.key]) { e.preventDefault(); this.onUser(); m[e.key]() } })
  }
}

// 江山图场景：地、江河、山与点景三次绘制。相机、点选、题签、昼夜、设色动画都在这里，界面在 index.tsx。
import * as THREE from 'three'
import { graph, nodeById, edgeKey, THREAD_COLOR } from '../../lib/data'
import type { GNode, Thread } from '../../lib/types'
import { buildAtlas, canvas, DECO_NAMES, loadImage, noiseTexture, paintPeak, paintSilk, paintWater, PEAK_FILES, rng, texFrom, type Atlas, type DecoName, type Piece } from './art'
import { peakIndex } from '../../lib/peaks'
import { routeRivers } from './rivers'
import { groundFrag, groundVert, peakFrag, peakVert, riverFrag, riverVert, rollerFrag, rollerVert } from './shaders'

const { nodes, edges, eras, width: W } = graph, N = nodes.length, D2R = Math.PI / 180
const L0 = -46, L1 = W + 42                             // 绢的两端（引首与拖尾留白）
const enum K { Peak, Far, Deco, Cloud, Boat, Crane, Text, Mist }
interface Inst { k: K; x: number; y: number; z: number; w: number; h: number; layer: number; flip: number; uv: number[]; seed: number; node: number; a: number; vx: number; key: number; grow: number; m: number; top: number }
interface Cam { x: number; y: number; z: number; dist: number; pitch: number }
export interface Trace { id: string; dir: 'up' | 'down'; gens: Map<string, number>; chain?: string[] }
export interface Hooks { onPick(id: string | null): void; onView(v: { x: number; half: number; era: number }): void; onHover(id: string | null): void; onTouch(): void; onRestore(): void }

const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v
const damp = (a: number, b: number, l: number, dt: number) => a + (b - a) * (1 - Math.exp(-l * dt))
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
const idx = new Map(nodes.map((n, i) => [n.id, i])), edgeIdx = new Map(edges.map((e, i) => [edgeKey(e.from, e.to), i]))
/** 题签用短名：冒号后面的副题留到说明里再写。 */
export const shortTitle = (t: string) => { const s = t.split('：')[0]; return s.length >= 2 ? s : t }

/** 镜头仰俯随远近变：贴近是平远，拉开是深远。 */
const pitchFor = (d: number) => { const k: [number, number][] = [[12, 3.5], [24, 7.5], [46, 13.5], [90, 25], [160, 38]]; let i = 0; while (i < k.length - 2 && d > k[i + 1][0]) i++; const t = clamp((d - k[i][0]) / (k[i + 1][0] - k[i][0]), 0, 1); return (k[i][1] + (k[i + 1][1] - k[i][1]) * t) * D2R }

export class ShanheScene {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(26, 1, 1, 700)
  private U: Record<string, THREE.IUniform>; private insts: Inst[] = []; private geo = new THREE.InstancedBufferGeometry()
  private bufs: Record<string, THREE.InstancedBufferAttribute> = {}; private peaksMesh!: THREE.Mesh; private riverMesh!: THREE.Mesh; private riverTop!: THREE.Mesh; private roller!: THREE.Mesh
  private peaks!: Atlas; private deco: Atlas | null = null; private decoLayer = new Map<DecoName, number>()
  private landTex!: THREE.DataTexture; private land!: Uint8Array; private edgeTex: THREE.DataTexture; private edge = new Float32Array(512 * 4); private riverLen: number[] = []
  private S: Cam = { x: 14, y: 3.6, z: 0, dist: 46, pitch: pitchFor(46) }; private G: Cam = { ...this.S }; private fly: { a: Cam; b: Cam; t: number; d: number; lift: number } | null = null; private lambda = 7
  private look = { x: 0, y: 0, tx: 0, ty: 0 }; private off = { x: 0, y: 0, tx: 0, ty: 0 }
  private mGoal = new Float32Array(N); private mNow = new Float32Array(N); private wet = new Float32Array(N); private born = new Float32Array(N).fill(1e9)
  private rel = new Float32Array(N); private relGoal = new Float32Array(N); private relAt = new Float32Array(N); private lum = new Float32Array(N); private hot = new Float32Array(N); private fade = new Float32Array(N)
  private eLit = new Float32Array(edges.length); private eOn = new Uint8Array(edges.length); private eAt = new Float32Array(edges.length); private eDur = new Float32Array(edges.length).fill(1); private eDir = new Float32Array(edges.length); private eLum = new Float32Array(edges.length); private eOut = new Float32Array(edges.length)
  private night = { on: false, t: 0, full: false }; private trace: Trace | null = null; private threads: Set<Thread> | null = null
  private t = 0; private last = 0; private raf = 0; private active = false; private ready = false; private dirty = 3; private w = 1; private h = 1; private dpr = 1; private slow = 0; private slowN = 0
  private labels: HTMLButtonElement[] = []; private labOn = new Uint8Array(N); private labBox: { w: number; h: number }[] = []; private labT = 0; private anchors = new Float32Array(N * 4); private hover = -1
  private ptr = new Map<number, { x: number; y: number }>(); private down = { x: 0, y: 0, t: 0, moved: false, pinch: 0, vx: 0 }
  private tourState: { ids: string[]; i: number; t: number; step: number; cb: (i: number) => void } | null = null
  private intro: { t: number; done: () => void; cue: (i: number) => void; n: number } | null = null; private unroll = 1e4; private demo: { node: number; v: number } | null = null
  private abort = new AbortController(); private vp = new THREE.Matrix4(); private order: Inst[] = []
  stats = { calls: 0, tris: 0, cpu: 0, frame: 0, insts: 0 }

  constructor(private el: HTMLCanvasElement, private layer: HTMLElement, private hooks: Hooks, private opt: { reduced: boolean; touch: boolean }) {
    this.r = new THREE.WebGLRenderer({ canvas: el, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    this.r.resetState()                                    // 组件重挂时会接手同一个 GL 上下文，先清掉上一任留下的混合状态
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.setClearColor(new THREE.Color().setRGB(.52, .43, .285, THREE.LinearSRGBColorSpace)); this.r.autoClear = true; this.r.info.autoReset = false
    this.edgeTex = new THREE.DataTexture(this.edge, 512, 1, THREE.RGBAFormat, THREE.FloatType); this.edgeTex.needsUpdate = true
    this.U = { uTime: { value: 0 }, uNight: { value: new THREE.Vector4(0, 0, -99, 0) }, uNoise: { value: noiseTexture() }, uDist: { value: 46 }, uCam: { value: new THREE.Vector3() }, 
      uSilk: { value: null }, uSilkAmt: { value: .85 }, uWater: { value: paintWater() }, uLand: { value: null }, uLandBox: { value: new THREE.Vector4(-20, -20, W + 40, 42) }, uUnroll: { value: 1e4 }, uSpan: { value: new THREE.Vector2(L0, L1) },
      uEdge: { value: this.edgeTex }, uPx: { value: .001 }, uRiver: { value: 0 }, uFocus: { value: new THREE.Vector3() }, uPeaks: { value: null }, uDeco: { value: null }, uText: { value: null }, uHaze: { value: 1 }, uRight: { value: new THREE.Vector2(1, 0) }, uTilt: { value: 0 } }
    this.makeLabels(); this.bind(); this.resize()
  }

  async load() {
    const [silk, ...pk] = await Promise.all([loadImage('tex/silk.webp'), ...PEAK_FILES.map(loadImage)])
    if (this.abort.signal.aborted) return
    this.U.uSilk.value = texFrom(silk ?? paintSilk()); this.U.uSilkAmt.value = silk ? .75 : .9
    this.layers = pk.map((p, i) => p ? i + 1 : 0).filter(Boolean); const real = pk.filter(p => !!p) as HTMLImageElement[]; if (real.length < 3) this.layers = [1, 2, 3, 4, 5, 6]
    const size = this.opt.touch ? 640 : 1024
    this.peaks = buildAtlas(this.r, real.length >= 3 ? real : Array.from({ length: 6 }, (_, i) => paintPeak(i + 1)), size, real.length >= 3)
    this.U.uPeaks.value = this.peaks.rt.texture
    this.makeGround(); this.makeText(); this.makePeaks(); this.makeMist(); this.makeBillboards()
    await new Promise(r => setTimeout(r)); if (this.abort.signal.aborted) return
    this.makeRivers(); this.makeRoller()
    this.ready = true; this.dirty = 5
    void this.loadDeco()
  }
  private async loadDeco() {
    const ims = await Promise.all(DECO_NAMES.map(n => loadImage(`deco/${n}.webp`))); if (this.abort.signal.aborted) return
    const have = DECO_NAMES.map((n, i) => ({ n, im: ims[i] })).filter(d => d.im)
    if (!have.length) return
    this.deco = buildAtlas(this.r, have.map(d => d.im!), 512, true); this.U.uDeco.value = this.deco.rt.texture
    have.forEach((d, i) => this.decoLayer.set(d.n, i)); this.makeDeco(); this.dirty = 5
  }

  // ———— 造景 ————
  private mat(v: string, f: string, blend = true) {
    return new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: v, fragmentShader: f, depthTest: false, depthWrite: false, transparent: blend, side: THREE.DoubleSide,
      ...(blend ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } : { blending: THREE.NoBlending }) })
  }
  private makeGround() {
    // 侧面看是一张平铺、在远端向上卷起的绢
    const prof: [number, number, number][] = [[70, 0, -70], [-22, 0, 22]], R = 30; let s = 22
    for (let i = 1; i <= 16; i++) { const a = i / 16 * 82 * D2R; prof.push([-22 - Math.sin(a) * R, (1 - Math.cos(a)) * R, s + a * R]) }
    s += 82 * D2R * R; const e = prof[prof.length - 1]; prof.push([e[0] - 14, e[1] + 100, s + 101])
    const P: number[] = [], Uv: number[] = [], I: number[] = []
    prof.forEach(([z, y, d], i) => { P.push(L0, y, z, L1, y, z); Uv.push(L0, d, L1, d); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k) } })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2)); g.setIndex(I)
    const b = this.U.uLandBox.value as THREE.Vector4, lw = Math.min(4096, Math.round(b.z * 4)), lh = Math.round(b.w * 4)
    this.land = new Uint8Array(lw * lh * 4); this.landTex = new THREE.DataTexture(this.land, lw, lh); this.landTex.minFilter = this.landTex.magFilter = THREE.LinearFilter; this.U.uLand.value = this.landTex; this.paintLand()
    const m = new THREE.Mesh(g, this.mat(groundVert, groundFrag, false)); m.frustumCulled = false; m.renderOrder = 0; this.scene.add(m)
  }
  /** 每座山脚下的坡岸：r 是陆地，g 是这块地被设色的程度。 */
  private paintLand() {
    const b = this.U.uLandBox.value as THREE.Vector4, lw = this.landTex.image.width, lh = this.landTex.image.height, sx = lw / b.z, sy = lh / b.w
    const inv = new Float32Array(lw * lh).fill(1), g = new Float32Array(lw * lh), ws = new Float32Array(lw * lh)
    nodes.forEach((n, i) => {
      const rx = n.r * 1.25, rz = n.r * .92, cz = n.z + .25
      const x0 = Math.max(0, Math.floor((n.x - rx * 1.6 - b.x) * sx)), x1 = Math.min(lw - 1, Math.ceil((n.x + rx * 1.6 - b.x) * sx)), y0 = Math.max(0, Math.floor((cz - rz * 1.6 - b.y) * sy)), y1 = Math.min(lh - 1, Math.ceil((cz + rz * 1.6 - b.y) * sy))
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = Math.hypot((x / sx + b.x - n.x) / rx, (y / sy + b.y - cz) / rz), v = clamp(1 - d * .65, 0, 1); if (!v) continue
        const k = y * lw + x; inv[k] *= 1 - v; g[k] += v * v * this.mNow[i]; ws[k] += v * v
      }
    })
    for (let k = 0; k < inv.length; k++) { this.land[k * 4] = (1 - inv[k]) * 255; this.land[k * 4 + 1] = ws[k] ? g[k] / ws[k] * 255 : 0; this.land[k * 4 + 3] = 255 }
    this.landTex.needsUpdate = true
  }
  private landAt(x: number, z: number) { const b = this.U.uLandBox.value as THREE.Vector4, lw = this.landTex.image.width, lh = this.landTex.image.height, u = Math.round((x - b.x) / b.z * lw), v = Math.round((z - b.y) / b.w * lh); return u < 0 || v < 0 || u >= lw || v >= lh ? 0 : this.land[(v * lw + u) * 4] / 255 }

  private layers: number[] = []
  private peakLayer(i: number) { const l = this.layers.indexOf(i); return l >= 0 ? l : i % this.layers.length }
  private put(k: K, x: number, y: number, z: number, w: number, h: number, layer: number, p: Piece | null, o: Partial<Inst> = {}): Inst {
    const i: Inst = { k, x, y, z, w, h, layer, flip: 0, uv: p ? [p.u0, p.v0, p.u1, p.v1] : [0, 0, 1, 1], seed: (this.insts.length * .6180339) % 1, node: -1, a: 1, vx: 0, key: 0, grow: 1, m: 0, top: p?.top ?? .5, ...o }
    this.insts.push(i); return i
  }
  private makePeaks() {
    const ps = this.peaks.pieces, R = rng(23), use: number[] = []
    nodes.forEach((n, i) => {
      // 用哪幅由 lib/peaks 定，全站同一座山；附近撞了同一幅就左右翻过来
      const l = this.peakLayer(peakIndex(n.id)), near = nodes.map((m, j) => ({ j, d: Math.hypot(m.x - n.x, m.z - n.z) })).filter(e => e.j < i && use[e.j] >> 1 === l).sort((a, b) => a.d - b.d)[0]
      const best = use[i] = l * 2 + (near && near.d < 24 ? 1 - (use[near.j] & 1) : +(R() > .5)), p = ps[l]
      const h = n.h * (.92 + (n.h - 3) * .045), want = clamp(n.r * 3.7 / h, .9, 3), w = h * clamp(p.aspect * (.94 + R() * .16), 0, Math.max(want * 1.22, p.aspect * .74))
      this.put(K.Peak, n.x, 0, n.z, w, h, l, p, { flip: best & 1, node: i, seed: R(), grow: 0, top: best & 1 ? 1 - p.top : p.top })
    })
    // 远山两重，只作背景，不能点
    for (const [z, step, h0, h1, a] of [[-19, 9, 5, 10, .40], [-30, 13, 11, 21, .27]] as const) for (let x = L0 + 6; x < L1 - 6; x += step * (.6 + R() * .9)) {
      const v = Math.floor(R() * ps.length), p = ps[v], h = h0 + R() * R() * (h1 - h0) * 1.3, nearest = nearestNode(x, -10)
      this.put(K.Far, x, z < -25 ? 1.0 : -.2, z - R() * 5, h * p.aspect * (1.15 + R() * .5), h, v, p, { flip: +(R() > .5), a: a * (.75 + R() * .5), node: nearest })
    }
  }
  private makeMist() {
    const R = rng(67); for (let x = L0; x < L1; x += 3.6) { const z = -15 + R() * 25, far = R() < .28; this.put(K.Mist, x + R() * 4, far ? 1.5 + R() * 4 : -.5, far ? -20 - R() * 10 : z, 13 + R() * 15, far ? 5 + R() * 4 : 1.9 + R() * 1.7, 0, null, { vx: .05 + R() * .16, a: far ? .5 : .42 + R() * .4 }) }
  }
  private makeDeco() {
    const R = rng(41), L = (n: DecoName) => { const l = this.decoLayer.get(n); return l === undefined ? null : { l, p: this.deco!.pieces[l] } }
    const add = (n: DecoName, k: K, x: number, y: number, z: number, h: number, o: Partial<Inst> = {}) => { const d = L(n); if (d) this.put(k, x, y, z, h * d.p.aspect, h, d.l, d.p, { flip: +(R() > .5), ...o }) }
    nodes.forEach((n, i) => {
      if (R() < .46) { const c = 1 + Math.floor(R() * 2.4), s = R() > .5 ? 1 : -1; for (let k = 0; k < c; k++) add('pine', K.Deco, n.x + s * n.r * (.45 + R() * .75), 0, n.z + .35 + R() * 1.1, 1.15 + R() * 1.25, { node: i }) }
      const r = R(); if (r < .13) add('pavilion', K.Deco, n.x + (R() - .5) * n.r * 1.5, 0, n.z + .7 + R() * .6, .95 + R() * .35, { node: i }); else if (r < .19) add('pagoda', K.Deco, n.x + (R() - .5) * n.r * 1.7, 0, n.z - .2, 2.5 + R() * .9, { node: i })
    })
    const water = (tries: number, x: () => number, max = .1) => { for (let k = 0; k < tries; k++) { const px = x(), pz = -11 + R() * 28; if (this.landAt(px, pz) < max && this.landAt(px + 1.4, pz) < max && this.landAt(px - 1.4, pz) < max) return [px, pz] } return null }
    for (let i = 0; i < 40; i++) { const p = water(30, () => (i + R()) / 40 * W, .06); if (p) add('boat', K.Boat, p[0], 0, p[1], .62 + R() * .35, { vx: (.05 + R() * .08) * (R() > .5 ? 1 : -1), node: nearestNode(p[0], p[1]) }) }
    for (let i = 0; i < 15; i++) { const p = water(30, () => (i + R()) / 15 * W, .3); if (p) add('bridge', K.Deco, p[0], 0, p[1], .8 + R() * .35, { node: nearestNode(p[0], p[1]) }) }
    for (let i = 0; i < 5; i++) add('cranes', K.Crane, i / 5 * W + R() * 60, 8.5 + R() * 3, -9 + R() * 12, 1.7 + R() * .7, { vx: .8 + R() * .5, node: 0, flip: 0 })
    for (let i = 0; i < 58; i++) { const far = R() < .4; add(R() > .5 ? 'cloud1' : 'cloud2', K.Cloud, L0 + R() * (L1 - L0), far ? 2 + R() * 6 : -.35 + R() * 1.1, far ? -16 - R() * 12 : -13 + R() * 20, far ? 2.6 + R() * 2.4 : 1.3 + R() * 1.4, { vx: (.10 + R() * .16) * (far ? .6 : 1), a: far ? .55 : .5 + R() * .3 }) }
    this.allocate()
  }
  private makeText() {
    // 题字：时代名竖排立在卷后，另有引首和拖尾
    const C = 160, cols: { s: string; x: number; y: number; ch: number }[] = [], c = canvas(2048, 1920), g = c.getContext('2d')!
    const split = (s: string) => s.length > 5 ? [s.slice(0, 4), s.slice(4)] : [s]
    eras.forEach(e => split(e.name).forEach((s, k, a) => cols.push({ s, x: e.x0 - .4 + (a.length - 1 - k) * 2.7, y: 11, ch: 2.3 })))
    ;['山河', '设色'].forEach((s, k) => cols.push({ s, x: -18 - k * 7, y: 14.5, ch: 6 })); ['余下的绢', '留给后来人'].forEach((s, k) => cols.push({ s, x: W + 20 - k * 3, y: 13, ch: 2.2 }))
    const paint = () => { g.clearRect(0, 0, c.width, c.height); g.font = `${C * .92}px KingHwa_OldSong, "Songti SC", serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'
      cols.forEach((o, i) => { const cx = (i % 12 + .5) * (C + 10), cy = Math.floor(i / 12) * 960; [...o.s].forEach((ch, j) => g.fillText(ch, cx, cy + (j + .5) * C + 8)) }) }
    paint(); const tex = texFrom(c, false); this.U.uText.value = tex
    void document.fonts?.load(`${C}px KingHwa_OldSong`, cols.map(o => o.s).join('')).then(() => { paint(); tex.needsUpdate = true; this.dirty = 3 }).catch(() => {})
    cols.forEach((o, i) => { const n = o.s.length, cx = (i % 12) * (C + 10) + 5, cy = Math.floor(i / 12) * 960 + 8, h = o.ch * n
      this.put(K.Text, o.x, o.y - h, -16.2, o.ch, h, 0, { u0: cx / c.width, u1: (cx + C) / c.width, v1: 1 - cy / c.height, v0: 1 - (cy + n * C) / c.height, aspect: 1, top: .5, mask: new Uint8Array() }) })
  }
  private makeBillboards() {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]); this.allocate()
    this.peaksMesh = new THREE.Mesh(this.geo, this.mat(peakVert, peakFrag)); this.peaksMesh.frustumCulled = false; this.peaksMesh.renderOrder = 3; this.scene.add(this.peaksMesh)
  }
  private allocate() { for (const k of ['aPos', 'aDim', 'aUv', 'aState', 'aMisc']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.insts.length * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.bufs[k] = a; this.geo.setAttribute(k, a) } }
  private makeRivers() {
    const rv = routeRivers(), total = rv.reduce((s, r) => s + r.pts.length / 3, 0), C = new Float32Array(total * 6), Pp = new Float32Array(total * 6), Nn = new Float32Array(total * 8), E = new Float32Array(total * 2), I = new Uint32Array((total - rv.length) * 6); let v = 0, q = 0
    rv.forEach((r, e) => { const n = r.pts.length / 3, P = r.pts; this.riverLen[e] = r.len; this.eDur[e] = clamp(.45 + r.len * .016, .5, 1.6)
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, dx = P[b] - P[a], dz = P[b + 1] - P[a + 1], l = Math.hypot(dx, dz) || 1
        for (const s of [-1, 1]) { C.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], v * 3); Nn.set([-dz / l, dx / l, s, r.len], v * 4); Pp[v * 3] = r.crowd[i]; E[v] = e; v++ }
        if (i) { const k = v - 4; I.set([k, k + 1, k + 2, k + 1, k + 3, k + 2], q); q += 6 } } })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Pp, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aN', new THREE.BufferAttribute(Nn, 4)); g.setAttribute('aEdge', new THREE.BufferAttribute(E, 1)); g.setIndex(new THREE.BufferAttribute(I, 1))
    const m = this.mat(riverVert, riverFrag); m.uniforms = { ...this.U, uPass: { value: 0 } }; this.riverMesh = new THREE.Mesh(g, m); this.riverMesh.frustumCulled = false; this.riverMesh.renderOrder = 1; this.scene.add(this.riverMesh)
    const m2 = this.mat(riverVert, riverFrag); m2.uniforms = { ...this.U, uPass: { value: 1 } }; this.riverTop = new THREE.Mesh(g, m2); this.riverTop.frustumCulled = false; this.riverTop.renderOrder = 4; this.riverTop.visible = false; this.scene.add(this.riverTop)
  }
  private makeRoller() {
    const g = new THREE.CylinderGeometry(1.5, 1.5, 47, 40, 1); g.rotateX(Math.PI / 2)
    this.roller = new THREE.Mesh(g, this.mat(rollerVert, rollerFrag, false)); (this.roller.material as THREE.ShaderMaterial).side = THREE.FrontSide; this.roller.position.set(0, 1.45, 1.5); this.roller.renderOrder = 5; this.roller.visible = false; this.scene.add(this.roller)
  }

  // ———— 对外动作 ————
  setActive(v: boolean) { if (v === this.active) return; this.active = v; if (v) { this.last = performance.now(); this.dirty = 5; this.resize(); this.raf = requestAnimationFrame(this.frame) } else { cancelAnimationFrame(this.raf); this.setHover(-1) } }
  setMastery(m: Record<string, number>, animate: boolean) {
    let best = -1, bd = .01; nodes.forEach((n, i) => { const v = m[n.id] ?? 0; if (Math.abs(v - this.mGoal[i]) > bd) { bd = Math.abs(v - this.mGoal[i]); best = i } this.mGoal[i] = v; if (!animate) this.mNow[i] = v })
    if (!animate && this.landTex) this.paintLand(); this.dirty = 5
    return animate && best >= 0 ? nodes[best].id : null
  }
  setThreads(s: Set<Thread> | null) { this.threads = s; this.labT = 0; this.dirty = 5 }
  setInset(x: number, y: number) { this.off.tx = x; this.off.ty = y; if (this.opt.reduced) { this.off.x = x; this.off.y = y } this.labT = 0; this.dirty = 5 }
  setTrace(tr: Trace | null) {
    const was = this.trace, now = this.t; this.trace = tr; this.labT = 0; this.dirty = 5
    if (!tr) {
      this.relGoal.fill(0); for (let e = 0; e < edges.length; e++) if (this.eOn[e]) { this.eOn[e] = 0 }
      if (this.night.on) { this.night.on = false; this.night.t = 0; this.night.full = false; const v = this.U.uNight.value as THREE.Vector4; v.x = this.S.x; v.y = this.S.z }
      return
    }
    const same = !!was && was.id === tr.id && was.dir === tr.dir && !tr.chain, start = nodeById.get(tr.id)!
    if (!this.night.on) { this.night.on = true; this.night.t = 0; this.night.full = false; const v = this.U.uNight.value as THREE.Vector4; v.x = start.x; v.y = start.z }
    const gens = new Map(tr.gens); gens.set(tr.id, 0); const maxG = Math.max(1, ...gens.values()), stepT = tr.chain ? .45 : Math.min(.62, 3.4 / maxG), t0 = now + (same || was ? .15 : .75)
    let minNew = Infinity; edges.forEach((e, i) => { const a = gens.get(e.from), b = gens.get(e.to); if (a !== undefined && b !== undefined && !(same && this.eOn[i])) minNew = Math.min(minNew, Math.max(a, b)) })
    this.relGoal.fill(0); this.relAt.fill(0)
    const s0 = idx.get(tr.id)!; this.relGoal[s0] = 1; this.relAt[s0] = 0
    edges.forEach((e, i) => {
      const a = gens.get(e.from), b = gens.get(e.to); let on = a !== undefined && b !== undefined
      if (on && tr.chain) on = Math.abs(a! - b!) === 1
      if (!on) { this.eOn[i] = 0; return }
      const g = Math.max(a!, b!), far = tr.dir === 'up' ? (a! >= b!) : (a! <= b!)
      if (!(same && this.eOn[i])) { this.eLit[i] = 0; this.eOut[i] = 1; this.eAt[i] = t0 + (g - minNew) * stepT; this.eDir[i] = tr.dir === 'up' ? (far ? 1 : 0) : (far ? 0 : 1); this.eOn[i] = 1 }
      this.eLum[i] = tr.chain ? 1 : Math.max(.34, 1.12 - g * .16)
      const k = idx.get(a === g ? e.from : e.to)!, at = this.eAt[i] + this.eDur[i] * .8; if (g > 0 && (!this.relAt[k] || at < this.relAt[k])) this.relAt[k] = at
    })
    gens.forEach((g, id) => { const i = idx.get(id)!; this.relGoal[i] = 1; this.lum[i] = g === 0 ? 1 : tr.chain ? .75 : Math.max(.25, 1 - g * .17) })
    if (this.opt.reduced) { this.eAt.fill(0); this.relAt.fill(0); this.eOn.forEach((o, i) => { if (o) this.eLit[i] = 1 }) }
  }
  flyTo(p: Partial<Cam>, fast = false) {
    const b = { ...this.G, ...p }; if (p.pitch === undefined) b.pitch = pitchFor(b.dist); this.tourState = null; b.x = clamp(b.x, -30, W + 26)
    if (this.opt.reduced) { this.S = { ...b }; this.G = { ...b }; this.fly = null; this.dirty = 5; return }
    const dx = Math.abs(b.x - this.S.x); this.fly = { a: { ...this.S }, b, t: 0, d: clamp((fast ? .7 : 1.05) + dx * .009, .8, 3), lift: Math.min(62, Math.max(0, dx - 26) * .3) }; this.G = { ...b }
  }
  /** 框住被点的山和近几代的相关山。free 为界面让出来的可视宽度比例。 */
  frameTrace(tr: Trace) {
    const c = nodeById.get(tr.id)!, near = [...tr.gens].filter(([, g]) => g <= 3).sort((a, b) => a[1] - b[1]).map(([id]) => nodeById.get(id)!).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))
    const keep = near.slice(0, Math.max(3, Math.ceil(near.length * .82))), xs = [c.x, ...keep.map(n => n.x)], zs = [c.z, ...keep.map(n => n.z)]; let lo = Math.min(...xs) - 5, hi = Math.max(...xs) + 5
    const free = clamp((this.w - Math.abs(this.off.tx) * 2) / this.w, .3, 1), asp = this.w / this.h * free, tan = Math.tan(this.cam.fov / 2 * D2R), dist = clamp((hi - lo) / 2 / (tan * asp) * 1.06, this.w < 700 ? 44 : 44, this.w < 700 ? 84 : 112), half = dist * tan * asp
    if (hi - lo > half * 2) { const m = Math.min(9, half * .45); if (tr.dir === 'up') { hi = c.x + m; lo = hi - half * 2 } else { lo = c.x - m; hi = lo + half * 2 } }
    this.flyTo({ x: (lo + hi) / 2, z: clamp((Math.min(...zs) + Math.max(...zs)) / 2 * .6 - 2.5, -8, 3), y: 2.6, dist, pitch: clamp(pitchFor(dist) + 9 * D2R, 20 * D2R, 40 * D2R) })
  }
  home(x: number, fast = false) { const m = this.w < 700; this.flyTo({ x, z: 0, y: m ? 4.6 : 4.4, dist: m ? 52 : 46 }, fast) }
  jump(x: number) { this.S = { x, z: 0, y: this.w < 700 ? 4.6 : 4.4, dist: this.w < 700 ? 52 : 46, pitch: pitchFor(46) }; this.G = { ...this.S }; this.fly = null }
  zoom(k: number) { this.fly = null; this.G.dist = clamp(this.G.dist * k, 19, 160); this.G.pitch = pitchFor(this.G.dist) + (this.night.on ? 6 * D2R : 0); this.dirty = 5 }
  pan(dx: number) { this.fly = null; this.tourState = null; this.G.x = clamp(this.G.x + dx, -30, W + 26); this.dirty = 5 }
  /** 山自镜头处向两边依次立起。 */
  popUp() { nodes.forEach((n, i) => { this.born[i] = this.opt.reduced ? -9 : this.t + .1 + Math.min(1.4, Math.abs(n.x - this.S.x) * .022) }); this.dirty = 5 }
  tour(ids: string[], step: number, cb: (i: number) => void) { this.fly = null; this.tourState = { ids, i: -1, t: 0, step, cb } }
  stopTour() { this.tourState = null }
  /** 开卷：展绢、立山、通水、设色，约六秒。 */
  playIntro(cue: (i: number) => void, done: () => void) { this.intro = { t: 0, cue, done, n: 0 }; this.unroll = -34; this.unrollFrom = 2 - 74 * Math.tan(this.cam.fov / 2 * D2R) * this.w / this.h - 3; this.born.fill(1e9); this.jump(8); this.S.dist = this.G.dist = 74; this.S.pitch = this.G.pitch = 33 * D2R; this.S.y = this.G.y = 2; this.S.x = this.G.x = 2; this.dirty = 5 }
  skipIntro() { if (!this.intro) return; const d = this.intro.done; this.intro = null; this.unroll = 1e4; this.U.uRiver.value = 1; this.demo = null; nodes.forEach((_, i) => { if (this.born[i] > this.t) this.born[i] = this.t }); this.home(17, true); d() }
  private unrollFrom = -34
  get x() { return this.S.x }
  /** 界面刚挂上时补发一次当前位置。 */
  sync() { this.viewKey = '' }
  dispose() { this.abort.abort(); cancelAnimationFrame(this.raf); this.scene.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }); Object.values(this.U).forEach(u => (u.value as THREE.Texture)?.isTexture && u.value.dispose()); this.peaks?.rt.dispose(); this.deco?.rt.dispose(); this.r.dispose(); this.layer.replaceChildren() }

  resize = () => {
    const b = this.el.parentElement!.getBoundingClientRect(); if (b.width < 2 || b.height < 2) return
    this.w = b.width; this.h = b.height; this.dpr = Math.min(devicePixelRatio || 1, 2, this.dprCap); this.r.setPixelRatio(this.dpr); this.r.setSize(this.w, this.h, false)
    this.cam.fov = this.w < 700 ? 34 : 26; this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix(); this.U.uPx.value = 2 * Math.tan(this.cam.fov / 2 * D2R) / this.h; this.measureLabels(); this.dirty = 5
  }
  private dprCap = 2

  // ———— 每帧 ————
  private frame = (now: number) => {
    if (!this.active) return; this.raf = requestAnimationFrame(this.frame)
    const raw = now - this.last; this.last = now; const dt = Math.min(.05, raw / 1000); if (!this.ready) return
    const c0 = performance.now(); this.t += dt; const busy = this.update(dt)
    if (this.opt.reduced && !busy && this.dirty <= 0) return; this.dirty--
    this.r.info.reset(); this.r.render(this.scene, this.cam); this.layoutLabels(dt)
    this.stats.cpu = damp(this.stats.cpu, performance.now() - c0, 2, .05); this.stats.frame = damp(this.stats.frame, raw, 2, .05); this.stats.calls = this.r.info.render.calls; this.stats.tris = this.r.info.render.triangles
    // 掉帧就降一档分辨率
    if (raw < 200) { this.slow += raw; if (++this.slowN >= 50) { if (this.slow / this.slowN > 24 && this.dprCap > 1) { this.dprCap = Math.max(1, Math.min(this.dpr, this.dprCap) - .34); this.resize() } this.slow = this.slowN = 0 } }
  }
  private update(dt: number) {
    let busy = false; const T = this.U, now = this.t; if (!this.opt.reduced) T.uTime.value = now
    if (this.intro) { this.stepIntro(dt); busy = true }
    // 相机
    const S = this.S, G = this.G
    if (this.tourState) { busy = true; const u = this.tourState; u.t -= dt; if (u.t <= 0) { u.i++; if (u.i >= u.ids.length) { this.tourState = null; if (this.trace?.chain) this.flyTo({ x: W - 34, z: 0, y: 3, dist: this.w < 700 ? 110 : 96, pitch: 27 * D2R }); u.cb(-1) } else { const n = nodeById.get(u.ids[u.i])!; u.t = u.step; G.x = n.x; G.z = clamp(n.z * .4, -5, 5); u.cb(u.i) } } }
    if (this.fly) { busy = true; const f = this.fly; f.t = Math.min(1, f.t + dt / f.d); const e = ease(f.t), l = Math.sin(Math.PI * e); for (const k of ['x', 'y', 'z', 'dist', 'pitch'] as const) S[k] = f.a[k] + (f.b[k] - f.a[k]) * e; S.dist += l * f.lift; S.pitch += l * f.lift * .0035; if (f.t >= 1) this.fly = null }
    else { const l = this.tourState ? 2.2 : this.intro ? 1.7 : this.lambda; for (const k of ['x', 'y', 'z', 'dist', 'pitch'] as const) { if (Math.abs(S[k] - G[k]) > 1e-3) busy = true; S[k] = damp(S[k], G[k], l, dt) } }
    this.look.x = damp(this.look.x, this.look.tx, 3, dt); this.look.y = damp(this.look.y, this.look.ty, 3, dt)
    if (Math.abs(this.off.x - this.off.tx) + Math.abs(this.off.y - this.off.ty) > .5) { busy = true; this.off.x = damp(this.off.x, this.off.tx, 5, dt); this.off.y = damp(this.off.y, this.off.ty, 5, dt) }
    const yaw = this.look.x * .055, pit = S.pitch + this.look.y * .022, cp = Math.cos(pit), fx = Math.sin(yaw), fz = -Math.cos(yaw), Sz = S.z - clamp((S.dist - 58) / 100, 0, 1) * 13
    this.cam.position.set(S.x - fx * cp * S.dist, S.y + Math.sin(pit) * S.dist, Sz - fz * cp * S.dist); this.cam.lookAt(S.x, S.y, Sz)
    this.cam.setViewOffset(this.w, this.h, this.off.x, this.off.y, this.w, this.h); this.cam.updateMatrixWorld(); this.vp.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)
    T.uDist.value = S.dist; T.uCam.value.copy(this.cam.position); T.uRight.value.set(-fz, fx); T.uTilt.value = pit * .55; T.uUnroll.value = this.unroll
    // 昼夜
    const nv = T.uNight.value as THREE.Vector4, ng = this.night
    if (ng.on ? !ng.full : nv.z > -90) { busy = true; ng.t += dt / (ng.on ? 1.9 : 1.25); const R = S.dist * 2.1 + 40; if (this.opt.reduced) ng.t = 1
      if (ng.t >= 1) { nv.z = ng.on ? 5000 : -99; nv.w = 0; ng.full = ng.on } else { const e = ng.on ? ng.t ** 1.7 : (1 - ng.t) ** 1.5; nv.z = -6 + e * R; nv.w = Math.sin(Math.PI * Math.min(1, ng.t * 1.05)) } }
    const fv = T.uFocus.value as THREE.Vector3, fn = this.trace && nodeById.get(this.tourState && this.tourState.i >= 0 ? this.tourState.ids[Math.min(this.tourState.i, this.tourState.ids.length - 1)] : this.trace.id)
    if (fn) { fv.x = damp(fv.x, fn.x, fv.z < .05 ? 99 : 4, dt); fv.y = damp(fv.y, fn.z, fv.z < .05 ? 99 : 4, dt) } fv.z = damp(fv.z, fn ? 1 : 0, 2.5, dt)
    if (this.riverTop) this.riverTop.visible = nv.z > -20
    if (T.uRiver.value < 1 && !this.intro) { T.uRiver.value = Math.min(1, T.uRiver.value + dt * .7); busy = true }
    // 设色、显隐
    let landDirty = false
    for (let i = 0; i < N; i++) {
      const goal = this.demo?.node === i ? this.demo.v : this.mGoal[i], d = goal - this.mNow[i]
      if (Math.abs(d) > .0005 && this.fly && !this.opt.reduced) busy = true          // 镜头到了再落笔
      else if (Math.abs(d) > .0005) { busy = landDirty = true; this.mNow[i] = this.opt.reduced ? goal : this.mNow[i] + Math.sign(d) * Math.min(Math.abs(d), dt * (d > 0 ? .42 : 1.1)); this.wet[i] = Math.min(1, this.wet[i] + dt * 3) } else if (this.wet[i] > 0) { this.wet[i] = Math.max(0, this.wet[i] - dt * .8); busy = true }
      const rg = this.relGoal[i] && now >= this.relAt[i] ? 1 : 0; if (Math.abs(this.rel[i] - rg) > .003) { busy = true; this.rel[i] = this.opt.reduced ? rg : damp(this.rel[i], rg, rg ? 3.2 : 5, dt) } if (this.relGoal[i] && now < this.relAt[i]) busy = true
      const hg = this.hover === i ? 1 : 0; if (Math.abs(this.hot[i] - hg) > .004) { busy = true; this.hot[i] = damp(this.hot[i], hg, 10, dt) }
      const fg = this.threads && !this.threads.has(nodes[i].thread) && !this.trace ? 1 : 0; if (Math.abs(this.fade[i] - fg) > .004) { busy = true; this.fade[i] = damp(this.fade[i], fg, 6, dt) }
      if (now - this.born[i] < 1.2) busy = true
    }
    if (landDirty && (this.landTick = (this.landTick + 1) % 4) === 0) this.paintLand(); if (landDirty) this.landPending = true; else if (this.landPending) { this.landPending = false; this.paintLand() }
    // 江河
    for (let e = 0; e < edges.length; e++) {
      const k = e * 4; if (this.eOn[e]) { if (now >= this.eAt[e] && this.eLit[e] < 1) { this.eLit[e] = Math.min(1, this.eLit[e] + dt / this.eDur[e]); busy = true } else if (this.eLit[e] < 1) busy = true; this.eOut[e] = 1 } else if (this.eOut[e] > 0) { this.eOut[e] = Math.max(0, this.eOut[e] - dt * 2.4); if (!this.eOut[e]) this.eLit[e] = 0; busy = true }
      const hv = this.hover >= 0 && !this.trace && (edges[e].from === nodes[this.hover].id || edges[e].to === nodes[this.hover].id) ? 1 : 0, cur = this.edge[k + 3]
      this.edge[k] = this.eLit[e]; this.edge[k + 1] = this.eDir[e]; this.edge[k + 2] = this.eLum[e] * this.eOut[e]; if (Math.abs(cur - hv) > .004) { busy = true; this.edge[k + 3] = damp(cur, hv, 9, dt) } else this.edge[k + 3] = hv
    }
    if (busy) this.edgeTex.needsUpdate = true
    this.fill(dt); this.emitView(); return busy
  }
  private landTick = 0; private landPending = false

  private fill(dt: number) {
    const tanH = 1 / this.cam.projectionMatrix.elements[0], rx = (this.U.uRight.value as THREE.Vector2).x, rz = (this.U.uRight.value as THREE.Vector2).y, move = this.opt.reduced ? 0 : dt, out = this.order; out.length = 0
    const ox = this.off.x / this.w * 2 * tanH
    const vm = this.cam.matrixWorldInverse.elements
    for (const i of this.insts) {
      if (i.vx) { i.x += i.vx * move; if (i.k === K.Boat) { if (this.landAt(i.x + Math.sign(i.vx) * 1.5, i.z) > .16) { i.vx = -i.vx; i.flip = 1 - i.flip } } else if (i.x > L1) i.x = L0; else if (i.x < L0) i.x = L1 }
      if (i.x > this.unroll) continue
      const vx = vm[0] * i.x + vm[4] * i.y + vm[8] * i.z + vm[12], vz = -(vm[2] * i.x + vm[6] * i.y + vm[10] * i.z + vm[14])
      if (vz < 1.5 || Math.abs(vx - ox * vz) > vz * tanH + i.w * .7) continue
      i.key = i.x * rz - i.z * rx; out.push(i)                 // 沿视线的深度
    }
    out.sort((a, b) => b.key - a.key)
    const P = this.bufs.aPos.array, D = this.bufs.aDim.array, Uv = this.bufs.aUv.array, St = this.bufs.aState.array, M = this.bufs.aMisc.array; let q = 0; const nightish = this.night.on ? 1 : 0
    for (const i of out) {
      const n = i.node, g0 = n >= 0 ? this.growOf(n) : 1, isP = i.k === K.Peak; if (isP && g0 <= 0) continue; let gw = 1, vis = i.a, m = n >= 0 ? this.mNow[n] : 0, h = i.h
      if (isP) { gw = g0; vis = this.rel[n]; h *= 1 - .52 * nightish * (1 - this.rel[n]) * this.nightK }
      else if (i.k === K.Deco || i.k === K.Boat) { gw = clamp(g0, 0, 1.2); vis = this.rel[n]; if (g0 <= 0) continue; }
      else if (i.k === K.Text || i.k === K.Far) vis = this.intro ? (i.k === K.Text && this.w < 700 ? 0 : clamp((this.unroll - i.x) / 9, 0, 1)) : 1
      P[q] = i.x; P[q + 1] = i.y; P[q + 2] = i.z; P[q + 3] = i.w; D[q] = h; D[q + 1] = i.layer; D[q + 2] = i.k; D[q + 3] = i.flip; Uv[q] = i.uv[0]; Uv[q + 1] = i.uv[1]; Uv[q + 2] = i.uv[2]; Uv[q + 3] = i.uv[3]
      St[q] = m; St[q + 1] = gw; St[q + 2] = i.k === K.Cloud || i.k === K.Mist ? 1 : vis; St[q + 3] = isP ? this.hot[n] : 0
      M[q] = i.seed; M[q + 1] = isP || i.k === K.Deco ? this.fade[n] : 0; M[q + 2] = i.k === K.Cloud || i.k === K.Mist ? i.a * (this.intro ? clamp((this.unroll - i.x - i.w * .5) / 8, 0, 1) : 1) : i.k === K.Far ? i.a : isP ? this.lum[n] : .3; M[q + 3] = isP ? this.wet[n] : 0; q += 4
    }
    this.nightK = damp(this.nightK, nightish, 3, dt); this.geo.instanceCount = q / 4; this.stats.insts = q / 4
    for (const k in this.bufs) { const b = this.bufs[k]; b.clearUpdateRanges(); b.addUpdateRange(0, q); b.needsUpdate = true }
  }
  private nightK = 0
  private growOf(i: number) { const t = (this.t - this.born[i]) / .95; if (t <= 0) return 0; if (t >= 1) return 1; const c = 1.55; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2 }

  private stepIntro(dt: number) {
    const I = this.intro!; I.t += dt; const t = I.t, cue = (n: number, at: number) => { if (I.n === n && t >= at) { I.n++; I.cue(n) } }
    // 0–2.4 秒展绢立山；2.4 起通水；4 秒设色；6.6 秒收
    const u = clamp((t - .15) / 2.7, 0, 1), e = 1 - (1 - u) ** 2.1; this.unroll = u >= 1 ? 1e4 : this.unrollFrom + e * (91 - this.unrollFrom)
    this.roller.visible = u < 1; this.roller.position.x = this.unroll + .4; this.roller.rotation.z = -this.unroll / 1.5
    nodes.forEach((n, i) => { if (this.born[i] > 1e8 && n.x < this.unroll - 3) this.born[i] = this.t + .05 })
    cue(0, .5); cue(1, 2.7); cue(2, 4.2)
    if (t > .9) { this.G.x = 15; this.G.dist = this.w < 700 ? 56 : 50; this.G.pitch = 15 * D2R; this.G.y = 4.2 }
    this.U.uRiver.value = clamp((t - 2.5) / 1.4, 0, 1)
    const key = this.w < 700 ? idx.get('pre-jade')! : idx.get('pre-farm')!
    if (t > 2.7) this.hover = key
    if (t > 4.1) this.demo = { node: key, v: 1 }
    if (t > 7.4) { this.hover = -1; this.demo = null; const d = I.done; this.intro = null; this.unroll = 1e4; this.home(17); d() }
  }
  private viewKey = ''
  private emitView() {
    const half = this.S.dist * Math.tan(this.cam.fov / 2 * D2R) * this.w / this.h, x = this.S.x, k = `${x.toFixed(1)}|${half.toFixed(0)}`; if (k === this.viewKey) return; this.viewKey = k
    let e = eras.findIndex(e => x < e.x1); if (e < 0) e = eras.length - 1; this.hooks.onView({ x, half, era: e })
  }

  // ———— 题签 ————
  private makeLabels() {
    nodes.forEach((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = `sh-lab w${n.weight}`; b.tabIndex = -1; b.style.setProperty('--c', THREAD_COLOR[n.thread]); b.innerHTML = '<span></span><i></i>'; b.firstElementChild!.textContent = shortTitle(n.title); b.setAttribute('aria-label', n.title)
      b.addEventListener('click', ev => { ev.stopPropagation(); this.hooks.onPick(n.id) }); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) this.setHover(i) }); b.addEventListener('blur', () => this.setHover(-1))
      this.labels.push(b); this.layer.append(b) })
    this.layer.append(...this.more)
  }
  private more = (['prev', 'next'] as const).map((c, k) => { const b = document.createElement('button'); b.type = 'button'; b.className = `sh-more ${c}`; b.tabIndex = -1; b.addEventListener('click', e => { e.stopPropagation(); if (this.moreAt[k] >= 0) this.flyTo({ x: nodes[this.moreAt[k]].x + (k ? -8 : 8), pitch: this.G.pitch }) }); return b }); private moreAt = [-1, -1]
  /** 画面外还有相关的山时，在左右边上说一声，点了就过去。 */
  private layoutMore() {
    const tr = this.trace, n = [0, 0], best = [-1, -1]; if (tr && !tr.chain && !this.tourState) { const half = this.S.dist * Math.tan(this.cam.fov / 2 * D2R) * this.w / this.h, c = this.S.x + this.off.x / this.w * 2 * half, h2 = half - Math.abs(this.off.x) / this.w * 2 * half; for (const id of tr.gens.keys()) { const x = nodeById.get(id)!.x, k = x < c - h2 - 1 ? 0 : x > c + h2 + 1 ? 1 : -1; if (k >= 0) { n[k]++; if (best[k] < 0 || Math.abs(x - c) < Math.abs(nodes[best[k]].x - c)) best[k] = idx.get(id)! } } }
    this.moreAt = best; this.more.forEach((b, k) => { b.classList.toggle('on', n[k] > 0); b.tabIndex = n[k] ? 0 : -1; if (n[k] && b.dataset.n !== String(n[k])) { b.dataset.n = String(n[k]); b.innerHTML = `${k ? '往后' : '往前'}还有<span>${n[k]}</span>处` } })
  }
  private measureLabels() { this.labels.forEach((b, i) => { const n = nodes[i], fs = (n.weight === 3 ? 19 : n.weight === 2 ? 16.5 : 14.5) * (this.w < 700 ? .92 : 1); this.labBox[i] = { w: fs * 1.45, h: shortTitle(n.title).length * fs * 1.08 + 16 } }) }
  private layoutLabels(dt: number) {
    const e = this.vp.elements, A = this.anchors, tilt = this.U.uTilt.value as number, R = this.U.uRight.value as THREE.Vector2, fx = R.y * Math.sin(tilt), fz = -R.x * Math.sin(tilt), cy = Math.cos(tilt)
    for (let i = 0; i < N; i++) A[i * 4 + 2] = -1
    const vis: Inst[] = []; for (const it of this.order) if (it.k === K.Peak) { const h = it.h * (1 - .52 * (1 - this.rel[it.node]) * this.nightK), i = it.node, tx = (it.top - .5) * it.w, x = it.x + fx * h + R.x * tx, y = cy * h, z = it.z + fz * h + R.y * tx, w = e[3] * x + e[7] * y + e[11] * z + e[15]
      A[i * 4] = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * .5 + .5) * this.w; A[i * 4 + 1] = (.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w * .5) * this.h; A[i * 4 + 2] = w; vis.push(it) }
    this.labT -= dt
    if (this.labT <= 0) {
      this.labT = .16; this.layoutMore(); const tr = this.trace, small = this.w < 700, box: number[][] = [], zone = this.zones.concat(this.more.flatMap((b, k) => b.classList.contains('on') ? [k ? [b.offsetLeft - 6, b.offsetTop - 8, 9999, b.offsetTop + b.offsetHeight + 8] : [-9, b.offsetTop - 8, b.offsetWidth + 6, b.offsetTop + b.offsetHeight + 8]] : [])), cand: { i: number; s: number }[] = []
      if (!this.intro) for (const it of vis) {
        const i = it.node, n = nodes[i], x = A[i * 4], y = A[i * 4 + 1]; if (x < 8 || x > this.w - 8 || y < 30 || y > this.h - 40 || this.growOf(i) < .9) continue
        if (tr) { if (this.rel[i] < .35) continue } else if (this.threads && !this.threads.has(n.thread)) continue
        let s = n.weight * 2 + n.h * .35 + (this.labOn[i] ? 1.6 : 0) - Math.abs(x - this.w / 2) / this.w * 2 - (A[i * 4 + 2] / this.S.dist - .8) * 3.2
        if (tr) s = tr.chain ? 20 + n.weight - Math.abs(x - this.w / 2) / this.w * 9 : 40 - Math.min(5, tr.gens.get(n.id) ?? 0) * 6 + n.weight; if (tr?.id === n.id) s += 100; if (this.hover === i) s += 200
        else if (!tr && this.hit(x, y + 7, i)) s -= 4.5
        if (s > (tr ? 0 : 3.2)) cand.push({ i, s })
      }
      const words = tr ? [] : this.order.filter(o => o.k === K.Text).map(o => { const at = (x: number, y: number) => { const w = e[3] * x + e[7] * y + e[11] * o.z + e[15]; return [((e[0] * x + e[4] * y + e[8] * o.z + e[12]) / w * .5 + .5) * this.w, (.5 - (e[1] * x + e[5] * y + e[9] * o.z + e[13]) / w * .5) * this.h] }; const [x0, y1] = at(o.x - o.w / 2, o.y), [x1, y0] = at(o.x + o.w / 2, o.y + o.h); return [x0, y0, x1, y1] })
      cand.sort((a, b) => b.s - a.s); const next = new Uint8Array(N); let left = tr ? (small ? 12 : 34) : small ? 9 : 24
      for (const { i } of cand) { if (!left) break; const x = A[i * 4], y = A[i * 4 + 1], b = this.labBox[i], r = [x - b.w / 2 - 5, y - b.h - 9, x + b.w / 2 + 5, y + 1]
        if (this.hover !== i && tr?.id !== nodes[i].id && (r[1] < 4 || box.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) || zone.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) || words.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]))) continue
        box.push(r); next[i] = 1; left-- }
      for (let i = 0; i < N; i++) if (next[i] !== this.labOn[i]) { this.labOn[i] = next[i]; this.labels[i].classList.toggle('on', !!next[i]); this.labels[i].tabIndex = next[i] ? 0 : -1 }
    }
    for (let i = 0; i < N; i++) if (this.labOn[i] && A[i * 4 + 2] > 0) this.labels[i].style.transform = `translate3d(${A[i * 4].toFixed(1)}px,${Math.max(A[i * 4 + 1] - 6, this.labBox[i].h + 8).toFixed(1)}px,0) translate(-50%,-100%)`
  }
  /** 界面占住的矩形，题签要避开。 */
  zones: number[][] = []

  // ———— 手 ————
  /** 屏幕点落在哪座山上：由近及远，用透明度图判断，只算画出来的部分。before 给定时只查比它更近的山。 */
  private hit(px: number, py: number, before = -1): Inst | null {
    const e = this.vp.elements, tilt = this.U.uTilt.value as number, R = this.U.uRight.value as THREE.Vector2, f = this.h / 2 / Math.tan(this.cam.fov / 2 * D2R)
    for (let j = this.order.length - 1; j >= 0; j--) { const i = this.order[j]; if (i.k !== K.Peak) continue; if (i.node === before) return null
      const w = e[3] * i.x + e[7] * i.y + e[11] * i.z + e[15], bx = ((e[0] * i.x + e[8] * i.z + e[12]) / w * .5 + .5) * this.w, by = (.5 - (e[1] * i.x + e[9] * i.z + e[13]) / w * .5) * this.h
      const h = i.h * (1 - .52 * (1 - this.rel[i.node]) * this.nightK), x = i.x + R.y * Math.sin(tilt) * h, y = Math.cos(tilt) * h, z = i.z - R.x * Math.sin(tilt) * h, w2 = e[3] * x + e[7] * y + e[11] * z + e[15], ty = (.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w2 * .5) * this.h
      const u = (px - bx) / (i.w * f / w) + .5, v = (by - py) / (by - ty); if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
      if (this.peaks.pieces[i.layer].mask[Math.floor(v * 64) * 64 + Math.floor((i.flip ? 1 - u : u) * 64)] > 120) return i }
    return null
  }
  /** 先看题签再看山。题签自己不接指针，这样从字上起手也能拖动画卷。返回 -1 表示空白。 */
  private under(x: number, y: number) {
    for (let i = 0; i < N; i++) if (this.labOn[i] && this.anchors[i * 4 + 2] > 0) { const b = this.labBox[i], bot = Math.max(this.anchors[i * 4 + 1] - 6, b.h + 8); if (Math.abs(x - this.anchors[i * 4]) < b.w / 2 + 3 && y < bot + 4 && y > bot - b.h) return i }
    const h = this.hit(x, y)?.node ?? -1; return h >= 0 && this.trace && this.rel[h] < .3 ? -1 : h
  }
  private setHover(i: number) { if (i === this.hover || (this.intro && i >= 0)) return; if (this.hover >= 0) this.labels[this.hover].classList.remove('hot'); this.hover = i; if (i >= 0) this.labels[i].classList.add('hot'); this.labT = 0; this.dirty = 5; this.el.style.cursor = i >= 0 ? 'pointer' : ''; this.hooks.onHover(i >= 0 ? nodes[i].id : null) }
  private bind() {
    const s = { signal: this.abort.signal }, el = this.el, at = (e: PointerEvent | WheelEvent) => { const b = el.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }, wpp = () => this.U.uPx.value as number * this.S.dist
    el.addEventListener('pointerdown', e => { if (this.intro) return; this.hooks.onTouch(); el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, at(e)); if (this.ptr.size === 1) this.down = { ...at(e), t: performance.now(), moved: false, pinch: 0, vx: 0 }; else { const [a, b] = [...this.ptr.values()]; this.down.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.down.moved = true } }, s)
    el.addEventListener('pointermove', e => {
      const p = at(e), o = this.ptr.get(e.pointerId)
      if (!o) { if (e.pointerType === 'mouse' && this.ready) { this.look.tx = (p.x / this.w - .5) * 2; this.look.ty = (p.y / this.h - .5) * 2; this.setHover(this.under(p.x, p.y)) } return }
      const dx = p.x - o.x, dy = p.y - o.y; this.ptr.set(e.pointerId, p)
      if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.down.pinch > 0) this.zoom(this.down.pinch / d); this.down.pinch = d; return }
      if (!this.down.moved && Math.hypot(p.x - this.down.x, p.y - this.down.y) < 6) return
      this.down.moved = true; this.setHover(-1); el.style.cursor = 'grabbing'; this.lambda = 18; this.pan(-dx * wpp()); this.G.z = clamp(this.G.z - dy * wpp() * 1.3, -8, 8); this.down.vx = this.down.vx * .6 - dx * wpp() * .4
    }, s)
    const up = (e: PointerEvent) => { if (!this.ptr.delete(e.pointerId)) return; el.style.cursor = ''; if (this.ptr.size) return; this.lambda = 5; if (this.down.moved) { if (!this.opt.reduced) this.pan(clamp(this.down.vx * 9, -24, 24)); return } if (e.type === 'pointerup') { const p = at(e), h = this.under(p.x, p.y); this.hooks.onPick(h >= 0 ? nodes[h].id : null) } }
    el.addEventListener('pointerup', up, s); el.addEventListener('pointercancel', up, s); el.addEventListener('pointerleave', e => { if (!this.ptr.has(e.pointerId)) this.setHover(-1) }, s)
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (this.intro) return; this.hooks.onTouch(); const k = e.deltaMode === 1 ? 18 : 1; this.lambda = 9; this.setHover(-1); if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(clamp(e.deltaY * k, -60, 60) * .009)); else this.pan((e.deltaX + e.deltaY) * k * wpp() * 1.15) }
    el.addEventListener('wheel', wheel, { ...s, passive: false }); this.layer.addEventListener('wheel', wheel, { ...s, passive: false })
    addEventListener('resize', this.resize, s); el.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(this.raf) }, s); el.addEventListener('webglcontextrestored', () => this.hooks.onRestore(), s)
  }
}
function nearestNode(x: number, z: number) { let b = 0, d = 1e9; nodes.forEach((n, i) => { const q = Math.hypot(n.x - x, (n.z - z) * .5); if (q < d) { d = q; b = i } }); return b }
export type { GNode }
export { edgeIdx }

// 水系：425 条依赖在平面上找路。走过的河道更便宜，后来的水自然汇进去，成干流与支流，而不是一团乱线。
import { graph } from '../../lib/data'

const X0 = -8, Z0 = -17, W = Math.ceil(graph.width) + 17, H = 35
export interface River { pts: Float32Array; len: number; crowd: Float32Array }   // pts: x,z,累计长度；crowd: 同一河道里有几股水

export function routeRivers(): River[] {
  const { nodes, edges } = graph, cost = new Float32Array(W * H).fill(1), used = new Uint8Array(W * H)
  const at = (x: number, z: number) => Math.max(0, Math.min(H - 1, Math.round(z - Z0))) * W + Math.max(0, Math.min(W - 1, Math.round(x - X0)))
  let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647
  for (let i = 0; i < cost.length; i++) { const z = Math.floor(i / W); cost[i] += rnd() * 1.1 + (z < 2 || z > H - 3 ? 4 : 0) }
  for (const n of nodes) for (let z = -3; z <= 1; z++) for (let x = -4; x <= 4; x++) {
    const d = Math.hypot(x / (n.r * .95), (z + .8) / 1.7); if (d < 1) cost[at(n.x + x, n.z + z)] += 9 * (1 - d) + 3
  }
  const pos = new Map(nodes.map(n => [n.id, n]))
  const g = new Float32Array(W * H), from = new Int32Array(W * H), stamp = new Int32Array(W * H), heapK = new Float32Array(W * H * 4), heapV = new Int32Array(W * H * 4)
  const order = edges.map((e, i) => ({ i, a: pos.get(e.from)!, b: pos.get(e.to)! })).sort((p, q) => Math.abs(p.a.x - p.b.x) - Math.abs(q.a.x - q.b.x))
  const out: River[] = new Array(edges.length)
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]
  let run = 0
  for (const { i, a, b } of order) {
    run++
    const S = at(a.x, a.z + 1), T = at(b.x, b.z + 1), tx = T % W, tz = Math.floor(T / W)
    let n = 0
    const push = (k: number, v: number) => { let c = n++; while (c > 0) { const p = (c - 1) >> 1; if (heapK[p] <= k) break; heapK[c] = heapK[p]; heapV[c] = heapV[p]; c = p } heapK[c] = k; heapV[c] = v }
    const pop = () => { const v = heapV[0], k = heapK[--n], w = heapV[n]; let c = 0; for (;;) { let m = c * 2 + 1; if (m >= n) break; if (m + 1 < n && heapK[m + 1] < heapK[m]) m++; if (heapK[m] >= k) break; heapK[c] = heapK[m]; heapV[c] = heapV[m]; c = m } heapK[c] = k; heapV[c] = w; return v }
    const h = (c: number) => { const dx = Math.abs(c % W - tx), dz = Math.abs(Math.floor(c / W) - tz); return (Math.max(dx, dz) + .414 * Math.min(dx, dz)) * .5 }
    g[S] = 0; from[S] = -1; stamp[S] = run; push(h(S), S)
    while (n) {
      const c = pop(); if (c === T) break
      const cx = c % W, cz = (c - cx) / W
      for (const [dx, dz, l] of NB) {
        const x = cx + dx, z = cz + dz; if (x < 0 || z < 0 || x >= W || z >= H) continue
        const k = z * W + x, u = used[k], q = g[c] + l * cost[k] * (u ? (u > 3 ? .42 : .55) : 1)
        if (stamp[k] !== run || q < g[k] - 1e-4) { stamp[k] = run; g[k] = q; from[k] = c; push(q + h(k), k) }
      }
    }
    const raw: number[][] = []
    for (let c = T; c >= 0; c = from[c]) { raw.push([X0 + c % W, Z0 + Math.floor(c / W)]); if (used[c] < 255) used[c]++ }
    raw.reverse(); raw[0] = [a.x, a.z + .5]; raw[raw.length - 1] = [b.x, b.z + .5]
    out[i] = smooth(raw, i)
  }
  for (const r of out) for (let i = 0; i < r.crowd.length; i++) r.crowd[i] = used[at(r.pts[i * 3], r.pts[i * 3 + 1])]
  return out
}
/** 去锯齿、加一点各自的偏移和蜿蜒，再按等距重采样。 */
function smooth(p: number[][], seed: number): River {
  const off = ((seed * 7.31) % 1 - .5) * .7
  let q = p.map(([x, z], i) => { const e = Math.min(1, Math.min(i, p.length - 1 - i) / 3); return [x + Math.sin(z * .9 + seed) * .25 * e, z + (off + Math.sin(x * .55) * .55 + Math.sin(x * .21 + 1) * .5) * e] })
  for (let k = 0; k < 2; k++) q = q.map((c, i) => i && i < q.length - 1 ? [(q[i - 1][0] + c[0] * 2 + q[i + 1][0]) / 4, (q[i - 1][1] + c[1] * 2 + q[i + 1][1]) / 4] : c)
  for (let k = 0; k < 2; k++) { const o = [q[0]]; for (let i = 0; i < q.length - 1; i++) { const [a, b] = [q[i], q[i + 1]]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) } o.push(q[q.length - 1]); q = o }
  const cum = [0]; for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]))
  const len = cum[cum.length - 1] || .01, n = Math.max(4, Math.ceil(len / .55)), pts = new Float32Array((n + 1) * 3)
  for (let i = 0, j = 0; i <= n; i++) { const d = len * i / n; while (j < q.length - 2 && cum[j + 1] < d) j++; const t = Math.min(1, (d - cum[j]) / ((cum[j + 1] - cum[j]) || 1)); pts.set([q[j][0] + (q[j + 1][0] - q[j][0]) * t, q[j][1] + (q[j + 1][1] - q[j][1]) * t, d], i * 3) }
  return { pts, len, crowd: new Float32Array(n + 1) }
}

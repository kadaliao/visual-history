import { useStore } from './store'
// 拨弦合成（Karplus–Strong），五声音阶，听感接近古琴散音。只在用户操作后响。
let ctx: AudioContext | null = null
const PENTA = [0, 2, 4, 7, 9]
export function pluck(step = 0, vol = .22, delay = 0) {
  if (!useStore.getState().sound) return
  try {
    ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume()
    const f = 110 * 2 ** ((PENTA[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12), sr = ctx.sampleRate, N = Math.round(sr / f), len = Math.round(sr * 2.2)
    const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0), ring = Float32Array.from({ length: N }, () => Math.random() * 2 - 1)
    for (let i = 1; i < N; i++) ring[i] = (ring[i] + ring[i - 1]) / 2
    for (let i = 0; i < len; i++) { const a = i % N, b = (a + 1) % N; d[i] = ring[a]; ring[a] = (ring[a] + ring[b]) * .4985 }
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.value = vol; s.connect(g).connect(ctx.destination); s.start(ctx.currentTime + delay)
  } catch { /* 没有音频设备时静默 */ }
}
export const chimeRight = () => [5, 7, 9].forEach((s, i) => pluck(s, .2, i * .09))
export const chimeWrong = () => { pluck(1, .2); pluck(0, .16, .13) }
export const chimeDone = () => [0, 2, 4, 5, 7, 9, 10].forEach((s, i) => pluck(s, .2, i * .11))

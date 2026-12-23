// 画材：读入山峰与点景的透明图，缺图时用 canvas 画一套兜底，统一送进 GPU 图集（纹理数组）。
import * as THREE from 'three'
import { img } from '../../lib/data'

export interface Piece { u0: number; v0: number; u1: number; v1: number; aspect: number; top: number; mask: Uint8Array }  // mask 64×64，自下而上，用来做精确点选
export interface Atlas { rt: THREE.WebGLArrayRenderTarget; pieces: Piece[]; real: boolean }
type Src = HTMLImageElement | HTMLCanvasElement

export const PEAK_FILES = Array.from({ length: 10 }, (_, i) => `peaks/p${String(i + 1).padStart(2, '0')}.webp`)
export const DECO_NAMES = ['pine', 'pavilion', 'boat', 'cranes', 'pagoda', 'cloud1', 'cloud2', 'bridge'] as const
export type DecoName = typeof DECO_NAMES[number]

export async function loadImage(path: string): Promise<HTMLImageElement | null> {
  const im = new Image(); im.src = img(path)
  try { await im.decode(); return im.naturalWidth > 8 ? im : null } catch { return null }
}
export const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
export const rng = (seed: number) => { let s = seed * 48271 % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647 }

/** 找出图里真正有内容的范围，去掉四周留空，并留一张小的透明度图。 */
function measure(src: Src): Piece {
  const N = 256, c = canvas(N, N), g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(src, 0, 0, N, N)
  const d = g.getImageData(0, 0, N, N).data
  let x0 = N, x1 = 0, y0 = N, y1 = 0
  for (let y = 0; y < N; y++) { let row = 0; for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3] > 110) { row++; if (x < x0) x0 = x; if (x > x1) x1 = x } if (row > 1) { if (y < y0) y0 = y; if (y > y1) y1 = y } }
  if (x1 <= x0 || y1 <= y0) { x0 = y0 = 0; x1 = y1 = N - 1 }
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(N, x1 + 2); y1 = Math.min(N, y1 + 1)
  const M = 64, mask = new Uint8Array(M * M)
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const sx = Math.min(N - 1, Math.floor(x0 + (x + .5) / M * (x1 - x0))), sy = Math.min(N - 1, Math.floor(y1 - (y + .5) / M * (y1 - y0)))
    mask[y * M + x] = d[(sy * N + sx) * 4 + 3]
  }
  let sx = 0, sn = 0; for (let y = 61; y < 64; y++) for (let x = 0; x < 64; x++) if (mask[y * 64 + x] > 120) { sx += x; sn++ }
  const w = src instanceof HTMLImageElement ? src.naturalWidth : src.width, h = src instanceof HTMLImageElement ? src.naturalHeight : src.height
  return { u0: x0 / N, u1: x1 / N, v0: 1 - y1 / N, v1: 1 - y0 / N, aspect: (x1 - x0) * w / ((y1 - y0) * h), top: sn ? (sx / sn + .5) / 64 : .5, mask }
}

/** 逐层把图画进纹理数组：收掉毛边杂色、把颜色渗到透明区、预乘透明度。 */
export function buildAtlas(r: THREE.WebGLRenderer, srcs: Src[], size: number, real: boolean): Atlas {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, srcs.length, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 })
  rt.texture.mipmapsAutoUpdate = false
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { map: { value: null }, px: { value: 1 } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D map; uniform vec2 px;
      void main(){ vec4 c=texture2D(map,v); float m=c.a, ws=0.; vec3 s=vec3(0.);
        for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 o=vec2(x,y); vec4 t=texture2D(map,v+o*px*1.4); if(abs(o.x)+abs(o.y)<2.5) m=min(m,t.a); float w=pow(t.a,8.)*exp(-dot(o,o)*.25)+1e-6; s+=t.rgb*w; ws+=w; }
        vec3 col=mix(s/ws,c.rgb,smoothstep(.85,1.,m)); float a=smoothstep(.3,.92,mix(c.a,m,.55));
        gl_FragColor=vec4(col*a,a); }`,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), cam = new THREE.Camera()
  const pieces = srcs.map((s, i) => {
    const t = new THREE.Texture(s); t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true
    mat.uniforms.map.value = t; mat.uniforms.px.value = new THREE.Vector2(1 / size, 1 / size)
    if (i === srcs.length - 1) rt.texture.mipmapsAutoUpdate = true
    r.setRenderTarget(rt, i); r.render(quad, cam); t.dispose()
    return measure(s)
  })
  r.setRenderTarget(null); mat.dispose(); quad.geometry.dispose()
  return { rt, pieces, real }
}

export function texFrom(src: Src, repeat = true) {
  const t = new THREE.Texture(src); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t
}

/** 兜底的青绿山：几道山脊由远及近叠上去，石青石绿相间，山脚赭石，脊线勾金。 */
export function paintPeak(seed: number, S = 768): HTMLCanvasElement {
  const c = canvas(S, S), g = c.getContext('2d')!, R = rng(seed * 97 + 13)
  const ridges = 7, peakX = .42 + R() * .16
  for (let k = 0; k < ridges; k++) {
    const t = k / (ridges - 1), cx = k === 0 ? peakX : .5 + (R() - .5) * .52 * (1 - t * .3), top = .05 + t * .66 + R() * .05, wid = .17 + t * .2 + R() * .06
    const pts: [number, number][] = [], ph = R() * 9, f1 = 5 + R() * 4
    for (let i = 0; i <= 90; i++) {
      const x = i / 90, d = Math.abs(x - cx) / wid, bell = Math.exp(-(d ** 1.7) * .9)
      const rough = (Math.sin(x * f1 * 6 + ph) * .012 + Math.sin(x * f1 * 17 + ph * 3) * .007 + Math.sin(x * 97 + ph) * .003) * (1 + bell)
      const env = Math.min(1, Math.min(x, 1 - x) / .16)           // 两侧收住
      pts.push([x * S, S * (.965 - ((.965 - top) * bell + .02) * env ** .7 + rough * env)])
    }
    const path = () => { g.beginPath(); g.moveTo(pts[0][0], S * .97); pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(S, S * .97); g.closePath() }
    const blue = (k + seed) % 2 === 0, gr = g.createLinearGradient(0, top * S, 0, S * .97)
    gr.addColorStop(0, blue ? '#1c4d8f' : '#2f8a72'); gr.addColorStop(.35, blue ? '#2c6b93' : '#5ca587'); gr.addColorStop(.72, '#a59a62'); gr.addColorStop(1, '#b77b42')
    path(); g.fillStyle = gr; g.fill(); g.save(); path(); g.clip()
    for (let i = 0; i < 150; i++) {                                  // 披麻皴
      const p = pts[Math.floor(R() * 90)], L = S * (.05 + R() * .16), dir = Math.sign(p[0] / S - cx) || 1
      g.strokeStyle = `rgba(22,38,52,${.05 + R() * .14})`; g.lineWidth = .6 + R() * 1.6; g.beginPath(); g.moveTo(p[0], p[1] + 2)
      g.quadraticCurveTo(p[0] + dir * L * .2, p[1] + L * .5, p[0] + dir * L * (.3 + R() * .3), p[1] + L); g.stroke()
    }
    g.restore(); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))
    g.strokeStyle = 'rgba(232,196,108,.95)'; g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke()
  }
  return c
}

/** 兜底绢纹：经纬线加不匀的旧色。 */
export function paintSilk(S = 512): HTMLCanvasElement {
  const c = canvas(S, S), g = c.getContext('2d')!, R = rng(5)
  g.fillStyle = '#d8c49a'; g.fillRect(0, 0, S, S)
  const im = g.getImageData(0, 0, S, S), d = im.data
  const wa = Float32Array.from({ length: S / 2 }, () => R()), we = Float32Array.from({ length: S / 2 }, () => R())
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = ((x & 1) ? 5 : -5) * (.4 + wa[x >> 1]) + ((y & 1) ? 6 : -6) * (.4 + we[y >> 1]) + (wa[x >> 1] - .5) * 9 + (we[y >> 1] - .5) * 10 + (R() - .5) * 9, i = (y * S + x) * 4
    d[i] += k; d[i + 1] += k; d[i + 2] += k * .9
  }
  g.putImageData(im, 0, 0); return c
}

/** 可平铺的噪声：r 低频云状，g 中频，b 细颗粒，a 另一组低频。 */
export function noiseTexture(S = 256) {
  const R = rng(77), out = new Uint8Array(S * S * 4)
  const layer = (cells: number) => { const g = Float32Array.from({ length: cells * cells }, () => R()); return (x: number, y: number) => {
    const fx = x / S * cells, fy = y / S * cells, ix = Math.floor(fx), iy = Math.floor(fy), s = (t: number) => t * t * (3 - 2 * t), tx = s(fx - ix), ty = s(fy - iy)
    const a = (i: number, j: number) => g[((iy + j) % cells) * cells + (ix + i) % cells]
    return (a(0, 0) * (1 - tx) + a(1, 0) * tx) * (1 - ty) + (a(0, 1) * (1 - tx) + a(1, 1) * tx) * ty } }
  const sets = [[4, 8, 16, 32], [16, 32, 64, 128], [128, 256], [3, 6, 12, 24]].map(cs => cs.map(layer))
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) sets.forEach((ls, ch) => { let v = 0, w = 0, a = 1; for (const l of ls) { v += l(x, y) * a; w += a; a *= .5 } out[(y * S + x) * 4 + ch] = Math.max(0, Math.min(255, ((v / w - .5) * 1.5 + .5) * 255)) })
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  return t
}

/** 网巾水：古画里画水的鱼鳞细纹，可平铺。 */
export function paintWater(S = 512) {
  const c = canvas(S, S), g = c.getContext('2d')!, R = rng(31)
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineCap = 'round'
  const rows = 26, cols = 9, cw = S / cols, rh = S / rows
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const x = (k + (r % 2) * .5) * cw + (R() - .5) * 9, y = r * rh + (R() - .5) * 4, h = rh * (.7 + R() * .5), a = .35 + R() * .6
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (x + ox > S + cw || x + ox < -cw * 1.5 || y + oy > S + rh || y + oy < -rh) continue
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x + ox - cw * .52, y + oy + h * .4)
      g.bezierCurveTo(x + ox - cw * .3, y + oy + h * .5, x + ox - cw * .16, y + oy - h * .55, x + ox, y + oy - h * .5)
      g.bezierCurveTo(x + ox + cw * .16, y + oy - h * .55, x + ox + cw * .3, y + oy + h * .5, x + ox + cw * .52, y + oy + h * .4); g.stroke()
    }
  }
  return texFrom(c)
}

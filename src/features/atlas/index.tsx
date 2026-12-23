import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { eraById, graph, loadContent, nodeById, THREAD_COLOR } from '../../lib/data'
import { href, useRoute } from '../../lib/router'
import { pluck } from '../../lib/sound'
import type { EraContent, GNode, Place } from '../../lib/types'
import { useMastery } from '../../ui/useMastery'
import { CAPITALS, type Capital } from './data/capitals'
import { ALSO, POLITIES } from './data/polities'
import { ROUTES } from './data/routes'
import { PROJ, type P2 } from './geo'
import { buildTrack, kmBetween, MapView, type Track } from './mapview'
import { erasAt, fmtRange, fmtY, fmtYr, pToYear, SEGS, THIS_YEAR, yearToP } from './time'
import './atlas.css'

interface Site { key: string; lon: number; lat: number; name: string; modern?: string; items: { node: GNode; place: Place }[]; caps: Capital[]; hot: boolean; rank: number }
type Sel = { kind: 'node'; id: string } | { kind: 'site'; key: string } | null
const WINDOW = .014
const isNow = (n: GNode, p: number) => yearToP(n.start) <= p + WINDOW && yearToP(n.end) >= p - WINDOW
const narrow = () => innerWidth <= 760

export default function Atlas() {
  const q = useRoute().query.get('node'), mastery = useMastery()
  const start = q && nodeById.get(q) || null
  const [year, setYear] = useState(start ? start.start : -138)
  const [playing, setPlaying] = useState(false)
  const [contents, setContents] = useState<Record<string, EraContent | null>>({})
  const [sel, setSel] = useState<Sel>(start ? { kind: 'node', id: start.id } : null)
  const [routeId, setRouteId] = useState<string | null>(null), [stop, setStop] = useState(-1), [going, setGoing] = useState(false)
  const [sheet, setSheet] = useState(false), [menu, setMenu] = useState(false), [grid, setGrid] = useState(1000)
  const host = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null)
  const map = useRef<MapView | null>(null), marks = useRef(new Map<string, HTMLButtonElement>()), want = useRef<string | null>(start?.id ?? null)
  const route = ROUTES.find(r => r.id === routeId) ?? null, track = useMemo(() => route && buildTrack(route), [route])
  const p = yearToP(year), eras = useMemo(() => erasAt(year), [year]), eraKey = eras.join()

  useEffect(() => { for (const e of [...eraKey.split(','), ...(sel?.kind === 'node' ? [nodeById.get(sel.id)!.era] : [])]) if (!(e in contents)) void loadContent(e).catch(() => null).then(c => setContents(s => e in s ? s : { ...s, [e]: c })) }, [eraKey, sel, contents])

  const nodes = useMemo(() => graph.nodes.filter(n => eraKey.split(',').includes(n.era)), [eraKey])
  const now = useMemo(() => nodes.filter(n => isNow(n, p)).sort((a, b) => b.weight - a.weight || Math.abs(a.start - year) - Math.abs(b.start - year)), [nodes, p, year])
  const caps = useMemo(() => CAPITALS.filter(c => year >= c.from && year <= c.to), [year])

  const sites = useMemo<Site[]>(() => {
    if (route) return []
    const out: Site[] = [], at = (lon: number, lat: number, make: () => Site) => { let s = out.find(o => Math.abs(o.lon - lon) < .28 && Math.abs(o.lat - lat) < .24); if (!s) out.push(s = make()); return s }
    const focus = sel?.kind === 'node' ? sel.id : null
    for (const c of caps) at(c.lon, c.lat, () => ({ key: `c${c.lon},${c.lat}`, lon: c.lon, lat: c.lat, name: c.name, modern: c.modern, items: [], caps: [], hot: !focus, rank: c.minor ? 40 : 90 })).caps.push(c)
    const list = focus && !nodes.some(n => n.id === focus) ? [...nodes, nodeById.get(focus)!] : nodes
    for (const n of [...list].sort((a, b) => +(b.id === focus) - +(a.id === focus) || +isNow(b, p) - +isNow(a, p) || b.weight - a.weight)) for (const pl of contents[n.era]?.nodes?.[n.id]?.places ?? []) {
      if (!Number.isFinite(pl.lon) || !Number.isFinite(pl.lat)) continue
      const hot = focus ? n.id === focus : isNow(n, p), s = at(pl.lon, pl.lat, () => ({ key: `p${pl.lon.toFixed(1)},${pl.lat.toFixed(1)}`, lon: pl.lon, lat: pl.lat, name: pl.name, modern: pl.modern, items: [], caps: [], hot, rank: 0 }))
      s.items.push({ node: n, place: pl }); s.hot ||= hot; s.rank = Math.max(s.rank, n.id === focus ? 100 : hot ? 20 + n.weight * 10 : n.weight)
    }
    return out.sort((a, b) => b.rank - a.rank)
  }, [nodes, contents, caps, p, sel, route])
  const pins = useMemo(() => { if (!route || !track) return null; const l = track.stops.map((s, i) => ({ ...route.stops[s.stop], key: `r${i}`, i })); return l.filter((s, i) => { const same = l.filter(o => o.lon === s.lon && o.lat === s.lat); return i === (same.find(o => o.i === stop) ?? same[0]).i }) }, [route, track, stop])

  // ——— 底图引擎
  const place = useCallback(() => {
    const m = map.current; if (!m) return
    const small = narrow(), taken: number[][] = small ? [[0, 0, m.W, 64]] : [[0, 0, 226, 680]], pr = document.querySelector<HTMLElement>('.atlas-panel'), hit = (b: number[]) => taken.some(o => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1])
    if (pr?.offsetHeight) taken.push([pr.offsetLeft, pr.offsetTop, pr.offsetLeft + pr.offsetWidth, pr.offsetTop + pr.offsetHeight])
    const els = [...marks.current.values()].map(el => ({ el, r: +el.dataset.rank! })).sort((a, b) => b.r - a.r)
    const pos = els.map(({ el }) => { const [x, y] = m.px(+el.dataset.lon!, +el.dataset.lat!); el.style.transform = `translate(${x}px,${y}px)`; el.style.visibility = x < -60 || x > m.W + 60 || y < -40 || y > m.H + 40 ? 'hidden' : ''; if (el.dataset.quiet !== '1') taken.push([x - 7, y - 7, x + 7, y + 7]); return [x, y] })
    els.forEach(({ el }, i) => {
      if (el.dataset.quiet === '1') { el.dataset.side = 'none'; return }
      const [x, y] = pos[i], w = +el.dataset.w! + 6, h = 11; let side = 'none'
      for (const [s, b] of [['r', [x + 8, y - h, x + 10 + w, y + h]], ['l', [x - 10 - w, y - h, x - 8, y + h]], ['b', [x - w / 2, y + 8, x + w / 2, y + 28]], ['t', [x - w / 2, y - 28, x + w / 2, y - 8]]] as [string, number[]][]) if (b[0] > 0 && b[2] < m.W && !hit(b)) { taken.push(b); side = s; break }
      if (side === 'none' && +el.dataset.rank! >= 100) side = 'r'
      el.dataset.side = side
    })
  }, [])
  useEffect(() => {
    const m = map.current = new MapView(host.current!, base.current!, over.current!)
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__atlas = m
    m.pad = narrow() ? { l: 16, t: 104, r: 16, b: 120 } : { l: 236, t: 24, r: 380, b: 124 }
    m.onFrame = place; m.onGrid = setGrid; m.fly(m.home(), 0)
    return () => { m.destroy(); map.current = null }
  }, [place])
  useEffect(() => { map.current?.setYear(year) }, [year])
  useLayoutEffect(place, [sites, pins, stop, place])

  const flyNode = useCallback((id: string, c: EraContent | null | undefined) => { const m = map.current, pl = c?.nodes?.[id]?.places?.filter(x => Number.isFinite(x.lon)); if (!m || !pl?.length) return; const pts = pl.map(x => [x.lon, x.lat] as P2), far = pts.some(([a, b]) => a < 70 || b < 12); m.pad.b = narrow() ? 330 : 124; m.fly(m.viewFor(pts, far ? PROJ.west : PROJ.china, pts.length > 1 ? .5 : .32)) }, [])
  useEffect(() => { const id = want.current; if (!id) return; const e = nodeById.get(id)!.era; if (e in contents) { want.current = null; flyNode(id, contents[e]) } }, [contents, sel, flyNode])
  const pickNode = useCallback((id: string) => { const n = nodeById.get(id); if (!n) return; setRouteId(null); setPlaying(false); setYear(y => y >= n.start && y <= n.end ? y : n.start); want.current = id; setSel({ kind: 'node', id }); setSheet(true); setContents(c => ({ ...c })) }, [])
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; if (start) setSheet(true); return } if (q) pickNode(q) }, [q, pickNode]) // eslint-disable-line

  // 小屏装不下整条路线时，镜头跟着走到的那一站
  useEffect(() => { const m = map.current; if (!m || !route || !track || stop < 1) return; const s = route.stops[track.stops[stop].stop], [x, y] = m.px(s.lon, s.lat), { l, t, r, b } = m.pad; if (x < l + 20 || x > m.W - r - 20 || y < t + 10 || y > m.H - b - 10) m.fly(m.viewFor([[s.lon, s.lat]], PROJ[route.proj ?? 'china'], m.view.k), 900) }, [stop, route, track])
  // 路线走到有确切年份的一站，时间跟着走
  useEffect(() => { if (!route || !track || stop < 0 || route.id === 'silk' || route.id === 'tea') return; const m = /(前)?(\d{3,4})年?/.exec(track.stops[stop] ? route.stops[track.stops[stop].stop].when ?? '' : ''); if (m) { const y = +m[2] * (m[1] ? -1 : 1); if (y >= route.from && y <= route.to) setYear(y) } }, [stop, route, track])

  // ——— 时间播放
  const yr = useRef(year); yr.current = year
  const live = useRef({ stop: -1, wait: 0 })
  useEffect(() => {
    const m = map.current; if (!m) return
    if (playing) { let pp = yearToP(yr.current), acc = 0; if (pp >= .999) pp = 0; m.onTick = dt => { pp += dt / 80000; acc += dt; if (pp >= 1) { setYear(THIS_YEAR); setPlaying(false); return false } if (acc > 60) { acc = 0; setYear(pToYear(pp)) } return true }; m.kick() }
    else if (going && track) {
      const pace = Math.max(track.km / 16000, .09)   // 公里每毫秒
      m.onTick = dt => {
        const l = live.current; if (l.wait > 0) { l.wait -= dt; return true }
        const s = track.segs[m.head.seg], n = s.geo.length - 1, next = track.stops[l.stop + 1]; let left = pace * dt
        while (left > 0) {
          if (next && next.seg === m.head.seg && m.head.i >= next.i) break
          if (m.head.i >= n) { if (m.head.seg >= track.segs.length - 1) { setGoing(false); m.touchFx(); return false } m.head = { seg: m.head.seg + 1, i: 0 }; break }
          const i = Math.floor(m.head.i), L = Math.max(.1, kmBetween(s.geo[i], s.geo[i + 1])), lim = next && next.seg === m.head.seg ? next.i : n, step = Math.min(left / L, i + 1 - m.head.i, lim - m.head.i); m.head.i += step; left -= Math.max(step * L, .01)
        }
        if (next && next.seg === m.head.seg && m.head.i >= next.i) { l.stop++; l.wait = 3000; setStop(l.stop); pluck(2 + l.stop % 8, .1) }
        m.touchFx(); return true
      }; m.kick()
    } else m.onTick = null
    return () => { m.onTick = null }
  }, [playing, going, track])

  const goStop = useCallback((t: Track, i: number) => { const m = map.current!, s = t.stops[i]; live.current = { stop: i, wait: 3000 }; m.head = { seg: s.seg, i: s.i }; setStop(i); m.touchFx() }, [])
  const openRoute = (id: string) => {
    const r = ROUTES.find(x => x.id === id)!, t = buildTrack(r), m = map.current!
    setMenu(false); setSel(null); setPlaying(false); setRouteId(id); setSheet(true); setYear(id === 'changzheng' ? 1935 : r.from)
    m.route = r; m.track = t; m.pad.b = narrow() ? 330 : 124; goStop(t, 0); m.fly(m.viewFor(t.segs.flatMap(s => s.geo), PROJ[r.proj ?? 'china'], .75), 1500); setGoing(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  }
  const closeRoute = () => { const m = map.current!; setRouteId(null); setGoing(false); setStop(-1); setSheet(false); m.route = m.track = null; m.pad.b = narrow() ? 120 : 124; m.fly(m.home()) }
  useEffect(() => { if (!routeId) { const m = map.current; if (m?.track) { m.route = m.track = null; m.touchFx() } } }, [routeId])
  const scrub = (v: number) => { setPlaying(false); if (route) closeRoute(); if (sel?.kind === 'node') setSel(null); setYear(v) }

  const selNode = sel?.kind === 'node' ? nodeById.get(sel.id)! : null, selSite = sel?.kind === 'site' ? sites.find(s => s.key === sel.key) ?? null : null
  const seg = SEGS.find(s => p >= s.p0 && p < s.p1) ?? SEGS[SEGS.length - 1], rule = [...new Set([...POLITIES.filter(x => year >= x.from && year < x.to).sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0)).map(x => x.name), ...ALSO.filter(x => year >= x[1] && year < x[2]).map(x => x[0])])]
  const close = () => { setSel(null); setSheet(false) }
  const ref = (key: string) => (el: HTMLButtonElement | null) => { if (el) marks.current.set(key, el); else marks.current.delete(key) }

  return <section className="atlas" aria-label="舆图">
    <div className="atlas-map" ref={host} tabIndex={0} role="application" aria-label="古地图。方向键平移，加减号缩放，0 回到全图。">
      <canvas ref={base} /><canvas ref={over} />
      <div className={`atlas-marks${selNode ? ' focus' : ''}`}>
        {sites.map(s => { const cap = s.caps[0], main = cap && !cap.minor, name = selNode && s.items[0]?.node.id === selNode.id ? s.items[0].place.name : cap ? cap.name : s.name
          return <button key={s.key} ref={ref(s.key)} className={`mk ${cap ? main ? 'cap' : 'cap minor' : ''} ${s.hot ? 'hot' : ''} ${selSite === s ? 'on' : ''}`} data-lon={s.lon} data-lat={s.lat} data-rank={selSite === s ? 200 : s.rank} data-quiet={s.hot || cap ? 0 : 1} data-w={name.length * (main ? 18 : 14)} aria-label={`${name}${cap ? `，${cap.who}都城` : ''}`} title={cap ? `${cap.name}：${cap.who}` : s.name} style={{ zIndex: Math.round(s.rank) }} onClick={() => { setSel({ kind: 'site', key: s.key }); setSheet(true) }}><i /><span>{name}</span></button> })}
        {pins?.map(s => <button key={s.key} ref={ref(s.key)} className={`mk stop ${s.i <= stop ? 'past' : ''} ${s.i === stop ? 'on' : ''}`} data-lon={s.lon} data-lat={s.lat} data-rank={s.i === stop ? 200 : s.i < stop ? 60 : 30} data-quiet={0} data-w={s.name.length * (s.i === stop ? 18 : 14)} onClick={() => { setGoing(false); goStop(track!, s.i) }}><i /><span>{s.name}</span></button>)}
      </div>
    </div>

    <header className="atlas-head">
      <h1><span className="sr-only">舆图，</span>{fmtYr(year)}</h1>
      <p>{rule.length && year > -2070 ? rule.slice(0, 6).join('、') + (rule.length > 6 ? '等' : '') : eraById.get(seg.id)!.name}</p>
      <button className="atlas-menu-btn" aria-expanded={menu} onClick={() => setMenu(!menu)}>路线</button>
      <nav className={`atlas-routes${menu ? ' open' : ''}`} aria-label="历史路线">
        <h2>会走的路线</h2>
        {ROUTES.map(r => <button key={r.id} aria-pressed={r.id === routeId} className={year >= r.from && year <= r.to ? 'live' : ''} onClick={() => r.id === routeId ? closeRoute() : openRoute(r.id)}><b>{r.title}</b><small>{r.years}</small></button>)}
      </nav>
    </header>

    <aside className={`atlas-panel${sheet || sel || route ? ' open' : ''}${route ? ' is-route' : ''}`} aria-live="polite">
      {route && track ? <RoutePanel r={route} t={track} stop={stop} going={going} onGo={() => { if (stop >= track.stops.length - 1 && !going) goStop(track, 0); setGoing(!going) }} onStop={i => { goStop(track, i); setGoing(i === track.stops.length - 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) /* 最后一站之后还有路，让它走完 */ }} onClose={closeRoute} />
        : selNode ? <><Head title={selNode.title} sub={fmtRange(selNode.start, selNode.end)} onClose={close} /><NodeBody n={selNode} c={selNode.era in contents ? contents[selNode.era] : undefined} onFly={pl => { const m = map.current!; m.fly({ ...m.view, lon: pl.lon, lat: pl.lat, k: Math.max(m.view.k, .5) }) }} /></>
        : selSite ? <><Head title={selSite.caps[0]?.name ?? selSite.name} sub={selSite.modern && selSite.modern !== selSite.name ? `今${selSite.modern.replace(/^今/, '')}` : undefined} onClose={close} />
          {selSite.caps.map((c, i) => <p key={i} className="atlas-cap"><b>{c.who}{c.who.endsWith('都') ? '' : '都城'}</b>，{fmtRange(c.from, c.to)}。{c.note}</p>)}
          <ul className="atlas-notes">{selSite.items.map(({ node: n, place: pl }, i) => <li key={i}><button onClick={() => pickNode(n.id)} style={{ '--c': THREAD_COLOR[n.thread] } as React.CSSProperties} className={mastery[n.id] > 0 ? 'learnt' : ''}>{n.title}</button>{pl.note && <p>{pl.name !== selSite.name && <b>{pl.name}：</b>}{pl.note}</p>}</li>)}</ul>
          {!selSite.items.length && <p className="atlas-dim">这一段没有别的知识点落在这里。拨动时间，看看它换了哪些主人。</p>}</>
        : <><div className="atlas-panel-top"><h2>{eraById.get(seg.id)!.name}</h2><button className="x only-m" onClick={() => setSheet(false)} aria-label="收起">收起</button></div><p className="atlas-dim">{eraById.get(seg.id)!.tagline}。</p>
          <ul className="atlas-now">{now.slice(0, 9).map(n => <li key={n.id}><button onClick={() => pickNode(n.id)} style={{ '--c': THREAD_COLOR[n.thread] } as React.CSSProperties} className={mastery[n.id] > 0 ? 'learnt' : ''}><b>{n.title}</b><small>{fmtRange(n.start, n.end)}</small></button></li>)}</ul>
          {!now.length && <p className="atlas-dim">这几年没有收录知识点。往前或往后拨一点。</p>}</>}
    </aside>
    {!sheet && !sel && !route && <button className="atlas-sheet-btn" onClick={() => setSheet(true)}>这一年前后有 {now.length} 个知识点</button>}

    <div className="atlas-zoom"><button aria-label="放大" onClick={() => map.current?.zoomBy(1.5)}>＋</button><button aria-label="缩小" onClick={() => map.current?.zoomBy(1 / 1.5)}>－</button><button aria-label="回到全图" onClick={() => { const m = map.current; m?.fly(route && track ? m.viewFor(track.segs.flatMap(s => s.geo), PROJ[route.proj ?? 'china'], .75) : m.home()) }}>全</button></div>
    <p className="atlas-legal">本图只示意自然地理与地点，不表示疆界。海岸与湖泊取今貌，黄河下游随年代改道。计里画方，每方折地{grid >= 1000 ? `${'一二〇〇五'[grid / 1000 - 1]}千` : `${'一二〇〇五'[grid / 100 - 1]}百`}里。<span>底图数据：Natural Earth。</span></p>
    <Slider year={year} onYear={scrub} playing={playing} onPlay={() => { if (route) closeRoute(); setSel(null); setPlaying(!playing) }} range={route ? [route.from, route.to] : null} />
  </section>
}

const Head = ({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) => <div className="atlas-panel-top"><div><h2>{title}</h2>{sub && <small>{sub}</small>}</div><button className="x" onClick={onClose}>收起</button></div>

function NodeBody({ n, c, onFly }: { n: GNode; c: EraContent | null | undefined; onFly: (p: Place) => void }) {
  const d = c?.nodes?.[n.id], gist = d?.gist || n.gist
  return <>{gist && <p>{gist}</p>}
    {d?.places?.length ? <ul className="atlas-places">{d.places.map((x, i) => <li key={i}><button onClick={() => onFly(x)}><b>{x.name}</b>{x.modern && x.modern !== x.name && <small>今{x.modern.replace(/^今/, '')}</small>}</button>{x.note && <p>{x.note}</p>}</li>)}</ul>
      : <p className="atlas-dim">{c === undefined ? '正在取地点。' : !d ? '讲解还没写完，地点稍后会标到图上。' : '这个知识点没有标出具体地点，图上先看看当时的都城和江河。'}</p>}
    <div className="atlas-acts"><a className="btn" href={href('node/' + n.id)}>读讲解</a><a className="btn ghost" href={href('?focus=' + n.id)}>溯源</a></div></>
}

function RoutePanel({ r, t, stop, going, onGo, onStop, onClose }: { r: typeof ROUTES[number]; t: Track; stop: number; going: boolean; onGo: () => void; onStop: (i: number) => void; onClose: () => void }) {
  const list = useRef<HTMLOListElement>(null), n = t.stops.length
  useEffect(() => { const ol = list.current, li = ol?.children[stop] as HTMLElement | undefined; if (ol && li) ol.scrollTo({ top: li.offsetTop - ol.offsetTop - 26, behavior: 'smooth' }) }, [stop])
  const legOf = (i: number) => r.legs[t.segs[t.stops[i].seg].leg].name
  return <><Head title={r.title} sub={r.years} onClose={onClose} /><p className="atlas-lead">{r.lead}</p>
    <div className="atlas-play"><button className="btn" onClick={onGo}>{going ? '停一停' : stop >= n - 1 ? '重走一遍' : '往前走'}</button><button onClick={() => onStop(Math.max(0, stop - 1))} disabled={stop <= 0}>上一站</button><button onClick={() => onStop(Math.min(n - 1, stop + 1))} disabled={stop >= n - 1}>下一站</button></div>
    <ol className="atlas-stops" ref={list}>{t.stops.map((s, i) => { const x = r.stops[s.stop]; return <li key={i} className={i === stop ? 'on' : i < stop ? 'past' : ''}>{r.legs.length > 1 && (i === 0 || legOf(i) !== legOf(i - 1)) && <em>{legOf(i)}</em>}<button onClick={() => onStop(i)} aria-current={i === stop ? 'step' : undefined}><b>{x.name}</b><small>{x.when}</small></button>{i === stop && <p>{x.modern && <span>今{x.modern}。</span>}{x.text}</p>}</li> })}</ol>
    <p className="atlas-dim">图上连线合计约 {(Math.round(t.km / 100) * 100).toLocaleString('zh-CN')} 公里。{r.note}</p>
    <a className="atlas-more" href={href('node/' + r.node)}>读讲解：{nodeById.get(r.node)?.title}</a></>
}

const TICKS = graph.nodes.map(n => ({ x: yearToP(n.start), w: n.weight }))
function Slider({ year, onYear, playing, onPlay, range }: { year: number; onYear: (y: number) => void; playing: boolean; onPlay: () => void; range: [number, number] | null }) {
  const bar = useRef<HTMLDivElement>(null), p = yearToP(year), seg = SEGS.findIndex(s => p >= s.p0 && p < s.p1), drag = useRef(false)
  const at = (e: React.PointerEvent) => { const r = bar.current!.getBoundingClientRect(); onYear(pToYear(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)))) }
  const key = (e: React.KeyboardEvent) => {
    const i = seg < 0 ? SEGS.length - 1 : seg, step = (d: number) => { const y = pToYear(p + d * .002); return y === year ? pToYear(yearToP(year + d === 0 ? d : year + d)) : y }
    const m: Record<string, number> = { ArrowRight: step(1), ArrowUp: step(1), ArrowLeft: step(-1), ArrowDown: step(-1), PageUp: pToYear(SEGS[Math.min(SEGS.length - 1, i + 1)].p0 + 1e-6), PageDown: pToYear(SEGS[Math.max(0, p - SEGS[i].p0 < .004 ? i - 1 : i)].p0 + 1e-6), Home: -1700000, End: THIS_YEAR }
    if (e.key in m) { e.preventDefault(); onYear(Math.min(THIS_YEAR, m[e.key])) } else if (e.key === ' ') { e.preventDefault(); onPlay() }
  }
  return <div className="atlas-time">
    <button className="atlas-run" onClick={onPlay}>{playing ? '停' : '走'}<span className="sr-only">{playing ? '，停止播放时间' : '，让时间自己往前走'}</span></button>
    <div className="atlas-bar" ref={bar} role="slider" tabIndex={0} aria-label="年代" aria-valuemin={-1700000} aria-valuemax={THIS_YEAR} aria-valuenow={year} aria-valuetext={fmtYr(year)} onKeyDown={key}
      onPointerDown={e => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e) }} onPointerMove={e => drag.current && at(e)} onPointerUp={() => { drag.current = false }} onPointerCancel={() => { drag.current = false }}>
      <svg preserveAspectRatio="none" viewBox="0 0 1000 24" aria-hidden="true">{TICKS.map((t, i) => <line key={i} x1={t.x * 1000} x2={t.x * 1000} y1={24} y2={24 - t.w * 6.5} />)}</svg>
      {range && <i className="rng" style={{ left: `${yearToP(range[0]) * 100}%`, right: `${(1 - yearToP(range[1])) * 100}%` }} />}
      {SEGS.map((s, i) => <span key={s.id} className={i === seg ? 'on' : ''} style={{ left: `${s.p0 * 100}%`, width: `${(s.p1 - s.p0) * 100}%` }}><b>{s.short}</b></span>)}
      <u style={{ left: `${p * 100}%` }}><b className={p > .86 ? 'end' : p < .05 ? 'start' : ''}>{fmtY(year)}</b></u>
    </div>
  </div>
}

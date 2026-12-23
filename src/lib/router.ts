import { useSyncExternalStore } from 'react'
/** 哈希路由。#/node/st-anshi → { page:'node', arg:'st-anshi', query } */
export interface Route { page: string; arg: string; query: URLSearchParams }
const parse = (): Route => { const [p, q] = location.hash.replace(/^#\/?/, '').split('?'); const [page = '', arg = ''] = p.split('/'); return { page, arg: decodeURIComponent(arg), query: new URLSearchParams(q) } }
let cur = parse(); const subs = new Set<() => void>()
addEventListener('hashchange', () => { cur = parse(); subs.forEach(f => f()) })
export const useRoute = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => cur)
export const go = (path: string) => { location.hash = '#/' + path }
export const href = (path: string) => '#/' + path

// 解析 data/outline.txt，供编译与校验共用
import { readFileSync } from 'node:fs'
export const ROOT = new URL('..', import.meta.url).pathname
export const THREADS = {
  gov: '政制', war: '兵事', link: '交流', eco: '经济', tech: '科技', idea: '思想',
}
export function parseOutline() {
  const eras = [], nodes = []
  for (const raw of readFileSync(ROOT + 'data/outline.txt', 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('@')) {
      const [id, name, start, end, tagline, medium] = line.slice(1).split('|')
      eras.push({ id, name, start: +start, end: +end, tagline, medium })
      continue
    }
    const [id, title, start, end, thread, weight, pre] = line.split('|')
    nodes.push({ id, title, start: +start, end: +end, thread, weight: +weight, era: eras.at(-1).id, prereqs: (pre || '').split(',').filter(Boolean) })
  }
  return { eras, nodes }
}
export function readJson(p) { try { return JSON.parse(readFileSync(p, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`${p}: ${e.message}`) } }

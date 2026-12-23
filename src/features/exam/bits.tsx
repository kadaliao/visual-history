import { type ReactNode, useEffect, useRef } from 'react'
import { nodeById } from '../../lib/data'
import { href } from '../../lib/router'
import type { GEdge, Question } from '../../lib/types'

export const TYPE_NAME: Record<Question['type'], string> = { single: '单选', multi: '多选', judge: '判断', order: '排序', match: '连线', source: '史料' }
export const LEVEL_NAME = ['', '易', '中', '难']

/** 弹层用原生 dialog：焦点圈在里面，Esc 关闭 */
export function Modal({ onClose, children, className, label }: { onClose: () => void; children: ReactNode; className?: string; label: string }) {
  const r = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = r.current!; d.showModal(); d.querySelector<HTMLElement>('[data-focus]')?.focus(); return () => d.close() }, [])
  return <dialog ref={r} className={`ex-modal ${className ?? ''}`} aria-label={label} onClose={onClose} onClick={e => { if (e.target === r.current) onClose() }}><div>{children}</div></dialog>
}

/** 一条江河：两座山之间的依赖。磁青纸泥金 */
export function River({ e }: { e: GEdge }) {
  const a = nodeById.get(e.from)!, b = nodeById.get(e.to)!
  return <div className="ex-river">
    <p className="ex-river-ends"><a href={href(`node/${a.id}`)}>{a.title}</a>
      <svg viewBox="0 0 120 16" preserveAspectRatio="none" aria-label="推动"><path d="M0 8c10-7 20-7 30 0s20 7 30 0 20-7 30 0 20 7 30 0" /></svg>
      <a href={href(`node/${b.id}`)}>{b.title}</a></p>
    <p>{e.why || `先弄懂「${a.title}」，才看得明白「${b.title}」从哪里来。`}</p>
  </div>
}

export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="ex-head"><a className="ex-back" href={href('exam')}>回科场</a><h1>{title}</h1>{children && <p>{children}</p>}</header>
}
export const Empty = ({ children }: { children: ReactNode }) => <div className="ex-empty">{children}</div>

import { useState } from 'react'
import { img } from '../lib/data'
/** 图片缺失时显示绢色底，不出现破图。src 相对 public/img */
export function Img({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [bad, setBad] = useState(false)
  return bad ? <div className={`img-missing ${className ?? ''}`} role="img" aria-label={alt} /> : <img className={className} src={img(src)} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} />
}

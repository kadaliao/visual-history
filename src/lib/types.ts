export type Thread = 'gov' | 'war' | 'link' | 'eco' | 'tech' | 'idea'
export interface Era { id: string; name: string; start: number; end: number; tagline: string; medium: string; x0: number; x1: number; count: number }
export interface GNode {
  id: string; title: string; start: number; end: number; thread: Thread; weight: number; era: string
  prereqs: string[]; children: string[]
  depth: number      // 最长前置链长度
  influence: number  // 后世有多少知识点（直接或间接）依赖它
  ancestors: number  // 直接或间接的前因数
  h: number; r: number; x: number; z: number  // 山高、山脚半径、平面坐标（x 为时间方向）
  gist: string
}
export interface GEdge { from: string; to: string; why: string }
export interface Graph { threads: Record<Thread, string>; eras: Era[]; nodes: GNode[]; edges: GEdge[]; width: number }

export interface Place { name: string; modern?: string; lon: number; lat: number; note?: string }
export interface NodeContent {
  gist: string; hook: string
  body: { h: string; p: string }[]
  links: Record<string, string>
  facts: { time: string; place: string; people: { name: string; role: string }[] }
  places?: Place[]
  source?: { text: string; from: string; plain: string }
  myth: { wrong: string; right: string }
  aside: string
  terms?: { t: string; d: string }[]
  memo?: string
  disputed?: string
}
export interface Dilemma { node: string; title: string; role: string; setup: string; options: { text: string; outcome: string; real?: boolean }[]; epilogue?: string }
export interface EraContent { intro: string; dilemmas: Dilemma[]; nodes: Record<string, NodeContent> }

interface QBase { id: string; nodes: string[]; level: 1 | 2 | 3; stem: string; explain: string }
export type Question = QBase & (
  | { type: 'single'; options: string[]; answer: number }
  | { type: 'source'; passage: { text: string; from: string }; options: string[]; answer: number }
  | { type: 'multi'; options: string[]; answer: number[] }
  | { type: 'judge'; answer: boolean }
  | { type: 'order'; items: string[] }            // 按正确先后顺序书写，界面负责打乱
  | { type: 'match'; pairs: [string, string][] }  // 界面负责打乱右侧
)
export interface Relic { id: string; name: string; era: string; age: string; home: string; desc: string; node: string }

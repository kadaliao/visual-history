// 运行：node --test src/features/play/logic.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as L from './logic.ts'
const graph = JSON.parse(readFileSync(new URL('../../data/graph.json', import.meta.url), 'utf8'))
const ix = L.indexGraph(graph), year = id => ix.node.get(id).start
const SEEDS = 400

test('断流补江：每档 400 个种子，链真实、缺口不相邻、答案唯一', () => {
  L.TIERS.forEach((tier, t) => {
    for (let s = 0; s < SEEDS; s++) {
      const { chain, holes, pool } = L.makeChain(ix, tier, L.rng(s * 31 + t)), at = `${tier.name} #${s}`
      assert.equal(chain.length, tier.nodes, at); assert.equal(new Set(chain).size, chain.length, at)
      for (let i = 1; i < chain.length; i++) assert.ok(ix.edge.has(`${chain[i - 1]}>${chain[i]}`), at)
      assert.equal(holes.length, tier.holes, at)
      holes.forEach((h, i) => i && assert.ok(h - holes[i - 1] >= 2, at))
      assert.equal(pool.length, tier.pool, at); assert.equal(new Set(pool).size, pool.length, at)
      // 不信任模块自己的判断，直接从原始边表重算一遍：穷举所有填法，只能有一种走得通
      const raw = new Set(graph.edges.map(e => `${e.from}>${e.to}`)); let ways = 0
      const fill = (k, cur) => {
        if (k === holes.length) { if (cur.every((c, i) => !i || raw.has(`${cur[i - 1]}>${c}`))) { ways++; assert.deepEqual(cur, chain, at) } return }
        for (const c of pool) if (!cur.includes(c)) fill(k + 1, cur.map((x, i) => i === holes[k] ? c : x))
      }
      fill(0, chain.map((c, i) => holes.includes(i) ? null : c)); assert.equal(ways, 1, at)
      for (const c of pool) if (!chain.includes(c)) for (const h of holes) {
        assert.ok(!L.arguable(ix, chain, h, c), `${at} ${c} 隔代可争辩`)
        assert.ok(L.misfit(ix, chain, h, c).kind, at)
      }
    }
  })
})
test('断流补江：同一种子结果相同，跨时代占多数', () => {
  assert.deepEqual(L.makeChain(ix, L.TIERS[4], L.rng(9)), L.makeChain(ix, L.TIERS[4], L.rng(9)))
  let cross = 0
  for (let s = 0; s < 200; s++) if (new Set(L.makeChain(ix, L.TIERS[1], L.rng(s)).chain.map(c => ix.node.get(c).era)).size > 1) cross++
  assert.ok(cross > 150, `跨时代 ${cross}/200`)
})
test('断流补江：有说明的江段会被优先抽到', () => {
  const some = structuredClone(graph); some.edges.forEach((e, i) => { e.why = i % 2 ? '有' : '' })
  const jx = L.indexGraph(some); let has = 0, all = 0
  for (let s = 0; s < 200; s++) { const { chain } = L.makeChain(jx, L.TIERS[2], L.rng(s)); for (let i = 1; i < chain.length; i++) { all++; if (jx.edge.get(`${chain[i - 1]}>${chain[i]}`).why) has++ } }
  assert.ok(has / all > .75, `${has}/${all}`)
})
test('水只流到第一个缺口之前', () => {
  assert.equal(L.waterReach(['a', null, 'c', null]), 0); assert.equal(L.waterReach([null, 'b']), -1); assert.equal(L.waterReach(['a', 'b', 'c']), 2)
})
test('接不上的理由说得对', () => {
  const e = graph.edges.find(e => ix.node.get(e.to).children.length), a = e.from, b = e.to, c = ix.node.get(b).children[0]
  const stray = graph.nodes.find(n => n.start > year(c)); assert.equal(L.misfit(ix, [a, b, c], 1, stray.id).kind, 'late')
  for (const n of graph.nodes) {
    const m = L.misfit(ix, [a, b, c], 1, n.id)
    if (m.kind === 'no-out') assert.ok(ix.edge.has(`${a}>${n.id}`)); if (m.kind === 'no-in') assert.ok(ix.edge.has(`${n.id}>${c}`))
  }
})
test('时序排卷：每档 400 个种子，张数够、两两不重叠、插入位置唯一', () => {
  for (const span of L.SPANS) for (let s = 0; s < SEEDS; s++) {
    const deck = L.makeDeck(ix, span, L.rng(s)), at = `${span.name} #${s}`; assert.equal(deck.length, span.cards, at)
    for (let i = 0; i < deck.length; i++) for (let j = 0; j < i; j++) {
      const [p, q] = [ix.node.get(deck[i]), ix.node.get(deck[j])].sort((a, b) => a.start - b.start)
      assert.ok(q.start - p.start >= span.gap && p.end <= q.start, `${at} ${p.title} / ${q.title}`)
    }
    const years = [year(deck[0])]
    for (const id of deck.slice(1)) {
      const ok = []; for (let k = 0; k <= years.length; k++) if (L.isRightSlot(years, year(id), k)) ok.push(k)
      assert.equal(ok.length, 1, at); years.splice(ok[0], 0, year(id)); assert.deepEqual(years, [...years].sort((a, b) => a - b), at)
    }
  }
})
test('插入位置的边界', () => { assert.equal(L.slotFor([], 5), 0); assert.equal(L.slotFor([1, 9], 0), 0); assert.equal(L.slotFor([1, 9], 5), 1); assert.equal(L.slotFor([1, 9], 99), 2) })
test('文物解锁门槛', () => { assert.ok(L.unlocked(.65, 0)); assert.ok(L.unlocked(0, .5)); assert.ok(!L.unlocked(.64, .49)) })
test('连续学习：今天没学不算断，隔一天就断', () => {
  const now = new Date(2026, 4, 10, 9).getTime(), d = k => new Date(2026, 4, 10 - k, 23).getTime()
  assert.equal(L.streakDays([], now), 0); assert.equal(L.streakDays([d(0), d(1), d(2)], now), 3)
  assert.equal(L.streakDays([d(1), d(2)], now), 2); assert.equal(L.streakDays([d(2), d(3)], now), 0); assert.equal(L.streakDays([d(0), d(0), d(2)], now), 1)
})

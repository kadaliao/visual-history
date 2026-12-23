// node --test src/features/exam/grade.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { grade, isBlank, isComplete, layoutOf, markOption, remark, move, connect, cn } from './grade.ts'
import { LEVELS, draw, drawChains, chainQuestion, levelPool, placeOf, riversOf } from './compose.ts'
import { prescribe, whyToday, dueNow } from './plan.ts'
import { rng } from './grade.ts'

const base = { nodes: ['a'], level: 2, stem: '题干', explain: '解析' }
const Q = {
  single: { ...base, id: 's1', type: 'single', options: ['甲', '乙', '丙', '丁'], answer: 2 },
  source: { ...base, id: 'r1', type: 'source', passage: { text: '文', from: '书' }, options: ['甲', '乙', '丙', '丁'], answer: 0 },
  multi: { ...base, id: 'm1', type: 'multi', options: ['甲', '乙', '丙', '丁'], answer: [3, 0] },
  judge: { ...base, id: 'j1', type: 'judge', answer: false },
  order: { ...base, id: 'o1', type: 'order', items: ['一', '二', '三', '四'] },
  match: { ...base, id: 'l1', type: 'match', pairs: [['a', '1'], ['b', '2'], ['c', '3']] },
}
const RIGHT = { single: 2, source: 0, multi: [0, 3], judge: false, order: [0, 1, 2, 3], match: [0, 1, 2] }
const WRONG = {
  single: [0, 1, 3], source: [1, 2, 3], multi: [[0], [0, 3, 1], [1, 2], [0, 1]], judge: [true],
  order: [[1, 0, 2, 3], [3, 2, 1, 0], [0, 1, 2]], match: [[1, 0, 2], [0, 1, null], [2, 0, 1]],
}
for (const [type, q] of Object.entries(Q)) {
  test(`${type}：答对`, () => { assert.equal(grade(q, RIGHT[type]), true); assert.equal(isComplete(q, RIGHT[type]), true) })
  test(`${type}：答错`, () => { for (const a of WRONG[type]) { assert.equal(grade(q, a), false, JSON.stringify(a)); assert.ok(remark(q, a)) } })
  test(`${type}：未答`, () => {
    const blanks = [undefined, ...(type === 'multi' ? [[]] : type === 'match' ? [[null, null, null]] : [])]
    for (const b of blanks) { assert.equal(isBlank(q, b), true); assert.equal(grade(q, b), false); assert.equal(isComplete(q, b), false); assert.equal(remark(q, b), '此题空白') }
  })
}
test('0 和 false 是有效答案，不算未答', () => { assert.equal(isBlank(Q.source, 0), false); assert.equal(isBlank(Q.judge, false), false) })

test('打乱：同一张卷子稳定，是完整排列，换卷子会变', () => {
  for (const q of Object.values(Q)) for (let s = 0; s < 200; s++) {
    const l = layoutOf(q, s); assert.deepEqual(l, layoutOf(q, s))
    assert.deepEqual([...l].sort(), [...l.keys()])
  }
  assert.ok(new Set(Array.from({ length: 50 }, (_, s) => layoutOf(Q.single, s).join())).size > 5)
})
test('打乱：排序和连线从不一上来就是正确顺序', () => {
  const three = { ...Q.order, items: ['一', '二', '三'] }, two = { ...Q.order, items: ['一', '二'] }
  for (const q of [Q.order, three, two, Q.match]) for (let s = 0; s < 3000; s++) { const l = layoutOf(q, s); assert.ok(!l.every((v, i) => v === i)); if (q.type === 'order') assert.equal(grade(q, l), false) }
})
test('打乱后映射：点屏幕上那一项，记下的是原题下标', () => {
  for (let s = 0; s < 200; s++) {
    for (const t of ['single', 'source']) { const q = Q[t], l = layoutOf(q, s); l.forEach((orig, shown) => assert.equal(grade(q, l[shown]), q.options[orig] === q.options[q.answer])) }
    const lm = layoutOf(Q.multi, s), shown = lm.map((o, i) => [o, i]).filter(([o]) => Q.multi.answer.includes(o)).map(([, i]) => i)
    assert.equal(grade(Q.multi, shown.map(i => lm[i])), true)
    // 排序：从乱序开始，一步步挪到位
    let o = layoutOf(Q.order, s); for (let i = 0; i < o.length; i++) o = move(o, o.indexOf(i), i)
    assert.equal(grade(Q.order, o), true)
    // 连线：屏幕右列第 j 个显示的是 pairs[lr[j]] 的右项
    const lr = layoutOf(Q.match, s); let m = [null, null, null]
    Q.match.pairs.forEach(([, r], i) => { const j = lr.findIndex(k => Q.match.pairs[k][1] === r); m = connect(m, i, lr[j]) })
    assert.equal(grade(Q.match, m), true)
  }
})
test('判断题左边是对、右边是错', () => { assert.equal(markOption(Q.judge, true, 0), 'wrong'); assert.equal(markOption(Q.judge, true, 1), 'miss'); assert.equal(markOption(Q.judge, false, 1), 'hit') })
test('多选逐项批改', () => assert.deepEqual([0, 1, 2, 3].map(i => markOption(Q.multi, [0, 1], i)), ['hit', 'wrong', '', 'miss']))
test('短评指出错处', () => {
  assert.equal(remark(Q.multi, [0]), '漏选一项'); assert.equal(remark(Q.multi, [0, 1]), '漏选一项，错选一项')
  assert.equal(remark(Q.order, [0, 2, 1, 3]), '第二、第三颠倒了'); assert.equal(remark(Q.order, [0, 2, 3, 1]), '从第二位起排错')
  assert.equal(remark(Q.match, [1, 0, null]), '连错两条，一条没连')
})
test('连线：右项只能连一处，重复连等于取消', () => { assert.deepEqual(connect([0, null, null], 1, 0), [null, 0, null]); assert.deepEqual(connect([0, null, null], 0, 0), [null, null, null]) })
test('中文数字', () => assert.deepEqual([1, 10, 11, 20, 37, 99].map(cn), ['一', '十', '十一', '二十', '三十七', '九十九']))

const g = JSON.parse(readFileSync(new URL('../../data/graph.json', import.meta.url), 'utf8')), N = new Map(g.nodes.map(n => [n.id, n])), node = id => N.get(id)
const fake = g.nodes.flatMap(n => [1, 1, 2, 2, 3].map((level, i) => ({ ...Q.single, id: `${n.id}-${i}`, level, nodes: level > 1 && n.prereqs.length ? [n.id, n.prereqs[0]] : [n.id] })))
test('六级考试都组得出满额、不重复、不超范围的卷子', () => {
  for (const lv of LEVELS) for (let s = 0; s < 20; s++) {
    const r = rng('x' + s), pool = levelPool(lv, fake, node), qs = draw(pool, lv.count - lv.chains, lv.mix, r, q => node(q.nodes[0]).era), ch = drawChains(g.nodes, lv.chains, lv.chainLen, r)
    assert.equal(lv.mix.reduce((a, b) => a + b) + lv.chains, lv.count, lv.name)
    assert.equal(qs.length + ch.length, lv.count, lv.name); assert.equal(new Set([...qs.map(q => q.id), ...ch]).size, lv.count)
    if (lv.eras) assert.ok(qs.every(q => q.nodes.every(i => lv.eras.includes(node(i).era))))
    for (const id of ch) {
      const q = chainQuestion(id, node), ids = id.slice(3).split('>')
      assert.equal(q.items.length, lv.chainLen); assert.equal(new Set(ids.map(i => node(i).era)).size, lv.chainLen)
      ids.slice(1).forEach((b, i) => { assert.ok(node(b).prereqs.includes(ids[i])); assert.ok(node(ids[i]).start < node(b).start) })
      assert.equal(riversOf(q, new Map(g.edges.map(e => [`${e.from}>${e.to}`, e]))).length >= lv.chainLen - 1, true)
    }
  }
})
test('名次：满分第一，刚及格垫底', () => { for (const lv of LEVELS.slice(0, 4)) { assert.match(placeOf(lv, lv.count), /第一/); assert.equal(placeOf(lv, lv.need, cn), '第四十九名') } assert.match(placeOf(LEVELS[4], 24), /三甲/) })

test('先补哪座山：前因也弱就先补前因，前因没学过也先补它，前因稳就补自己', () => {
  const G = { a: { prereqs: [], depth: 0 }, b: { prereqs: ['a'], depth: 1 }, c: { prereqs: ['b'], depth: 2 }, d: { prereqs: ['x'], depth: 1 }, x: { prereqs: [], depth: 0 } }, nd = id => G[id]
  const w = node => ({ node, right: false }), r = node => ({ node, right: true })
  assert.deepEqual(prescribe([w('c'), w('b'), w('a')], {}, nd).map(x => [x.id, x.blocks]), [['a', ['c', 'b']]])
  assert.deepEqual(prescribe([w('c'), r('b')], {}, nd).map(x => x.id), ['c'])
  assert.deepEqual(prescribe([w('d')], {}, nd).map(x => [x.id, x.unlearned]), [['x', true]])
  assert.deepEqual(prescribe([w('d')], { x: .3 }, nd).map(x => x.id), ['d'])
  assert.deepEqual(prescribe([r('a')], {}, nd), [])
})
test('温书：只取到期的，答错的排最前，理由说得出', () => {
  const D = 864e5, now = 100 * D, m = { p: { box: 3, due: now - 2 * D, wrong: 0 }, q: { box: 1, due: now - 1, wrong: 1 }, z: { box: 2, due: now + D, wrong: 0 } }
  assert.deepEqual(dueNow(m, now).map(x => x[0]), ['q', 'p'])
  assert.match(whyToday(m.q, now), /刚才答错/); assert.match(whyToday(m.p, now), /5 天前答对，隔 3 天.*晚了 2 天/)
})

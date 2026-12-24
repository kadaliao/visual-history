// 全站冒烟：逐页打开，检查报错、404、横向溢出、空白页。用法：node scripts/smoke.mjs [起始地址] [只查以此开头的路由]
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const base = process.argv[2] ?? 'http://localhost:5199/', only = process.argv[3], g = JSON.parse(readFileSync(new URL('../src/data/graph.json', import.meta.url)))
const routes = ['', '?focus=qh-duzun', 'exam', 'exam?mode=practice&node=st-keju', 'exam?mode=era&era=mi', 'exam?mode=level&n=1', 'exam?mode=drill', 'exam?mode=review', 'exam?mode=wrong', 'exam?mode=report', 'play', 'play?game=chain', 'play?game=choice', 'play?game=scroll', 'atlas', 'atlas?node=mi-zhenghe', 'chronicle', 'treasury', ...g.eras.map(e => 'era/' + e.id), ...g.nodes.map(n => 'node/' + n.id)]
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }); let bad = 0, i = 0
const work = async (w, h) => { const p = await b.newPage({ viewport: { width: w, height: h } }); let errs = []
  p.on('pageerror', e => errs.push('异常 ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 160))); p.on('response', r => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()))
  while (i < jobs.length) { const r = jobs[i++]; errs = []; await p.goto(base + '#/' + r); await p.waitForFunction(() => { const m = document.querySelector('main'); return m && !document.querySelector('.loading') && m.innerText.length >= 20 }, null, { timeout: 25000 }).catch(() => {}); await p.waitForTimeout(r.startsWith('node') ? 200 : 700)
    const s = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, len: document.querySelector('main').innerText.length, load: !!document.querySelector('.loading') }))
    if (s.over > 1) errs.push('横向溢出 ' + s.over); if (s.len < 20) errs.push('几乎空白'); if (errs.length) { bad++; console.log(w, '#/' + r, [...new Set(errs)].slice(0, 3).join(' | ')) } } await p.close() }
let jobs = only ? routes.filter(r => r.startsWith(only)) : routes; const all = jobs; await Promise.all([work(1440, 900), work(1440, 900), work(1440, 900), work(1440, 900), work(1440, 900)]); jobs = all.filter((_, k) => k < 31 || k % 9 === 0); i = 0; await Promise.all([work(390, 844), work(390, 844), work(390, 844)])
await b.close(); console.log(`查了 ${all.length} 页（桌面全部，手机抽查），有问题 ${bad}`); process.exit(bad ? 1 : 0)

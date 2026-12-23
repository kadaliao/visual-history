// 截图：node scripts/shot.mjs '#/node/st-anshi' out.png 1440 900 'document.querySelector(...).click()' 等待毫秒
import { chromium } from 'playwright-core'
const [, , hash = '#/', out = 'shot.png', w = 1440, h = 900, js = '', wait = 1500] = process.argv
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const p = await b.newPage({ viewport: { width: +w, height: +h }, isMobile: +w < 768, hasTouch: +w < 768 })
  p.on('console', m => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300))); p.on('pageerror', e => console.log('[pageerror]', e.message))
  await p.goto((process.env.BASE ?? 'http://localhost:5199/') + hash, { waitUntil: 'load', timeout: 30000 }); await p.waitForTimeout(+wait)
  if (js) { console.log('js →', JSON.stringify(await p.evaluate(js))); await p.waitForTimeout(+wait) }
  await p.screenshot({ path: out }); console.log('已保存', out)
} finally { await b.close() }

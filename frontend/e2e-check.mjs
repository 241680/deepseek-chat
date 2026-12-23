import { chromium } from 'playwright'
const shots = 'C:/Users/24168/Desktop/李亚东技能/deepseek-chat/docs/evidence'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message))
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()) })

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.screenshot({ path: `${shots}/01-login.png` })
console.log('login page ok')

// 切到注册
await page.getByText('还没有账号？去注册').click()
const ts = Date.now().toString().slice(-6)
await page.getByLabel('用户名').fill('demo' + ts)
await page.getByLabel('密码').fill('secret123')
await page.screenshot({ path: `${shots}/02-register.png` })
await page.getByRole('button', { name: '注册并登录' }).click()
await page.waitForSelector('.sidebar', { timeout: 15000 })
console.log('logged in')

// 新建会话
await page.getByText('＋ 新建对话').click()
await page.waitForSelector('.welcome.inline', { timeout: 10000 })
await page.screenshot({ path: `${shots}/03-new-chat.png` })

// 关闭思考/联网，发一句
await page.locator('textarea').fill('用 Markdown 给我一份周报模板')
await page.getByRole('button', { name: /发送/ }).click()
await page.waitForFunction(() => document.querySelector('.msg.assistant .markdown'), { timeout: 20000 })
await page.waitForTimeout(2500)
await page.screenshot({ path: `${shots}/04-streaming.png` })
console.log('streaming ok')
await page.waitForFunction(() => !document.querySelector('.send.stop'), { timeout: 60000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: `${shots}/05-answer-full.png` })
console.log('answer done')

// 深度思考 + 联网
await page.getByRole('button', { name: /深度思考/ }).click()
await page.getByRole('button', { name: /联网搜索/ }).click()
await page.locator('textarea').fill('解释一下 SSE 和 WebSocket 的区别')
await page.getByRole('button', { name: /发送/ }).click()
await page.waitForSelector('.reasoning', { timeout: 20000 })
await page.waitForTimeout(2500)
await page.screenshot({ path: `${shots}/06-thinking-streaming.png` })
console.log('reasoning streaming ok')
await page.waitForSelector('.sources', { timeout: 30000 })
await page.waitForTimeout(1500)
await page.screenshot({ path: `${shots}/07-sources.png` })
await page.waitForFunction(() => !document.querySelector('.send.stop'), { timeout: 90000 })
await page.waitForTimeout(1000)
await page.screenshot({ path: `${shots}/08-thinking-search-full.png` })
console.log('thinking+search done')

// 模型切换
await page.getByRole('radio', { name: /V4-Pro/ }).click()
await page.locator('textarea').fill('帮我规划一个 30 天的前端学习路径')
await page.getByRole('button', { name: /发送/ }).click()
await page.waitForFunction(() => !document.querySelector('.send.stop'), { timeout: 120000 })
await page.waitForTimeout(800)
await page.screenshot({ path: `${shots}/09-v4pro.png` })
console.log('model switch ok')

// 重命名
await page.locator('.conv-item').first().hover()
await page.locator('.conv-item').first().locator('button[title="重命名"]').click()
await page.locator('.conv-rename').fill('改名后的会话')
await page.locator('.conv-rename').press('Enter')
await page.waitForTimeout(1200)
console.log('rename ok, sidebar title:', await page.locator('.conv-title').first().textContent())
await page.screenshot({ path: `${shots}/10-renamed.png` })

// 刷新确认历史还原
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.msg.assistant', { timeout: 15000 })
console.log('history restored after reload, msgs=', await page.locator('.msg').count())
await page.screenshot({ path: `${shots}/11-reload-history.png` })

// 删除会话
await page.locator('.conv-item').first().hover()
page.once('dialog', d => d.accept())
await page.locator('.conv-item').first().locator('button[title="删除"]').click()
await page.waitForTimeout(1500)
console.log('delete ok, conversations left:', await page.locator('.conv-item').count())

// 退出再错误登录
await page.getByRole('button', { name: '退出' }).click()
await page.waitForSelector('.auth-card', { timeout: 10000 })
await page.getByLabel('用户名').fill('demo' + ts)
await page.getByLabel('密码').fill('wrongpass')
await page.getByRole('button', { name: '登录' }).click()
await page.waitForSelector('.form-error', { timeout: 10000 })
console.log('wrong password rejected:', await page.locator('.form-error').textContent())
await page.screenshot({ path: `${shots}/12-wrong-password.png` })

console.log('ERRORS:', errors.length ? errors : 'none')
await browser.close()

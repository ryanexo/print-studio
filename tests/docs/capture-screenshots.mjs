import { chromium } from '@playwright/test'

const exampleUrl = new URL(
  process.argv[2] ??
    'http://127.0.0.1:4174/playground/index.html?mode=preview&example=quick-start',
)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { height: 1000, width: 1440 },
  })
  await page.goto(exampleUrl.href)
  const runner = 'iframe[title="Playground 运行预览"]'
  const designer = page
    .frameLocator(runner)
    .frameLocator('iframe[title="Print Studio"]')
  const templateName = designer.getByText('快递面单', { exact: true }).first()
  await templateName.waitFor({ timeout: 45000 })
  await designer
    .locator('[data-startup-loading]')
    .waitFor({ state: 'detached' })
  // 启动遮罩挂在 runner 宿主容器上（不在 Print Studio iframe 内），等它完全隐藏再截图。
  await waitStartupSplashHidden(page.frameLocator(runner))
  await page.screenshot({
    path: 'docs/public/images/designer-first-example.png',
  })
  // 文档首页 Hero 展示图：独立全屏设计器（无 Playground 外壳）
  const designerUrl = new URL('../designer/index.html', exampleUrl)
  await page.goto(designerUrl.href)
  await waitForDesigner(page.frameLocator('iframe[title="Print Studio"]'))
  await waitStartupSplashHidden(page)
  await page.screenshot({ path: 'docs/public/images/designer-hero.png' })
} finally {
  await browser.close()
}

async function waitForDesigner(frame) {
  const welcome = frame.getByText('欢迎来到', { exact: false }).first()
  await welcome.waitFor()
  await frame.locator('[data-startup-loading]').waitFor({ state: 'detached' })
  await welcome.evaluate(async (element) => {
    await element.ownerDocument.fonts.ready
  })
  return welcome
}

async function waitStartupSplashHidden(scope) {
  const splash = scope
    .getByText('加载完成，即将进入设计器', { exact: false })
    .first()
  await splash.waitFor({ state: 'hidden', timeout: 45000 })
}

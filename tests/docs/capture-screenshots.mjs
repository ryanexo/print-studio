import { chromium, expect } from '@playwright/test'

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
  await waitForStartupSplashRemoval(designer)
  await waitForStartupSplashRemoval(page.frameLocator(runner))
  await page.screenshot({
    path: 'docs/public/images/designer-first-example.png',
  })
  // 文档首页 Hero 展示图：独立全屏设计器（无 Playground 外壳）
  const designerUrl = new URL('../designer/index.html', exampleUrl)
  await page.goto(designerUrl.href)
  await waitForDesigner(page.frameLocator('iframe[title="Print Studio"]'))
  await waitForStartupSplashRemoval(page)
  await page.screenshot({ path: 'docs/public/images/designer-hero.png' })
} finally {
  await browser.close()
}

async function waitForDesigner(frame) {
  const welcome = frame.getByText('欢迎来到', { exact: false }).first()
  await welcome.waitFor()
  await waitForStartupSplashRemoval(frame)
  await welcome.evaluate(async (element) => {
    await element.ownerDocument.fonts.ready
  })
}

async function waitForStartupSplashRemoval(scope) {
  await expect(scope.locator('[data-startup-loading]')).toHaveCount(0, {
    timeout: 45_000,
  })
}

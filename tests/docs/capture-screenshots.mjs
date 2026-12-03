import { chromium } from '@playwright/test'

const exampleUrl = new URL(
  process.argv[2] ?? 'http://127.0.0.1:4174/playground/index.html',
)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { height: 1000, width: 1440 },
  })
  await page.goto(exampleUrl.href)
  const designer = page.frameLocator('iframe.ps-print-studio-frame')
  const welcome = await waitForDesigner(designer)
  await welcome.click()
  await page.screenshot({
    path: 'docs/public/images/designer-first-example.png',
  })
  const outputUrl = new URL(exampleUrl)
  outputUrl.searchParams.set('example', 'output')
  await page.goto(outputUrl.href)
  await page.getByRole('button', { name: '运行 HTML' }).click()
  await page
    .frameLocator('iframe[title="HTML 输出结果"]')
    .getByText('客户：张女士', { exact: true })
    .waitFor()
  await page
    .locator('iframe[title="HTML 输出结果"]')
    .screenshot({ path: 'docs/public/images/output-empty-example.png' })

  // 文档首页 Hero 展示图：独立全屏设计器（无 Playground 外壳）
  const designerUrl = new URL('../designer/index.html', exampleUrl)
  await page.goto(designerUrl.href)
  await waitForDesigner(page.frameLocator('iframe[title="Print Studio"]'))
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

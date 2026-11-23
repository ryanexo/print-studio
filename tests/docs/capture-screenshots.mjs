import { chromium } from '@playwright/test'

const exampleUrl =
  process.argv[2] ?? 'http://127.0.0.1:4174/playground/index.html'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { height: 1000, width: 1440 },
  })
  await page.goto(exampleUrl)
  const designer = page.frameLocator('iframe.ps-print-studio-frame')
  await designer
    .getByText('您好，customer.name', { exact: true })
    .first()
    .waitFor()
  await designer
    .locator('[data-startup-loading]')
    .waitFor({ state: 'detached' })
  await designer
    .getByText('您好，customer.name', { exact: true })
    .first()
    .click()
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.screenshot({
    path: 'docs/public/images/designer-first-example.png',
  })
  await page.goto(`${exampleUrl}?example=output`)
  await page.getByRole('button', { name: '运行 HTML' }).click()
  await page
    .frameLocator('iframe[title="HTML 输出结果"]')
    .getByText('客户：张女士', { exact: true })
    .waitFor()
  await page
    .locator('iframe[title="HTML 输出结果"]')
    .screenshot({ path: 'docs/public/images/output-empty-example.png' })
} finally {
  await browser.close()
}

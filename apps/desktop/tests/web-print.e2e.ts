import type { PrintClient, PrintJob } from '@printstack/bridge'
import type { ElectronApplication, Page } from 'playwright'

import { expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

import { serveBrowserClient } from './browser-client-site'
import { test } from './desktop-fixture'

declare global {
  interface Window {
    printTestClient: PrintClient
    printTestConnect: Promise<{ code?: string; state?: string }>
  }
}

/** 创建供网页上传的最小有效 PDF。 */
async function createPdf(): Promise<number[]> {
  const pdf = await PDFDocument.create()
  pdf.addPage([100, 100])
  return Array.from(await pdf.save())
}

/** 在未指定真实设备时模拟系统打印队列接收请求。 */
async function setupPrinter(
  app: ElectronApplication,
  name: string,
  systemPrinter: string | undefined,
): Promise<void> {
  if (systemPrinter) return
  await app.evaluate(({ app: electronApp }, name) => {
    electronApp.on('web-contents-created', (_event, contents) => {
      Object.defineProperty(contents, 'getPrintersAsync', {
        value: async () => [
          {
            description: '',
            displayName: name,
            isDefault: true,
            name,
            options: {},
            status: 0,
          },
        ],
      })
      Object.defineProperty(contents, 'print', {
        value: (_options: unknown, callback: (success: boolean) => void) =>
          setImmediate(() => callback(true)),
      })
    })
  }, name)
}

/** 等待任务到达系统提交状态，并保留服务端错误作为断言信息。 */
async function expectSubmitted(page: Page, job: PrintJob): Promise<void> {
  const result = await page.evaluate(
    (id) => window.printTestClient.jobs.wait(id, { timeoutMs: 30_000 }),
    job.id,
  )
  expect(result.status, result.error).toBe('submitted')
}

/** 为不同顺序的模板任务复用同一份打印文档。 */
function createDocument() {
  return {
    name: 'Browser E2E',
    pages: [
      {
        background: '#fff',
        elements: [],
        guides: [],
        height: 60,
        id: 'page',
        name: 'Page',
        width: 90,
      },
    ],
  }
}

test('authorizes a browser and recovers print jobs across connection and desktop restarts', async ({
  browser,
  desktop,
}) => {
  const site = await serveBrowserClient()
  const page = await browser.newPage()
  const systemPrinter = process.env.PRINT_STUDIO_E2E_PRINTER
  const printerId = systemPrinter ?? 'Print Studio E2E printer'
  try {
    await setupPrinter(desktop.app, printerId, systemPrinter)
    let workspace = await desktop.app.firstWindow()
    if (!systemPrinter)
      await workspace.evaluate(() => window.desktop.listPrinters(true))
    const pairingPage = workspace.getByRole('button', {
      exact: true,
      name: '网页配对',
    })
    const connectionSettings = workspace.getByRole('link', { name: '连接设置' })
    const pairingMode = workspace.getByRole('radiogroup', { name: '授权方式' })
    await pairingPage.click()
    await connectionSettings.click()
    await pairingMode.getByText('配对码', { exact: true }).click()
    await pairingPage.click()
    await expect(
      workspace.getByText('网页需要配对码', { exact: true }),
    ).toBeVisible()
    await workspace
      .getByRole('button', { exact: true, name: '生成配对码' })
      .click()
    await expect(workspace.getByRole('timer')).toBeVisible()
    await connectionSettings.click()
    await pairingMode.getByText('确认授权', { exact: true }).click()
    await expect
      .poll(() =>
        workspace.evaluate(async () => {
          const info = await window.desktop.serverInfo()
          return 'error' in info ? null : info.config.pairingMode
        }),
      )
      .toBe('approval')

    await page.goto(site.url)
    await page.addScriptTag({
      content: `import { createPrintClient } from '/bridge.js'; window.printTestClient = createPrintClient({ account: 'Browser E2E', url: 'ws://127.0.0.1:${desktop.port}/v1' });`,
      type: 'module',
    })
    await page.waitForFunction(() => Boolean(window.printTestClient))

    const connect = () =>
      page.evaluate(() => {
        window.printTestConnect = window.printTestClient.pair().then(
          () => ({ state: window.printTestClient.state }),
          (error: { code?: string }) => ({ code: error.code }),
        )
      })
    const approval = () =>
      workspace.getByRole('dialog', { name: '允许此网页平台连接打印客户端？' })
    await connect()
    await expect(approval()).toContainText(site.url)
    await expect(workspace.locator('main[inert]')).toBeAttached()
    await approval().getByRole('button', { name: '拒绝' }).click()
    expect((await page.evaluate(() => window.printTestConnect)).code).toBe(
      'AUTHENTICATION_FAILED',
    )
    await expect(approval()).toBeHidden()
    await expect(workspace.locator('main[inert]')).toHaveCount(0)
    await pairingPage.click()
    await expect(connectionSettings).toBeVisible()

    await connect()
    await expect(approval()).toContainText(site.url)
    await approval().getByRole('button', { name: '允许连接' }).click()
    expect(await page.evaluate(() => window.printTestConnect)).toEqual({
      state: 'ready',
    })
    await expect(approval()).toBeHidden()
    await expect(workspace.locator('main[inert]')).toHaveCount(0)
    expect(
      (await page.evaluate(() => window.printTestClient.printers.list())).map(
        (printer) => printer.id,
      ),
    ).toContain(printerId)

    const pdf = await createPdf()
    const document = createDocument()
    const template = await page.evaluate(
      ({ document, printerId }) =>
        window.printTestClient.print({
          document,
          idempotencyKey: 'browser-template',
          input: {},
          options: { mode: 'silent' },
          printerId,
        }),
      { document, printerId },
    )
    await expectSubmitted(page, template)

    const pdfJob = await page.evaluate(
      ({ pdf, printerId }) =>
        window.printTestClient.printPDF(new Uint8Array(pdf), {
          idempotencyKey: 'browser-pdf',
          options: { mode: 'silent' },
          printerId,
        }),
      { pdf, printerId },
    )
    await expectSubmitted(page, pdfJob)

    const html = await page.evaluate(
      (printerId) =>
        window.printTestClient.printHTML('<h1>Browser E2E</h1>', {
          idempotencyKey: 'browser-html',
          options: { mode: 'silent' },
          printerId,
        }),
      printerId,
    )
    await expectSubmitted(page, html)
    const jobs = [html, pdfJob, template]
    const repeated = await page.evaluate(
      (printer) =>
        window.printTestClient.printHTML('<h1>Browser E2E</h1>', {
          idempotencyKey: 'browser-html',
          options: { mode: 'silent' },
          printerId: printer,
        }),
      printerId,
    )
    expect(repeated.id).toBe(html.id)

    await workspace.evaluate(() => window.desktop.reconnect())
    await page.evaluate(() => window.printTestClient.connect())
    expect(
      (
        await page.evaluate(
          (id) => window.printTestClient.jobs.get(id),
          html.id,
        )
      ).id,
    ).toBe(html.id)

    const restarted = await desktop.restart()
    await setupPrinter(restarted, printerId, systemPrinter)
    workspace = await restarted.firstWindow()
    await page.evaluate(() => window.printTestClient.connect())
    for (const job of jobs) {
      expect(
        (
          await page.evaluate(
            (id) => window.printTestClient.jobs.get(id),
            job.id,
          )
        ).status,
      ).toBe('submitted')
    }
    expect(
      (await workspace.evaluate(() => window.desktop.listJobs())).map(
        (job) => job.id,
      ),
    ).toEqual(expect.arrayContaining(jobs.map((job) => job.id)))

    if (!systemPrinter) {
      await workspace.evaluate(() => window.desktop.listPrinters(true))
    }
    const beforeTemplate = await page.evaluate(
      (printerId) =>
        window.printTestClient.printHTML('<h1>Before template</h1>', {
          idempotencyKey: 'before-template',
          options: { mode: 'silent' },
          printerId,
        }),
      printerId,
    )
    await expectSubmitted(page, beforeTemplate)
    const following = await page.evaluate(
      ({ document, printerId }) =>
        window.printTestClient.print({
          document,
          idempotencyKey: 'after-html',
          input: {},
          options: { mode: 'silent' },
          printerId,
        }),
      { document, printerId },
    )
    await expectSubmitted(page, following)
  } finally {
    await page.close()
    await site.close()
  }
})

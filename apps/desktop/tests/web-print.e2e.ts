import type { PrintClient, PrintJob } from '@printstack/bridge'
import type { Server } from 'node:http'
import type { ElectronApplication, Page } from 'playwright'

import { expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { PDFDocument } from 'pdf-lib'

import { test } from './desktop-fixture'

declare global {
  interface Window {
    printTestClient: PrintClient
    printTestConnect: Promise<{ code?: string; state?: string }>
  }
}

/** 在独立来源上提供构建后的浏览器 SDK。 */
async function serveBrowserClient(): Promise<{
  close(): Promise<void>
  url: string
}> {
  const require = createRequire(import.meta.url)
  const script = await readFile(
    require.resolve('@printstack/bridge/browser/bridge.es.js'),
  )
  const server: Server = createServer((request, response) => {
    if (request.url === '/bridge.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' })
      response.end(script)
      return
    }
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end('<!doctype html><title>Web print test</title>')
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Missing HTTP port')
  return {
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
    url: `http://127.0.0.1:${address.port}`,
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
    await page.goto(site.url)
    await page.addScriptTag({
      content: `import { createPrintClient } from '/bridge.js'; window.printTestClient = createPrintClient({ account: 'Browser E2E', url: 'ws://127.0.0.1:${desktop.port}/v1' });`,
      type: 'module',
    })
    await page.waitForFunction(() => Boolean(window.printTestClient))

    const connect = () =>
      page.evaluate(() => {
        window.printTestConnect = window.printTestClient.connect().then(
          () => ({ state: window.printTestClient.state }),
          (error: { code?: string }) => ({ code: error.code }),
        )
      })
    const approval = () =>
      workspace.getByRole('dialog', { name: '允许此网页平台连接打印客户端？' })
    await connect()
    await approval().getByRole('button', { name: '拒绝' }).click()
    expect((await page.evaluate(() => window.printTestConnect)).code).toBe(
      'AUTHENTICATION_FAILED',
    )

    await connect()
    await expect(approval()).toContainText(site.url)
    await approval().getByRole('button', { name: '允许连接' }).click()
    expect(await page.evaluate(() => window.printTestConnect)).toEqual({
      state: 'ready',
    })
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

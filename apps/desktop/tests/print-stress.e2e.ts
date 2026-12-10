import type { PrintClient, PrintJob, PrintPayload } from '@printstack/bridge'
import type { ElementNode, PrintDocument } from '@printstack/print-studio/core'
import type { Browser, Page } from 'playwright'

import { expect } from '@playwright/test'
import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
} from '@printstack/print-studio/core'
import { randomBytes } from 'node:crypto'
import {
  drawObject,
  PDFDocument,
  PDFName,
  PDFRawStream,
  popGraphicsState,
  pushGraphicsState,
  scale,
} from 'pdf-lib'

import type { PrintFault, PrintProbe } from './print-stress-probe'

import { serveBrowserClient } from './browser-client-site'
import { test } from './desktop-fixture'
import { installPrintProbe } from './print-stress-probe'

const registry = createBuiltinElementRegistry()
const rowsPerPage = 30
const stressPrinter = 'Print Studio stress printer'

/** 定义打印负载与预计命中的约束。 */
interface Workload {
  barcodes?: number
  codeLength?: number
  directPages?: number
  directPdf?: boolean
  expectedError?: RegExp
  name: string
  rows?: number
}

declare global {
  /** 浏览器端配对和打印用的 SDK。 */
  interface Window {
    printStressClient: PrintClient
    printStressPairing: ReturnType<PrintClient['pair']>
  }
}

/** 创建固定分页长表格；每行保留可检查的标记。 */
function createStressTable(): ElementNode {
  return createElement(
    'table',
    {
      bindings: { rows: 'rows' },
      props: {
        boxHeightMm: 270,
        columns: Array.from({ length: 8 }, (_, index) => ({
          bind: `field${index}`,
          title: `Column ${index + 1}`,
          width: 1,
          wrap: false,
        })),
        fontSize: 8,
        heightMode: 'auto',
        padding: 0.5,
        pagination: {
          crossPage: true,
          fixedRows: true,
          repeatHeader: true,
          rowsPerPage,
        },
      },
      width: 190,
      x: 10,
      y: 10,
    },
    registry,
  )
}

/** 组合真实循环区块和表格，而非预先生成打印页。 */
function createStressInput({
  barcodes = 0,
  codeLength = 20,
  name,
  rows = 0,
}: Workload) {
  const document: PrintDocument = { name, pages: [], version: '1.0' }
  const input: PrintPayload['input'] = {}
  if (barcodes) {
    const page = createPage(210, 297, 'Barcodes')
    const barcode = createElement(
      'barcode',
      {
        height: 15,
        props: { format: 'CODE128', value: '{{ code }}' },
        width: 90,
        x: 10,
        y: 10,
      },
      registry,
    )
    page.elements = [barcode]
    document.pages.push(page)
    document.repeatGroups = [
      {
        collection: 'labels',
        columns: 2,
        direction: 'grid',
        elementIds: [barcode.id],
        gapX: 5,
        gapY: 5,
        id: 'labels',
        name: 'Labels',
        pageId: page.id,
      },
    ]
    input.labels = Array.from({ length: barcodes }, (_, index) => ({
      code: `${'ABCDEF'.repeat(Math.ceil(codeLength / 6))}${index}`.slice(
        -codeLength,
      ),
    }))
  }
  if (rows) {
    const page = createPage(210, 297, 'Table')
    page.elements = [createStressTable()]
    document.pages.push(page)
    input.rows = Array.from({ length: rows }, (_, index) =>
      Object.fromEntries(
        Array.from({ length: 8 }, (_, column) => [
          `field${column}`,
          column === 0 ? `ROW-${index}-END` : `明细 ${index + 1} / ${column}`,
        ]),
      ),
    )
  }
  return { document, input }
}

/** 生成短 HTML、长页数的对照组，单独压测直打 HTML 的 PDF 生成和查看器。 */
function createDirectHtml(pages: number): string {
  const tables = Array.from({ length: pages }, (_, page) => {
    const rows = Array.from(
      { length: rowsPerPage },
      (_, row) =>
        `<tr><td>Row ${page * rowsPerPage + row + 1}</td><td>Item ABC-123</td></tr>`,
    )
    return `<table>${rows.join('')}</table>`
  })
  return `<!doctype html>
    <style>
      @page { size: A4; margin: 8mm; }
      table:not(:last-child) { break-after: page; }
    </style>
    ${tables.join('')}`
}

/** 创建超过旧 data URL 加载范围、且重排后仍保留图像的直打 PDF。 */
async function createLargePdf(): Promise<string> {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage()
  const pixels = 1024
  const image = pdf.context.flateStream(randomBytes(pixels ** 2 * 3), {
    BitsPerComponent: 8,
    ColorSpace: 'DeviceRGB',
    Height: pixels,
    Subtype: 'Image',
    Type: 'XObject',
    Width: pixels,
  })
  const imageName = page.node.newXObject('Image', pdf.context.register(image))
  page.pushOperators(
    pushGraphicsState(),
    scale(500, 500),
    drawObject(imageName),
    popGraphicsState(),
  )
  return Buffer.from(await pdf.save()).toString('base64')
}

const workloads: Workload[] = [
  { barcodes: 150, name: '150 barcodes (control)' },
  { barcodes: 2000, name: '2000 barcodes' },
  {
    barcodes: 2000,
    codeLength: 80,
    expectedError: /content exceeds the size limit/,
    name: '2000 long barcodes (size limit)',
  },
  { name: '60-page table', rows: 1800 },
  { name: '120-page table', rows: 3600 },
  { barcodes: 2000, name: '2000 barcodes + 60-page table', rows: 1800 },
  {
    expectedError: /Document has 501 pages; the limit is 500/,
    name: '501-page table (page limit)',
    rows: 501 * rowsPerPage,
  },
  { directPages: 80, name: '80-page direct HTML' },
  { directPdf: true, name: '3 MiB direct PDF' },
]

/** 通过公开 SDK 配对，完成后关闭测试页面和临时站点。 */
async function withPrintClient(
  browser: Browser,
  workspace: Page,
  port: number,
  operation: (page: Page, origin: string) => Promise<void>,
): Promise<void> {
  const site = await serveBrowserClient()
  try {
    const page = await browser.newPage()
    try {
      await page.goto(site.url)
      await page.addScriptTag({
        content: `import { createPrintClient } from '/bridge.js'; window.printStressClient = createPrintClient({ account: 'Print stress', url: 'ws://127.0.0.1:${port}/v1' });`,
        type: 'module',
      })
      await page.waitForFunction(() => Boolean(window.printStressClient))
      await page.evaluate(() => {
        window.printStressPairing = window.printStressClient.pair()
      })
      const approval = workspace.getByRole('dialog', {
        name: '允许此网页平台连接打印客户端？',
      })
      await approval.getByRole('button', { name: '允许连接' }).click()
      await page.evaluate(() => window.printStressPairing)
      await operation(page, site.url)
    } finally {
      await page.close()
    }
  } finally {
    await site.close()
  }
}

/** 创建只含三张图片、没有文字或其他元素的打印模板。 */
function createImageWorkload(urls: string[]): PrintDocument {
  const page = createPage(100, 120, 'Images')
  page.elements = urls.map((src, index) =>
    createElement(
      'image',
      {
        height: 25,
        props: { src },
        width: 25,
        x: 10,
        y: 10 + index * 35,
      },
      registry,
    ),
  )
  return { name: 'Delayed images', pages: [page], version: '1.0' }
}

/** 仅替换三条夹具请求：立即返回响应头，分别延迟返回完整 PNG 响应体。 */
function delayedImageSetup(urls: string[]): string {
  return `(() => {
    const urls = ${JSON.stringify(urls)};
    const delays = [1000, 3000, 5000];
    const colors = ['#e00000', '#00a000', '#0000ec'];
    const images = [];
    const originalFetch = window.fetch;
    window.fetch = async (url, ...args) => {
      const index = urls.indexOf(url);
      if (index < 0) return originalFetch.call(window, url, ...args);
      const timing = { delayMs: delays[index], startedAt: performance.now() };
      images.push(timing);
      const png = document.createElement('canvas');
      png.width = png.height = 16;
      const ctx = png.getContext('2d');
      ctx.fillStyle = colors[index];
      ctx.fillRect(0, 0, 16, 16);
      const bytes = Uint8Array.from(atob(png.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
      const body = new ReadableStream({
        start(controller) {
          setTimeout(() => {
            timing.bodyReadyAt = performance.now();
            controller.enqueue(bytes);
            controller.close();
          }, timing.delayMs);
        },
      });
      return new Response(body, { headers: { 'Content-Type': 'image/png' } });
    };
    return { images, originalFetch };
  })()`
}

/** 通过浏览器 SDK 提交指定负载，并等待任务进入终态。 */
async function submitWorkload(
  page: Page,
  workload: Workload,
  printerId: string,
): Promise<PrintJob> {
  const request = createStressInput(workload)
  const html = workload.directPages
    ? createDirectHtml(workload.directPages)
    : null
  const pdfInput = workload.directPdf ? await createLargePdf() : null
  return page.evaluate(
    async ({ html, key, pdfInput, printerId, request }) => {
      const client = window.printStressClient
      const options = {
        idempotencyKey: key,
        options: { mode: 'silent' as const },
        printerId,
      }
      let job: PrintJob
      if (pdfInput) {
        job = await client.printPDF(
          Uint8Array.from(atob(pdfInput), (value) => value.charCodeAt(0)),
          options,
        )
      } else if (html) {
        job = await client.printHTML(html, options)
      } else {
        job = await client.print({ ...request, ...options })
      }
      return client.jobs.wait(job.id, { timeoutMs: 180_000 })
    },
    { html, key: workload.name, pdfInput, printerId, request },
  )
}

/** 负载报告包含任务记录和端到端探针测量。 */
type WorkloadResult = PrintProbe['metrics'] & {
  attemptMs?: number
  endToEndMs: number
  error?: string
  name: string
  pages?: number
  pdfPages?: number
  status: PrintJob['status']
}

/** 分别核验预期失败、直打和模板负载，不依赖计时阈值判断页面完整性。 */
function expectWorkload(
  workload: Workload,
  result: WorkloadResult,
  native: boolean,
): void {
  if (workload.expectedError) {
    expect.soft(result.status, result.error).toBe('failed')
    expect.soft(result.error).toMatch(workload.expectedError)
    if (workload.barcodes) expect.soft(result.barcodes).toBe(workload.barcodes)
    expect.soft(result.printCalls).toBeUndefined()
    return
  }

  expect.soft(result.status, result.error).toBe('submitted')
  expect.soft(result.printCalls).toBe(1)
  if (workload.directPdf) {
    expect.soft(result.pages).toBe(1)
    expect.soft(result.pdfReadyMs).toBeDefined()
    expect.soft(result.pdfUrlBytes).toBeLessThan(128)
    return
  }
  if (workload.directPages) {
    expect.soft(result.pages).toBe(workload.directPages)
    expect.soft(result.pdfPages).toBe(workload.directPages)
    expect.soft(result.pdfReadyMs).toBeDefined()
    return
  }

  const barcodes = workload.barcodes ?? 0
  const rows = workload.rows ?? 0
  const pages = Math.ceil(barcodes / 28) + rows / rowsPerPage
  expect.soft(result.barcodes).toBe(barcodes)
  expect.soft(result.rows).toBe(rows)
  expect.soft(result.uniqueRows).toBe(rows)
  expect.soft(result.pages).toBe(pages)
  expect.soft(result.outputUrlBytes).toBeLessThan(128)
  if (!native) expect.soft(result.pdfPages).toBe(pages)
}

test.skip(
  process.env.PRINT_STUDIO_STRESS !== '1',
  'Opt-in print workload and deadline checks',
)

test('stresses default print render and submission deadlines', async ({
  browser,
  desktop,
}, testInfo) => {
  test.setTimeout(10 * 60_000)
  const nativePrinter = process.env.PRINT_STUDIO_E2E_PRINTER
  const printerId = nativePrinter ?? stressPrinter
  const workspace = await desktop.app.firstWindow()
  const preferences = await workspace.evaluate(() =>
    window.desktop.getPrintPreferences(),
  )
  expect(preferences).toMatchObject({
    maxPages: 2000,
    renderTimeoutMs: 60_000,
    submitTimeoutMs: 30_000,
  })
  await installPrintProbe(desktop.app, printerId, Boolean(nativePrinter))
  expect(
    await workspace.evaluate(() => window.desktop.listPrinters(true)),
  ).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: printerId })]),
  )

  const results: WorkloadResult[] = []
  try {
    await withPrintClient(browser, workspace, desktop.port, async (page) => {
      /** 通过网页协议真实入队，读取任务终态、分段耗时及实际生成的 PDF 页数。 */
      async function run(
        workload: Workload,
        fault: PrintFault = null,
      ): Promise<WorkloadResult> {
        await desktop.app.evaluate((_electron, fault) => {
          globalThis.printStressProbe = { fault, metrics: {} }
        }, fault)
        const started = performance.now()
        const job = await submitWorkload(page, workload, printerId)
        const endToEndMs = Math.round(performance.now() - started)
        const detail = await workspace.evaluate(
          (id) => window.desktop.getJobDetail(id),
          job.id,
        )
        const { metrics, pdf } = await desktop.app.evaluate(
          () => globalThis.printStressProbe,
        )
        const attempt = detail?.attempts.at(-1)
        const pdfDocument = pdf
          ? await PDFDocument.load(Buffer.from(pdf, 'base64'))
          : undefined
        const result: WorkloadResult = {
          ...metrics,
          attemptMs: attempt?.durationMs,
          endToEndMs,
          error: job.error,
          name: workload.name,
          pages: attempt?.pages,
          pdfPages: pdfDocument?.getPageCount(),
          status: job.status,
        }
        results.push(result)
        console.log(JSON.stringify(result))
        return result
      }

      for (const workload of workloads) {
        await test.step(workload.name, async () => {
          const checksPageLimit = workload.rows === 501 * rowsPerPage
          if (checksPageLimit) {
            await workspace.evaluate(
              (value) => window.desktop.setPrintPreferences(value),
              {
                ...preferences,
                maxPages: 500,
              },
            )
          }
          try {
            const result = await run(workload)
            expectWorkload(workload, result, Boolean(nativePrinter))
          } finally {
            if (checksPageLimit) {
              await workspace.evaluate(
                (value) => window.desktop.setPrintPreferences(value),
                preferences,
              )
            }
          }
        })
      }
      for (const fault of ['render', 'submit'] as const) {
        const result = await run(
          { barcodes: 1, name: `missing ${fault} callback` },
          fault,
        )
        expect
          .soft(result.status)
          .toBe(fault === 'render' ? 'failed' : 'unknown')
        expect
          .soft(result.error)
          .toBe(
            fault === 'render'
              ? 'Rendering timed out'
              : 'System print request timed out',
          )
        expect
          .soft(result.attemptMs)
          .toBeGreaterThanOrEqual((fault === 'render' ? 60_000 : 30_000) - 50)
        if (fault === 'render') expect.soft(result.printCalls).toBeUndefined()
        else expect.soft(result.printCalls).toBe(1)
      }
      const recovery = await run({
        barcodes: 1,
        name: 'recovery after timeouts',
      })
      expect(recovery.status, recovery.error).toBe('submitted')
    })
  } finally {
    await testInfo.attach('print-stress-results', {
      body: JSON.stringify(
        { results, submitMode: nativePrinter ? 'native' : 'printToPDF' },
        null,
        2,
      ),
      contentType: 'application/json',
    })
  }
})

test('waits for delayed image bodies before printing', async ({
  browser,
  desktop,
}, testInfo) => {
  const workspace = await desktop.app.firstWindow()
  // 该用例需要检查实际生成的 PDF，始终使用 Chromium 而非系统打印机。
  await installPrintProbe(desktop.app, stressPrinter, false)
  await workspace.evaluate(() => window.desktop.listPrinters(true))
  await withPrintClient(
    browser,
    workspace,
    desktop.port,
    async (page, origin) => {
      const urls = [1, 3, 5].map((seconds) => `${origin}/image-${seconds}.png`)
      const document = createImageWorkload(urls)

      /** 使用同一图片模板验证网络隔离和可用图片的等待行为。 */
      async function printImages(imageSetup?: string) {
        await desktop.app.evaluate((_electron, setup) => {
          globalThis.printStressProbe = {
            fault: null,
            imageSetup: setup,
            metrics: {},
          }
        }, imageSetup)
        const started = performance.now()
        const job = await page.evaluate(
          async ({ controlled, document, printerId }) => {
            const client = window.printStressClient
            const job = await client.print({
              document,
              idempotencyKey: controlled
                ? 'delayed-image-fixtures'
                : 'isolated-external-images',
              input: {},
              options: { mode: 'silent' },
              printerId,
            })
            return client.jobs.wait(job.id, { timeoutMs: 20_000 })
          },
          {
            controlled: Boolean(imageSetup),
            document,
            printerId: stressPrinter,
          },
        )
        const endToEndMs = Math.round(performance.now() - started)
        const probe = await desktop.app.evaluate(
          () => globalThis.printStressProbe,
        )
        return { endToEndMs, job, probe }
      }

      const blockedRequests: string[] = []
      await desktop.app.evaluate(({ session }, urls) => {
        const requests = session.fromPartition('print-renderer').webRequest
        requests.onErrorOccurred({ urls }, ({ error, url }) => {
          globalThis.printStressProbe.blockedRequests ??= []
          if (error === 'net::ERR_BLOCKED_BY_CLIENT') {
            globalThis.printStressProbe.blockedRequests.push(url)
          }
        })
      }, urls)
      try {
        const blocked = await printImages()
        expect(blocked.job.status, blocked.job.error).toBe('failed')
        expect(blocked.probe.metrics.printCalls).toBeUndefined()
        expect(blocked.probe.blockedRequests).toContain(urls[0])
        blockedRequests.push(...(blocked.probe.blockedRequests ?? []))
      } finally {
        await desktop.app.evaluate(({ session }) => {
          session
            .fromPartition('print-renderer')
            .webRequest.onErrorOccurred(null)
        })
      }

      const delayed = await printImages(delayedImageSetup(urls))
      const { images = [], metrics, pdf } = delayed.probe
      expect(delayed.job.status, delayed.job.error).toBe('submitted')
      expect(images.map(({ delayMs }) => delayMs)).toEqual([1000, 3000, 5000])
      const starts = images.map(({ startedAt }) => startedAt)
      const firstStartedAt = Math.min(...starts)
      expect(Math.max(...starts)).toBeLessThan(
        images[0].bodyReadyAt ?? -Infinity,
      )
      for (const image of images) {
        expect(image.bodyReadyAt).toBeGreaterThanOrEqual(
          image.startedAt + image.delayMs - 5,
        )
        expect(metrics.imageRenderReadyAt).toBeGreaterThanOrEqual(
          image.bodyReadyAt ?? Infinity,
        )
      }
      expect(delayed.endToEndMs).toBeGreaterThanOrEqual(5000)
      expect(metrics.inlineImages).toBe(3)
      expect(metrics.imageBodiesBeforePrint).toBe(3)
      expect(metrics.printCalls).toBe(1)
      expect(pdf).toBeDefined()
      const documentPdf = await PDFDocument.load(
        Buffer.from(pdf ?? '', 'base64'),
      )
      expect(documentPdf.getPageCount()).toBe(1)
      const imageSubtype = PDFName.of('Subtype')
      const pdfImages = documentPdf.context
        .enumerateIndirectObjects()
        .filter(
          ([, object]) =>
            object instanceof PDFRawStream &&
            object.dict.get(imageSubtype) === PDFName.of('Image'),
        )
      expect(pdfImages).toHaveLength(3)

      const summary = {
        blockedRequests: blockedRequests.length,
        endToEndMs: delayed.endToEndMs,
        images: images.map(({ bodyReadyAt, delayMs, startedAt }) => ({
          delayMs,
          readyAfterMs: Math.round((bodyReadyAt ?? 0) - firstStartedAt),
          startedAfterMs: Math.round(startedAt - firstStartedAt),
        })),
        outputLoadMs: metrics.outputLoadMs,
        pdfImages: pdfImages.length,
        printToPdfMs: metrics.submitMs,
        renderMs: metrics.renderMs,
      }
      console.log(JSON.stringify(summary))
      await testInfo.attach('delayed-image-results', {
        body: JSON.stringify(summary, null, 2),
        contentType: 'application/json',
      })
    },
  )
})

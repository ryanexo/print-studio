import type { PrintClient, PrintDocument, PrintJob } from '@printstack/bridge'
import type { BrowserContext, Page } from 'playwright'

import { expect } from '@playwright/test'

import { serveBrowserClient } from './browser-client-site'
import { test } from './desktop-fixture'
import { installPrintProbe } from './print-stress-probe'

const printerId = 'Print Studio queue test printer'
const connectionCount = 8
const producerCount = 4
const capacity = 500
const callbackDelayMs = 5
const sharedOfferDocument: PrintDocument = {
  pages: [{ elements: [], height: 60, id: 'page', width: 90 }],
}
const enumerationDelayMs = 150

/** 观察真实队列页的主线程长任务，不替换渲染逻辑。 */
async function observeWorkspace(page: Page) {
  await page
    .getByRole('navigation', { name: '主菜单' })
    .getByRole('button', { exact: true, name: '打印任务' })
    .click()
  await expect(
    page.getByRole('heading', { name: '进行中任务' }).first(),
  ).toBeVisible()
  return page.evaluateHandle(() => {
    const durations: number[] = []
    const observer = new PerformanceObserver((batch) => {
      durations.push(...batch.getEntries().map((entry) => entry.duration))
    })
    observer.observe({ type: 'longtask' })
    return { durations, observer }
  })
}

interface Offer {
  copies?: number
  key: string
  printerId?: string
}

type Response =
  | { code: string; key: string; ms: number }
  | { job: PrintJob; key: string; ms: number }

declare global {
  interface Window {
    queueTestClient: PrintClient
    queueTestPairing: ReturnType<PrintClient['pair']>
  }
}

/** 通过真实 SDK 打开独立连接；同一上下文可复用已经授予的凭据。 */
async function openProducer(
  context: BrowserContext,
  origin: string,
  port: number,
  account: string,
  workspace?: Page,
): Promise<Page> {
  const page = await context.newPage()
  await page.goto(origin)
  await page.addScriptTag({
    content: `import { createPrintClient } from '/bridge.js'; window.queueTestClient = createPrintClient(${JSON.stringify({ account, url: `ws://127.0.0.1:${port}/v1` })});`,
    type: 'module',
  })
  await page.waitForFunction(() => Boolean(window.queueTestClient))
  if (workspace) {
    await page.evaluate(() => {
      window.queueTestPairing = window.queueTestClient.pair()
    })
    await workspace
      .getByRole('dialog', { name: '允许此网页平台连接打印客户端？' })
      .getByRole('button', { name: '允许连接' })
      .click()
    await page.evaluate(() => window.queueTestPairing)
  } else {
    await page.evaluate(() => window.queueTestClient.connect())
  }
  expect(await page.evaluate(() => window.queueTestClient.state)).toBe('ready')
  return page
}

/** 同时投递当前批次，记录入队确认或 SDK 返回的背压错误。 */
async function offer(page: Page, entries: Offer[]): Promise<Response[]> {
  return page.evaluate(
    ({ document, entries, printerId }) =>
      Promise.all(
        entries.map(async ({ copies, key, printerId: destination }) => {
          const started = performance.now()
          try {
            const job = await window.queueTestClient.print({
              copies,
              document,
              idempotencyKey: key,
              input: {},
              options: { mode: 'silent' },
              printerId: destination ?? printerId,
            })
            return { job, key, ms: performance.now() - started }
          } catch (error) {
            const code =
              error instanceof Error && 'code' in error
                ? String(error.code)
                : String(error)
            return { code, key, ms: performance.now() - started }
          }
        }),
      ),
    { document: sharedOfferDocument, entries, printerId },
  )
}

/** 多连接同时投递，小窗口持续投递与突发投递共用同一入口。 */
async function offerAll(
  pages: Page[],
  entries: Offer[][],
): Promise<Response[]> {
  return (
    await Promise.all(pages.map((page, index) => offer(page, entries[index])))
  ).flat()
}

/** 统计接收结果；耗时从 SDK 调用到入队响应，不含实际打印。 */
function summarize(responses: Response[]) {
  const counts: Record<string, number> = {}
  const durations: number[] = []
  for (const response of responses) {
    const key = 'code' in response ? response.code : 'accepted'
    counts[key] = (counts[key] ?? 0) + 1
    if ('job' in response) {
      durations.push(response.ms)
    }
  }
  durations.sort((a, b) => a - b)
  const percentile = (fraction: number) =>
    Math.round(durations[Math.ceil(durations.length * fraction) - 1] ?? 0)
  return { counts, p50Ms: percentile(0.5), p95Ms: percentile(0.95) }
}

/** 创建每个连接均为唯一的数据，避免把幂等重试计入容量。 */
function uniqueOffers(prefix: string, count: number): Offer[][] {
  return Array.from({ length: connectionCount }, (_, connection) =>
    Array.from({ length: count }, (_, index) => ({
      key: `${prefix}-${connection}-${index}`,
    })),
  )
}

test.skip(process.env.PRINT_STUDIO_STRESS !== '1', 'Opt-in print queue load')

test('applies backpressure and drains a full multi-connection print queue', async ({
  browser,
  desktop,
}, testInfo) => {
  test.setTimeout(240_000)
  const workspace = await desktop.app.firstWindow()
  await installPrintProbe(desktop.app, printerId, false, {
    callbackDelayMs,
    enumerationDelayMs,
  })
  // 持有首件回调时，将执行器等待上限放宽；不改变 WebSocket 或队列容量。
  const preferences = await workspace.evaluate(() =>
    window.desktop.getPrintPreferences(),
  )
  await workspace.evaluate(
    (value) => window.desktop.setPrintPreferences(value),
    { ...preferences, submitTimeoutMs: 120_000 },
  )
  const site = await serveBrowserClient()
  const contexts: BrowserContext[] = []
  const pages: Page[] = []
  try {
    for (let index = 0; index < producerCount; index++) {
      const context = await browser.newContext()
      contexts.push(context)
      const account = `Queue producer ${index + 1}`
      pages.push(
        await openProducer(context, site.url, desktop.port, account, workspace),
      )
      pages.push(await openProducer(context, site.url, desktop.port, account))
    }
    const info = await workspace.evaluate(() => window.desktop.serverInfo())
    expect(info).toMatchObject({
      connections: connectionCount,
      trusts: { length: producerCount },
    })

    await desktop.app.evaluate(() =>
      globalThis.controlPrintQueueProbe(true, false),
    )
    const [head] = await offer(pages[0], [{ key: 'held-head' }])
    expect(head).toHaveProperty('job')
    if (!('job' in head)) {
      throw new Error(`Could not enqueue first job: ${head.code}`)
    }
    const headId = head.job.id
    await expect
      .poll(() =>
        desktop.app.evaluate(
          () => globalThis.printStressProbe.metrics.pendingPrintCalls,
        ),
      )
      .toBe(1)

    // 不存在的显式设备必须重新枚举；延长共享枚举以测量 RPC 背压。
    await desktop.app.evaluate(() =>
      globalThis.controlPrintQueueProbe(true, true),
    )
    const burstStarted = performance.now()
    const burstOffers = uniqueOffers('burst', 32).map((entries) =>
      entries.map((entry) => ({
        ...entry,
        printerId: 'missing-stress-printer',
      })),
    )
    const burst = await offerAll(pages, burstOffers)
    const burstMs = Math.round(performance.now() - burstStarted)
    const burstSummary = summarize(burst)
    expect(burstSummary.counts.PRINTER_UNAVAILABLE).toBeGreaterThan(0)
    expect(burstSummary.counts.SERVER_BUSY).toBeGreaterThan(0)
    expect(Object.keys(burstSummary.counts).sort()).toEqual([
      'PRINTER_UNAVAILABLE',
      'SERVER_BUSY',
    ])
    expect(
      burstSummary.counts.PRINTER_UNAVAILABLE + burstSummary.counts.SERVER_BUSY,
    ).toBe(256)

    await desktop.app.evaluate(() =>
      globalThis.controlPrintQueueProbe(true, false),
    )
    const responsiveness = await observeWorkspace(workspace)
    const fillStarted = performance.now()
    const rejectedKeys = new Set(
      burst.flatMap((response) =>
        'code' in response && response.code === 'SERVER_BUSY'
          ? [response.key]
          : [],
      ),
    )
    const deferredOffers = uniqueOffers('burst', 32).map((entries) =>
      entries.filter(({ key }) => rejectedKeys.has(key)),
    )
    const successful: Response[] = [head]
    let batch = 0
    while (successful.length < capacity) {
      // 每连接最多并发两个请求，总共不超过默认方法并发窗口 16。
      const pending = Math.min(16, capacity - successful.length)
      const requests = uniqueOffers(`fill-${batch++}`, 2).map(
        (entries, index) =>
          entries
            .slice(0, Math.max(0, pending - index * 2))
            .map((entry) => deferredOffers[index].shift() ?? entry),
      )
      const responses = await offerAll(pages, requests)
      expect(responses.filter((response) => 'code' in response)).toEqual([])
      successful.push(...responses)
    }
    const fillMs = Math.round(performance.now() - fillStarted)
    const workspaceLongTasks = await responsiveness.evaluate(
      ({ durations, observer }) => {
        durations.push(...observer.takeRecords().map((entry) => entry.duration))
        observer.disconnect()
        return { count: durations.length, longestMs: Math.max(0, ...durations) }
      },
    )
    await responsiveness.dispose()
    expect(deferredOffers.every((offers) => offers.length === 0)).toBe(true)
    const fillSummary = summarize(successful.slice(1))
    console.log(
      JSON.stringify({
        burst: burstSummary,
        fill: fillSummary,
        fillMs,
        queuedCapacity: capacity,
        workspaceLongTasks,
      }),
    )
    const filled = await workspace.evaluate(() => window.desktop.listJobs())
    expect(filled).toHaveLength(capacity)
    expect(filled.filter(({ status }) => status === 'queued')).toHaveLength(
      capacity - 1,
    )
    expect(
      filled
        .filter(({ status }) => status === 'submitting')
        .map(({ id }) => id),
    ).toEqual([headId])
    const acceptedIds = successful.flatMap((response) =>
      'job' in response ? [response.job.id] : [],
    )
    expect(new Set(acceptedIds).size).toBe(capacity)
    expect(filled.map(({ id }) => id).sort()).toEqual([...acceptedIds].sort())

    const queueRows = workspace.locator('[data-job-list] tr[data-job-id]')
    await expect(queueRows).toHaveCount(20)
    await queueRows.nth(1).locator('label.t-checkbox').click()
    const pagination = workspace.locator('[data-queue-pagination]')
    await pagination.getByText('2', { exact: true }).click()
    await expect(queueRows.first()).toHaveAttribute(
      'data-job-id',
      filled.find(({ queuePosition }) => queuePosition === 21)?.id ?? '',
    )
    await queueRows.first().locator('label.t-checkbox').click()
    await expect(workspace.getByText('其中 1 项在其他页')).toBeVisible()
    await pagination.getByText('1', { exact: true }).click()
    await expect(queueRows.nth(1).getByRole('checkbox')).toBeChecked()

    const excess = await offerAll(pages, uniqueOffers('overflow', 2))
    expect(summarize(excess).counts).toEqual({ QUEUE_FULL: 16 })
    const [duplicate, conflict] = await offer(pages[1], [
      { key: 'held-head' },
      { copies: 2, key: 'held-head' },
    ])
    expect(duplicate).toMatchObject({ job: { id: headId } })
    expect(conflict).toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
    const denial = await pages[2].evaluate(async (id) => {
      try {
        await window.queueTestClient.jobs.get(id)
        return 'read'
      } catch (error) {
        return error instanceof Error && 'code' in error
          ? String(error.code)
          : String(error)
      }
    }, headId)
    expect(denial).toBe('JOB_NOT_FOUND')
    const [otherOwnerOffer] = await offer(pages[2], [{ key: 'held-head' }])
    expect(otherOwnerOffer).toMatchObject({
      code: 'QUEUE_FULL',
    })
    const serverStatus = await workspace.evaluate(() =>
      window.desktop.serverInfo(),
    )
    expect(serverStatus).toMatchObject({ connections: connectionCount })

    // 同一授权的另一连接断开再重连，确认满载拒绝和入队回执都不会丢失。
    await pages[1].evaluate(async () => {
      window.queueTestClient.disconnect()
      await window.queueTestClient.connect()
    })
    const [replayed] = await offer(pages[1], [{ key: 'held-head' }])
    expect(replayed).toMatchObject({ job: { id: headId } })

    const beforeDrain = await workspace.evaluate(() =>
      window.desktop.listJobs(),
    )
    expect(
      beforeDrain.map(({ id, queuePosition }) => [id, queuePosition]),
    ).toEqual(filled.map(({ id, queuePosition }) => [id, queuePosition]))
    const drainStarted = performance.now()
    await desktop.app.evaluate(() =>
      globalThis.controlPrintQueueProbe(false, false),
    )
    await expect
      .poll(
        async () => {
          const jobs = await workspace.evaluate(() => window.desktop.listJobs())
          return jobs.filter(({ status }) => status === 'submitted').length
        },
        { intervals: [500, 1000, 2000], timeout: 180_000 },
      )
      .toBe(capacity)
    const drainMs = Math.round(performance.now() - drainStarted)
    const terminal = await workspace.evaluate(() => window.desktop.listJobs())
    expect(terminal.map(({ id }) => id).sort()).toEqual([...acceptedIds].sort())
    // 工作区队列位置记录实际入队顺序；持久化任务首次渲染时间应当非递减。
    const order = [...beforeDrain].sort(
      (a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0),
    )
    const starts = new Map(terminal.map(({ id, startedAt }) => [id, startedAt]))
    const orderedStarts = order.map(({ id }) => starts.get(id) ?? 0)
    expect(orderedStarts[0]).toBeGreaterThan(0)
    expect(orderedStarts).toEqual([...orderedStarts].sort((a, b) => a - b))
    const metrics = await desktop.app.evaluate(
      () => globalThis.printStressProbe.metrics,
    )
    expect(metrics).toMatchObject({
      peakParallelPrintCalls: 1,
      pendingPrintCalls: 0,
      printCalls: capacity,
    })

    // 终态记录可腾出容量；用原来被拒绝的键重试，不能重复打印既有任务。
    const { key } = excess[0]
    const [retried] = await offer(pages[0], [{ key }])
    expect(retried).toHaveProperty('job')
    if (!('job' in retried)) {
      throw new Error(`Retry failed: ${retried.code}`)
    }
    const retriedStatus = await pages[0].evaluate(async (id) => {
      const job = await window.queueTestClient.jobs.wait(id, {
        timeoutMs: 10_000,
      })
      return job.status
    }, retried.job.id)
    expect(retriedStatus).toBe('submitted')
    const history = await workspace.evaluate(() => window.desktop.listJobs())
    expect(history).toHaveLength(capacity)
    expect(history.some(({ id }) => id === headId)).toBe(false)
    const [receipt] = await offer(pages[0], [{ key: 'held-head' }])
    expect(receipt).toMatchObject({ job: { id: headId, status: 'submitted' } })
    expect(
      await desktop.app.evaluate(
        () => globalThis.printStressProbe.metrics.printCalls,
      ),
    ).toBe(capacity + 1)

    const summary = {
      burst: {
        ...burstSummary,
        elapsedMs: burstMs,
        simulatedPrinterEnumerationMs: enumerationDelayMs,
      },
      connections: connectionCount,
      drain: {
        elapsedMs: drainMs,
        peakParallelPrintCalls: metrics.peakParallelPrintCalls,
        simulatedPrintCallbackMs: callbackDelayMs,
        submitted: capacity,
      },
      fill: {
        ...fillSummary,
        elapsedMs: fillMs,
        retriedServerBusy: rejectedKeys.size,
      },
      overflow: summarize(excess).counts,
      printerEnumerations: metrics.printerEnumerations,
      producers: producerCount,
      workspaceLongTasks,
    }
    console.log(JSON.stringify(summary))
    await testInfo.attach('multi-connection-queue-results', {
      body: JSON.stringify(summary, null, 2),
      contentType: 'application/json',
    })
  } finally {
    await desktop.app.evaluate(() =>
      globalThis.controlPrintQueueProbe(false, false),
    )
    await Promise.all(contexts.map((context) => context.close()))
    await site.close()
  }
})

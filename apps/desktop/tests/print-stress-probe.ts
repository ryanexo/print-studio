import type { BrowserWindow, WebContents } from 'electron'
import type { ElectronApplication } from 'playwright'

/** 可注入的打印阶段超时。 */
export type PrintFault = 'render' | 'submit' | null

/** 单个任务的压测观测值。 */
export interface PrintProbe {
  blockedRequests?: string[]
  fault: PrintFault
  images?: ImageTiming[]
  imageSetup?: string
  metrics: Partial<{
    barcodes: number
    htmlBytes: number
    imageBodiesBeforePrint: number
    imageRenderReadyAt: number
    inlineImages: number
    outputLoadMs: number
    outputUrlBytes: number
    pdfGenerationMs: number
    pdfReadyMs: number
    pdfUrlBytes: number
    peakParallelPrintCalls: number
    pendingPrintCalls: number
    printCalls: number
    printerEnumerations: number
    renderLoadMs: number
    renderMs: number
    rows: number
    submitMs: number
    uniqueRows: number
  }>
  pdf?: string
}

/** 单张合成图片的请求与数据交付时间，均使用渲染页的单调时钟。 */
interface ImageTiming {
  bodyReadyAt?: number
  delayMs: number
  startedAt: number
}

declare global {
  var printStressProbe: PrintProbe
  var controlPrintQueueProbe: (hold: boolean, slowEnumeration: boolean) => void
}

/** 保留真实窗口、渲染及队列，只在未选择测试设备时替代系统打印回调。 */
export async function installPrintProbe(
  app: ElectronApplication,
  printer: string,
  native: boolean,
  queue?: { callbackDelayMs: number; enumerationDelayMs: number },
): Promise<void> {
  await app.evaluate(
    ({ app: electronApp }, { native, printer, queue }) => {
      let pendingPrintCalls = 0
      let enumerationDelayMs = queue?.enumerationDelayMs ?? 0
      if (queue) {
        globalThis.controlPrintQueueProbe = (hold, slowEnumeration) => {
          globalThis.printStressProbe.fault = hold ? 'submit' : null
          enumerationDelayMs = slowEnumeration ? queue.enumerationDelayMs : 0
          if (!hold) {
            releaseHeldSubmissions()
          }
        }
      }
      const held: (() => void)[] = []
      /** 只释放已到达打印端的测试回调。 */
      function releaseHeldSubmissions(): void {
        for (const finish of held.splice(0)) {
          finish()
        }
      }
      /** 记录模板窗口的加载及模板渲染阶段。 */
      function observeRender(window: BrowserWindow): void {
        const contents = window.webContents
        const execute = contents.executeJavaScript.bind(contents)
        const loadFile = window.loadFile.bind(window)
        window.loadFile = async (path, options) => {
          if (!path.endsWith('render.html')) return loadFile(path, options)
          const started = performance.now()
          await loadFile(path, options)
          globalThis.printStressProbe.metrics.renderLoadMs =
            performance.now() - started
        }
        contents.executeJavaScript = async (code, gesture) => {
          if (!code.includes('window.renderPrintDocument('))
            return execute(code, gesture)
          const probe = globalThis.printStressProbe
          const { fault, imageSetup, metrics } = probe
          if (fault === 'render') return new Promise<never>(() => {})
          const started = performance.now()
          let result: { content?: string }
          try {
            if (imageSetup) {
              const measured: {
                images: ImageTiming[]
                renderReadyAt: number
                result: { content?: string }
              } = await execute(
                `
                (async () => {
                  const fixture = ${imageSetup};
                  try {
                    const result = await (${code});
                    return { images: fixture.images, renderReadyAt: performance.now(), result };
                  } finally {
                    window.fetch = fixture.originalFetch;
                  }
                })()
              `,
                gesture,
              )
              probe.images = measured.images
              metrics.imageRenderReadyAt = measured.renderReadyAt
              result = measured.result
            } else {
              result = await execute(code, gesture)
            }
          } finally {
            metrics.renderMs = performance.now() - started
          }
          if (result.content) {
            metrics.htmlBytes = Buffer.byteLength(result.content)
            if (imageSetup) {
              metrics.inlineImages = (
                result.content.match(/<img\b[^>]*\bsrc="data:image\/png;/g) ??
                []
              ).length
            }
            metrics.barcodes = (result.content.match(/<svg\b/g) ?? []).length
            const rows = Array.from(
              result.content.matchAll(/ROW-\d+-END/g),
              ([marker]) => marker,
            )
            metrics.rows = rows.length
            metrics.uniqueRows = new Set(rows).size
          }
          return result
        }
      }

      /** 记录产物导航、PDF 查看器就绪以及 Chromium 生成的 PDF。 */
      function observeOutput(window: BrowserWindow): void {
        const contents = window.webContents
        const load = window.loadURL.bind(window)
        const printToPDF = contents.printToPDF.bind(contents)

        window.loadURL = async (url, options) => {
          if (!new URL(url).hostname.endsWith('.print-content.invalid'))
            return load(url, options)
          const { metrics } = globalThis.printStressProbe
          const started = performance.now()
          if (url.endsWith('/output.pdf')) {
            const events: import('node:events').EventEmitter = contents
            events.once('-pdf-ready-to-print', () => {
              metrics.pdfReadyMs = performance.now() - started
            })
            metrics.pdfUrlBytes = Buffer.byteLength(url)
            return load(url, options)
          }
          metrics.outputUrlBytes = Buffer.byteLength(url)
          try {
            await load(url, options)
          } finally {
            metrics.outputLoadMs = performance.now() - started
          }
        }
        contents.printToPDF = async (options) => {
          const probe = globalThis.printStressProbe
          const started = performance.now()
          try {
            const pdf = await printToPDF(options)
            probe.pdf = pdf.toString('base64')
            return pdf
          } finally {
            probe.metrics.pdfGenerationMs = performance.now() - started
          }
        }
      }

      /** 测量提交阶段；无专用设备时仅模拟系统回调。 */
      function observeSubmission(contents: WebContents): void {
        const print = contents.print.bind(contents)
        const printToPDF = contents.printToPDF.bind(contents)
        if (!native) {
          contents.getPrintersAsync = async () => {
            if (queue) {
              const { metrics } = globalThis.printStressProbe
              metrics.printerEnumerations =
                (metrics.printerEnumerations ?? 0) + 1
              if (enumerationDelayMs > 0) {
                await new Promise<void>((resolve) =>
                  setTimeout(resolve, enumerationDelayMs),
                )
              }
            }
            return [
              {
                description: '',
                displayName: printer,
                isDefault: true,
                name: printer,
                options: {},
                status: 0,
              },
            ]
          }
        }
        contents.print = (options, callback) => {
          const probe = globalThis.printStressProbe
          probe.metrics.printCalls = (probe.metrics.printCalls ?? 0) + 1
          if (probe.imageSetup) {
            probe.metrics.imageBodiesBeforePrint =
              probe.images?.filter((image) => image.bodyReadyAt !== undefined)
                .length ?? 0
          }
          if (!queue && probe.fault === 'submit') {
            return
          }
          const started = performance.now()
          const finish: NonNullable<typeof callback> = (success, reason) => {
            probe.metrics.submitMs = performance.now() - started
            callback?.(success, reason)
          }
          if (queue) {
            pendingPrintCalls++
            probe.metrics.pendingPrintCalls = pendingPrintCalls
            probe.metrics.peakParallelPrintCalls = Math.max(
              probe.metrics.peakParallelPrintCalls ?? 0,
              pendingPrintCalls,
            )
            const done = () => {
              pendingPrintCalls--
              probe.metrics.pendingPrintCalls = pendingPrintCalls
              finish(true, '')
            }
            if (probe.fault === 'submit') {
              held.push(done)
            } else {
              setTimeout(done, queue.callbackDelayMs)
            }
            return
          }
          if (native) {
            print(options, finish)
            return
          }
          if (contents.getURL().endsWith('/output.pdf')) {
            setImmediate(() => finish(true, ''))
            return
          }
          void printToPDF({
            margins: { bottom: 0, left: 0, right: 0, top: 0 },
            preferCSSPageSize: true,
            printBackground: true,
          }).then(
            (pdf) => {
              probe.pdf = pdf.toString('base64')
              finish(true, '')
            },
            (error: unknown) => finish(false, String(error)),
          )
        }
      }

      globalThis.printStressProbe = { fault: null, metrics: {} }
      electronApp.on('browser-window-created', (_event, window) => {
        observeRender(window)
        observeSubmission(window.webContents)
        observeOutput(window)
      })
    },
    { native, printer, queue },
  )
}

import type { PrintSettings } from '@printstack/print-client/contracts'
import type { BrowserWindow } from 'electron'

import {
  DEFAULT_PRINT_LIMITS,
  isRecord,
} from '@printstack/print-client/contracts'
import { session } from 'electron'
import { once } from 'node:events'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { v7 as uuidv7 } from 'uuid'

import type { PrinterInfo, PrintRequest } from '@/shared/contracts'

import type { PreparedPrint, PrintExecutor } from '../../core/queue'
import type { createWindowManager } from '../../interaction/window-manager'

import {
  PrintCanceledError,
  PrintPageSelectionError,
  PrintPreparationError,
} from '../../core/queue'
import { PDF_PRINT_PARTITION } from '../../interaction/window-registry'
import { getDefaultPrinter } from './default-printer'
import { composePrintPdf } from './print-pdf'
import { openPrinterPreferences } from './printer-preferences'

/** 渲染窗口与打印输出窗口的固定复用 ID。 */
const RENDER_WINDOW_ID = 'print:render'
const OUTPUT_WINDOW_ID = 'print:output'
const PDF_WINDOW_ID = 'print:pdf'
const PDF_VIEWER_URL = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/'

/** 打印机列表缓存时长；手动刷新穿透缓存。 */
const PRINTERS_TTL_MS = 5000

/** 默认打印机读取结果的缓存时长。 */
const DEFAULT_PRINTER_TTL_MS = 30_000

/** 渲染产物的默认字节上限，独立于提交请求的 maxJobBytes。 */
const DEFAULT_MAX_RENDER_BYTES = 20 * 1024 * 1024

/** 执行器的超时与产物上限配置；各值为毫秒或字节的正整数。 */
export interface ElectronExecutorOptions {
  /** 对实际渲染形成的页面应用上限，包括直打和自动分页。 */
  maxPages?: number
  /** 渲染产物允许的最大 UTF-8 字节数，默认 20 MiB。 */
  maxRenderBytes?: number
  /** 在向设备提交前，使用预览交互确认已渲染的产物。 */
  preview: PrintExecutor<ElectronPreparedPrint>['preview']
  /** 在每个执行阶段开始时读取最新的超时。 */
  readTiming?: () => Pick<
    ElectronExecutorOptions,
    'renderTimeoutMs' | 'submitTimeoutMs'
  >
  /** 渲染窗口加载与执行渲染的最长时间（毫秒），默认 60000。 */
  renderTimeoutMs?: number
  /** 等待系统打印队列接收的最长时间（毫秒），默认 30000。 */
  submitTimeoutMs?: number
  /** 渲染入口所在的 UI 产物根目录，用于放行打包内的本地文件；默认取渲染入口所在目录。 */
  uiDirectory?: string
}

/** 校验并解析执行器超时配置。 */
function resolveExecutorTiming(
  options: Pick<ElectronExecutorOptions, 'renderTimeoutMs' | 'submitTimeoutMs'>,
): {
  renderTimeoutMs: number
  submitTimeoutMs: number
} {
  const renderTimeoutMs = options.renderTimeoutMs ?? 60_000
  const submitTimeoutMs = options.submitTimeoutMs ?? 30_000
  for (const value of [renderTimeoutMs, submitTimeoutMs]) {
    if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
      throw new RangeError('Executor timeouts must be positive integers')
    }
  }
  return { renderTimeoutMs, submitTimeoutMs }
}

/** Electron 在部分版本附带默认打印机标记；缺失或存疑时回退系统查询。 */
interface ElectronPrinterInfo extends Electron.PrinterInfo {
  isDefault?: boolean
}

/** 校验并解析渲染产物字节上限。 */
function positiveRenderLimit(limit: number, label: string): number {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError(`${label} must be a positive integer`)
  }
  return limit
}

/** 创建基于 Electron 和系统打印队列的打印执行器。 */
export function createElectronExecutor(
  renderFile: string,
  onError: (error: unknown) => void = console.error,
  windows: Pick<
    ReturnType<typeof createWindowManager>,
    'create' | 'destroy' | 'getNative'
  >,
  options: ElectronExecutorOptions,
): PrintExecutor<ElectronPreparedPrint> & {
  dispose(): void
  /** 枚举系统打印机；`refresh` 为 `true` 时穿透列表缓存。 */
  listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
  openPrinterPreferences(printerName: string): Promise<void>
} {
  const defaultTiming = resolveExecutorTiming(options)
  const timingProvider = options.readTiming
  const readTiming = timingProvider
    ? () => resolveExecutorTiming(timingProvider())
    : () => defaultTiming
  const maxRenderBytes = positiveRenderLimit(
    options.maxRenderBytes ?? DEFAULT_MAX_RENDER_BYTES,
    'Render byte limit',
  )
  const maxPages = positiveRenderLimit(
    options.maxPages ?? DEFAULT_PRINT_LIMITS.maxPages,
    'Render page limit',
  )
  const uiDirectory = resolve(options.uiDirectory ?? dirname(renderFile))
  const isolatedSession = session.fromPartition('print-renderer')
  const pdfSession = session.fromPartition(PDF_PRINT_PARTITION)
  isolatedSession.webRequest.onBeforeRequest((details, callback) => {
    let bundledFile = false
    if (details.url.startsWith('file:')) {
      try {
        const path = relative(uiDirectory, fileURLToPath(details.url))
        bundledFile =
          details.resourceType !== 'image' &&
          details.resourceType !== 'xhr' &&
          details.resourceType !== 'media' &&
          path !== '' &&
          path !== '..' &&
          !path.startsWith(`..${sep}`) &&
          !isAbsolute(path)
      } catch {
        bundledFile = false
      }
    }
    const allowed =
      bundledFile ||
      details.url.startsWith('data:') ||
      details.url.startsWith('blob:')
    callback({ cancel: !allowed })
  })
  let activePdfUrl: string | undefined
  try {
    pdfSession.webRequest.onBeforeRequest(({ url }, callback) => {
      callback({
        cancel: !(
          url === activePdfUrl ||
          url.startsWith(PDF_VIEWER_URL) ||
          url.startsWith('chrome://resources/')
        ),
      })
    })
  } catch (error) {
    try {
      isolatedSession.webRequest.onBeforeRequest(null)
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        '初始化和释放打印会话失败',
        { cause: cleanupError },
      )
    }
    throw error
  }

  let printersCache: undefined | { at: number; printers: PrinterInfo[] }
  let defaultPrinterCache: undefined | { at: number; name: string | undefined }
  let renderReady = false
  let preparation = Promise.resolve()
  const wired = new WeakSet<BrowserWindow>()

  function createWindow(
    role: 'print-output' | 'print-pdf' | 'print-render' | 'printer-enumeration',
    id: string,
    reuse = false,
  ): BrowserWindow {
    const window = windows.create({
      id,
      reuse,
      role,
      show: false,
    })
    if (!wired.has(window)) {
      wired.add(window)
      window.webContents.on('will-navigate', (event) => event.preventDefault())
      window.webContents.on('render-process-gone', () => {
        if (windows.getNative(id) === window) {
          discardWindow(id)
        }
      })
      if (id === RENDER_WINDOW_ID) {
        window.on('closed', () => {
          renderReady = false
        })
      }
    }
    return window
  }

  /** 释放复用窗口；下次使用时重建。窗口不存在时视为已清理。 */
  function discardWindow(id: string): void {
    if (id === RENDER_WINDOW_ID) {
      renderReady = false
    }
    if (windows.getNative(id)) {
      windows.destroy(id)
    }
  }

  /** 读取当前用户的默认打印机名称，读取失败时报告并按无默认处理。 */
  async function resolveDefaultPrinter(
    refresh: boolean,
  ): Promise<string | undefined> {
    if (
      !refresh &&
      defaultPrinterCache &&
      Date.now() - defaultPrinterCache.at < DEFAULT_PRINTER_TTL_MS
    ) {
      return defaultPrinterCache.name
    }
    try {
      const name = await getDefaultPrinter()
      defaultPrinterCache = { at: Date.now(), name }
      return name
    } catch (error) {
      // 读取失败不缓存，留给下次枚举重试；本次列表按无默认打印机标记。
      onError(error)
      return undefined
    }
  }

  async function listPrinters(refresh = false): Promise<PrinterInfo[]> {
    if (
      !refresh &&
      printersCache &&
      Date.now() - printersCache.at < PRINTERS_TTL_MS
    ) {
      return structuredClone(printersCache.printers)
    }
    const window = createWindow('printer-enumeration', `print:${uuidv7()}`)
    try {
      const printers: ElectronPrinterInfo[] =
        await window.webContents.getPrintersAsync()
      // Electron 已标记唯一默认打印机时直接采信，失败或结果存疑时回退系统查询。
      const flagged = printers.filter((printer) => printer.isDefault === true)
      const defaultName =
        flagged.length === 1
          ? flagged[0]?.name
          : await resolveDefaultPrinter(refresh)
      const value = printers.map((printer) => {
        return {
          description: printer.description,
          displayName: printer.displayName,
          isDefault: printer.name === defaultName,
          name: printer.name,
          ...(printer.options === undefined
            ? {}
            : {
                options: Object.fromEntries(
                  Object.entries(printer.options).map(([key, item]) => {
                    return [key, String(item)]
                  }),
                ),
              }),
        }
      })
      printersCache = { at: Date.now(), printers: value }
      return structuredClone(value)
    } finally {
      if (!window.isDestroyed()) {
        window.destroy()
      }
    }
  }

  /** 解码直接打印内容；html 转为 UTF-8 文本，pdf 保留 base64。 */
  function decodeDirectContent(
    content: NonNullable<PrintRequest['content']>,
  ): string {
    const decoded = Buffer.from(content.data, 'base64')
    if (decoded.length === 0) {
      throw new PrintPreparationError('Direct print content is empty')
    }
    if (decoded.byteLength > maxRenderBytes) {
      throw new PrintPreparationError(
        'Direct print content exceeds the size limit',
      )
    }
    if (
      content.type === 'pdf' &&
      !decoded.subarray(0, 1024).includes('%PDF-')
    ) {
      throw new PrintPreparationError('Invalid PDF header')
    }
    return content.type === 'html'
      ? decoded.toString('utf8')
      : decoded.toString('base64')
  }

  /** 读取模板渲染产物及告警。 */
  async function renderTemplate(
    request: PrintRequest,
  ): Promise<ElectronPreparedPrint> {
    const timing = readTiming()
    if (!request.document) {
      throw new PrintPreparationError(
        'Print request requires a document or direct content',
      )
    }
    const window = createWindow('print-render', RENDER_WINDOW_ID, true)
    try {
      if (!renderReady) {
        await withTimeout(
          window.loadFile(renderFile),
          timing.renderTimeoutMs,
          'Renderer load timed out',
        )
        renderReady = true
      }
      const payload = Buffer.from(
        JSON.stringify({
          document: request.document,
          input: request.input,
          maxPages,
          settings: request.options ?? {},
        }),
      ).toString('base64')
      const expression = `(() => { const bytes = Uint8Array.from(atob('${payload}'), c => c.charCodeAt(0)); const value = JSON.parse(new TextDecoder().decode(bytes)); return window.renderPrintDocument(value.document, value.input, value.settings, value.maxPages) })()`
      const result: unknown = await withTimeout(
        window.webContents.executeJavaScript(expression),
        timing.renderTimeoutMs,
        'Rendering timed out',
      )
      if (isRecord(result) && result.error === 'pages') {
        throw new PrintPageSelectionError('Invalid print page selection')
      }
      if (
        !isRecord(result) ||
        typeof result.content !== 'string' ||
        typeof result.pages !== 'number' ||
        !Number.isSafeInteger(result.pages) ||
        result.pages < 1 ||
        !isRecord(result.sheet) ||
        typeof result.sheet.width !== 'number' ||
        typeof result.sheet.height !== 'number' ||
        !Number.isFinite(result.sheet.width) ||
        !Number.isFinite(result.sheet.height) ||
        !Array.isArray(result.warnings) ||
        !result.warnings.every(
          (warning: unknown) => typeof warning === 'string',
        )
      ) {
        throw new Error('Invalid renderer result')
      }
      if (Buffer.byteLength(result.content, 'utf8') > maxRenderBytes) {
        throw new PrintPreparationError(
          'Rendered print content exceeds the size limit',
        )
      }
      return {
        content: result.content,
        format: 'html',
        grayscale: request.options?.grayscale,
        pages: result.pages,
        sheet: { height: result.sheet.height, width: result.sheet.width },
        warnings: result.warnings,
      }
    } catch (error) {
      discardWindow(RENDER_WINDOW_ID)
      throw error
    }
  }

  /** 以 CSS 或默认 Letter 纸张分页；目标版面在 PDF 阶段独立调整。 */
  async function renderHtmlPdf(html: string): Promise<Buffer> {
    const window = createWindow('print-output', OUTPUT_WINDOW_ID, true)
    const { renderTimeoutMs } = readTiming()
    try {
      const url = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
      await withTimeout(
        window.loadURL(url),
        renderTimeoutMs,
        'Print page load timed out',
      )
      return await withTimeout(
        window.webContents.printToPDF({
          margins: { bottom: 0, left: 0, right: 0, top: 0 },
          preferCSSPageSize: true,
          printBackground: true,
        }),
        renderTimeoutMs,
        'PDF generation timed out',
      )
    } catch (error) {
      discardWindow(OUTPUT_WINDOW_ID)
      throw error
    }
  }

  /** 生成预览和设备提交共用的排版产物。 */
  async function preparePdf(
    request: PrintRequest,
  ): Promise<ElectronPreparedPrint> {
    const direct = request.content
    if (!direct) {
      return renderTemplate(request)
    }
    const rendered = { content: decodeDirectContent(direct), warnings: [] }
    const source =
      direct?.type === 'pdf'
        ? Buffer.from(rendered.content, 'base64')
        : await renderHtmlPdf(rendered.content)
    if (source.byteLength > maxRenderBytes) {
      throw new PrintPreparationError('Rendered PDF exceeds the size limit')
    }
    const pdf = await composePrintPdf(source, request.options ?? {}, maxPages)
    if (pdf.bytes.byteLength > maxRenderBytes) {
      throw new PrintPreparationError('Composed PDF exceeds the size limit')
    }
    return {
      content: Buffer.from(pdf.bytes).toString('base64'),
      format: 'pdf',
      pages: pdf.pages,
      sheet: pdf.sheet,
      warnings: rendered.warnings,
    }
  }

  /** 队列和工作区共享隐藏渲染窗口，按请求串行生成版面。 */
  function prepare(request: PrintRequest): Promise<ElectronPreparedPrint> {
    const result = preparation.then(() => preparePdf(request))
    // 每个调用者接收自己的错误；后续请求仍可使用渲染窗口。
    preparation = result.then(
      () => {},
      () => {},
    )
    return result
  }

  /** 加载已排版的 PDF，只有内置查看器就绪后才可调用设备。 */
  async function loadOutput(window: BrowserWindow, url: string): Promise<void> {
    const loading = new AbortController()
    try {
      activePdfUrl = url
      const ready = once(window.webContents, '-pdf-ready-to-print', {
        signal: loading.signal,
      })
      await withTimeout(
        Promise.all([ready, window.loadURL(url)]),
        readTiming().renderTimeoutMs,
        'Print page load timed out',
      )
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'Print page failed to load'
      throw new PrintPreparationError(message, { cause })
    } finally {
      loading.abort()
    }
  }

  /** 使用已确认的文件和设备参数提交，不再次弹出可能覆盖参数的系统对话框。 */
  async function submit(
    prepared: ElectronPreparedPrint,
    request: PrintRequest,
  ): Promise<void> {
    if (prepared.format === 'html') {
      const window = createWindow('print-output', OUTPUT_WINDOW_ID)
      try {
        const { renderTimeoutMs, submitTimeoutMs } = readTiming()
        const url = `data:text/html;charset=utf-8,${encodeURIComponent(prepared.content)}`
        await withTimeout(
          window.loadURL(url),
          renderTimeoutMs,
          'Print page load timed out',
        )
        await withTimeout(
          printWithSystem(
            window.webContents,
            buildPrintOptions(prepared, request),
          ),
          submitTimeoutMs,
          'System print request timed out',
        )
      } finally {
        discardWindow(OUTPUT_WINDOW_ID)
      }
      return
    }
    const window = createWindow('print-pdf', PDF_WINDOW_ID)
    const url = `data:application/pdf;base64,${prepared.content}`
    try {
      await loadOutput(window, url)
      const { submitTimeoutMs } = readTiming()
      const settings = buildPrintOptions(prepared, request)
      await withTimeout(
        printWithSystem(window.webContents, settings),
        submitTimeoutMs,
        'System print request timed out',
      )
    } finally {
      activePdfUrl = undefined
      discardWindow(PDF_WINDOW_ID)
    }
  }

  return {
    dispose() {
      isolatedSession.webRequest.onBeforeRequest(null)
      pdfSession.webRequest.onBeforeRequest(null)
      discardWindow(RENDER_WINDOW_ID)
      discardWindow(OUTPUT_WINDOW_ID)
      discardWindow(PDF_WINDOW_ID)
    },
    listPrinters,
    openPrinterPreferences,
    prepare,
    preview: options.preview,
    submit,
    toArtifact: (prepared) => {
      if (prepared.format === 'html') {
        return Buffer.from(
          JSON.stringify({
            format: 'html',
            grayscale: prepared.grayscale,
            html: prepared.content,
            pages: prepared.pages,
            sheet: prepared.sheet,
          }),
        )
      }
      return Buffer.from(prepared.content, 'base64')
    },
  }
}

/** 已规范化的 PDF 以及驱动所需的纸张尺寸。 */
export interface ElectronPreparedPrint extends PreparedPrint {
  format: 'html' | 'pdf'
  grayscale?: boolean
  sheet: { height: number; width: number }
}

const duplexModes = {
  'long-edge': 'longEdge',
  none: 'simplex',
  'short-edge': 'shortEdge',
} as const satisfies Record<NonNullable<PrintSettings['duplex']>, string>

/** Electron 纸张尺寸单位为微米；横向由独立标志表达。 */
function buildPrintOptions(
  prepared: ElectronPreparedPrint,
  request: PrintRequest,
): Electron.WebContentsPrintOptions {
  const { height, width } = prepared.sheet
  const micronsPerPoint = 25_400 / 72
  const shortSide = Math.round(Math.min(width, height) * micronsPerPoint)
  const longSide = Math.round(Math.max(width, height) * micronsPerPoint)
  const { options } = request
  return {
    color: !options?.grayscale,
    copies: request.copies,
    deviceName: request.printerName,
    duplexMode: duplexModes[options?.duplex ?? 'none'],
    landscape: width > height,
    margins: { marginType: 'none' },
    pageSize: { height: longSide, width: shortSide },
    printBackground: true,
    silent: true,
  }
}

/** 将 Electron 回调转换为队列可识别的提交结果。 */
function printWithSystem(
  contents: Electron.WebContents,
  settings: Electron.WebContentsPrintOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    contents.print(settings, (success, failureReason) => {
      if (success) {
        resolve()
      } else if (failureReason?.trim().toLowerCase() === 'print job canceled') {
        reject(new PrintCanceledError(failureReason))
      } else {
        reject(new Error(failureReason || 'System print request failed'))
      }
    })
  })
}

/** 限制异步宿主操作的等待时间，并在结束时清理计时器。 */
async function withTimeout<T>(
  operation: Promise<T>,
  milliseconds: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds)
      }),
    ])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

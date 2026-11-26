import type { BrowserWindow } from 'electron'

import { isRecord } from '@printstack/print-protocol'
import { session } from 'electron'
import { once } from 'node:events'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { v7 as uuidv7 } from 'uuid'

import type { PrinterInfo, PrintRequest } from '@/shared/contracts'

import type { PrintExecutor } from '../../core/queue'
import type { createWindowManager } from '../../interaction/window-manager'

import { PrintCanceledError, PrintPreparationError } from '../../core/queue'
import { PDF_PRINT_PARTITION } from '../../interaction/window-registry'
import { getDefaultPrinter } from './default-printer'

/** 渲染窗口与打印输出窗口的固定复用 ID。 */
const RENDER_WINDOW_ID = 'print:render'
const OUTPUT_WINDOW_ID = 'print:output'
const PDF_WINDOW_ID = 'print:pdf'
const PDF_VIEWER_URL = 'chrome-extension://mhjfbmdgcfjbbpaeojofoefgiehjai/'

/** 打印机列表缓存时长；手动刷新穿透缓存。 */
const PRINTERS_TTL_MS = 5000

/** 默认打印机读取结果的缓存时长。 */
const DEFAULT_PRINTER_TTL_MS = 30_000

/** 渲染产物的默认字节上限，独立于提交请求的 maxJobBytes。 */
const DEFAULT_MAX_RENDER_BYTES = 20 * 1024 * 1024

/** 执行器的超时与产物上限配置；各值为毫秒或字节的正整数。 */
export interface ElectronExecutorOptions {
  /** 渲染产物允许的最大 UTF-8 字节数，默认 20 MiB。 */
  maxRenderBytes?: number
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
function resolveExecutorTiming(options: ElectronExecutorOptions): {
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

/** 协议双面取值到 Electron duplexMode 的映射。 */
const duplexModes = {
  'long-edge': 'longEdge',
  none: 'simplex',
  'short-edge': 'shortEdge',
} as const

/** 校验并解析渲染产物字节上限。 */
function resolveMaxRenderBytes(value: number | undefined): number {
  const limit = value ?? DEFAULT_MAX_RENDER_BYTES
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError('Render size limit must be a positive integer')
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
  options: ElectronExecutorOptions = {},
): PrintExecutor & {
  dispose(): void
  /** 枚举系统打印机；`refresh` 为 `true` 时穿透列表缓存。 */
  listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
} {
  const defaultTiming = resolveExecutorTiming(options)
  const timingProvider = options.readTiming
  const readTiming = timingProvider
    ? () => resolveExecutorTiming(timingProvider())
    : () => defaultTiming
  const maxRenderBytes = resolveMaxRenderBytes(options.maxRenderBytes)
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

  async function prepare(request: PrintRequest) {
    const timing = readTiming()
    // 直接打印内容跳过模板渲染窗口。
    if (request.content) {
      return {
        content: decodeDirectContent(request.content),
        warnings: [],
      }
    }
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
        }),
      ).toString('base64')
      const expression = `(() => { const bytes = Uint8Array.from(atob('${payload}'), c => c.charCodeAt(0)); const value = JSON.parse(new TextDecoder().decode(bytes)); return window.renderPrintDocument(value.document, value.input) })()`
      const result: unknown = await withTimeout(
        window.webContents.executeJavaScript(expression),
        timing.renderTimeoutMs,
        'Rendering timed out',
      )
      if (
        !isRecord(result) ||
        typeof result.content !== 'string' ||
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
        warnings: result.warnings,
      }
    } catch (error) {
      discardWindow(RENDER_WINDOW_ID)
      throw error
    }
  }

  /** 校验模板路径的页面尺寸并返回 Electron pageSize。 */
  function resolvePageSize(request: PrintRequest): {
    height: number
    width: number
  } {
    if (!isRecord(request.document) || !Array.isArray(request.document.pages)) {
      throw new PrintPreparationError('Invalid document page size')
    }
    const sizes = request.document.pages.map((page: unknown) => {
      if (!isRecord(page)) {
        throw new PrintPreparationError('Invalid document page size')
      }
      const layout = page
      if (
        typeof layout.width !== 'number' ||
        typeof layout.height !== 'number'
      ) {
        throw new PrintPreparationError('Invalid document page size')
      }
      if (
        layout.width < 10 ||
        layout.width > 2000 ||
        layout.height < 10 ||
        layout.height > 2000
      ) {
        throw new PrintPreparationError('Unsupported document page size')
      }
      return {
        height: Math.round(layout.height * 1000),
        width: Math.round(layout.width * 1000),
      }
    })
    const pageSize = sizes[0]
    if (
      !pageSize ||
      sizes.some(
        (size) =>
          size.width !== pageSize.width || size.height !== pageSize.height,
      )
    ) {
      throw new PrintPreparationError(
        'Mixed page sizes require separate print jobs',
      )
    }
    return pageSize
  }

  /** 组装 Electron 打印参数；页码范围按 0 基闭区间换算。 */
  function buildPrintOptions(
    request: PrintRequest,
    pageCount: number | undefined,
  ): Electron.WebContentsPrintOptions {
    const settings = request.options ?? {}
    let pageRanges: undefined | { from: number; to: number }[]
    if (settings.pageRanges !== undefined) {
      if (pageCount !== undefined) {
        for (const range of settings.pageRanges) {
          if (range.to > pageCount) {
            throw new PrintPreparationError(
              'Page range exceeds the document pages',
            )
          }
        }
      }
      pageRanges = settings.pageRanges.map((range) => {
        return { from: range.from - 1, to: range.to - 1 }
      })
    }
    return {
      ...(settings.duplex === undefined
        ? {}
        : { duplexMode: duplexModes[settings.duplex] }),
      ...(pageRanges === undefined ? {} : { pageRanges }),
      ...(settings.scaleFactor === undefined
        ? {}
        : { scaleFactor: settings.scaleFactor }),
    }
  }

  /** 按内容类型构造加载地址。 */
  function buildContentUrl(request: PrintRequest, content: string): string {
    if (request.content?.type === 'pdf') {
      return `data:application/pdf;base64,${content}`
    }
    return `data:text/html;charset=utf-8,${encodeURIComponent(content)}`
  }

  async function submit(content: string, request: PrintRequest): Promise<void> {
    const timing = readTiming()
    const pageSize =
      request.options?.paperName ??
      (request.content ? undefined : resolvePageSize(request))
    let pageCount: number | undefined
    if (Array.isArray(request.document?.pages)) {
      pageCount = request.document.pages.length
    }
    const printOptions = buildPrintOptions(request, pageCount)
    const url = buildContentUrl(request, content)
    const isPdf = request.content?.type === 'pdf'
    const windowId = isPdf ? PDF_WINDOW_ID : OUTPUT_WINDOW_ID
    const window = createWindow(
      isPdf ? 'print-pdf' : 'print-output',
      windowId,
      !isPdf,
    )
    const pdfLoad = new AbortController()
    try {
      try {
        if (isPdf) {
          activePdfUrl = url
        }
        const pdfReady = isPdf
          ? once(window.webContents, '-pdf-ready-to-print', {
              signal: pdfLoad.signal,
            })
          : undefined
        await withTimeout(
          Promise.all([pdfReady, window.loadURL(url)]),
          timing.renderTimeoutMs,
          'Print page load timed out',
        )
      } catch (error) {
        throw new PrintPreparationError(
          error instanceof Error ? error.message : 'Print page failed to load',
        )
      }
      await new Promise<void>((resolve, reject) => {
        let settled = false
        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true
            reject(new Error('System print request timed out'))
          }
        }, timing.submitTimeoutMs)
        try {
          window.webContents.print(
            {
              ...printOptions,
              copies: request.copies,
              deviceName: request.printerName,
              margins: { marginType: 'none' },
              ...(pageSize === undefined
                ? { usePrinterDefaultPageSize: true }
                : { pageSize }),
              printBackground: true,
              silent: true,
            },
            (success, failureReason) => {
              if (settled) {
                return
              }
              settled = true
              clearTimeout(timeout)
              if (success) {
                resolve()
              } else if (
                (failureReason ?? '').trim().toLowerCase() ===
                'print job canceled'
              ) {
                reject(new PrintCanceledError(failureReason))
              } else {
                reject(
                  new Error(failureReason || 'System print request failed'),
                )
              }
            },
          )
        } catch (error) {
          settled = true
          clearTimeout(timeout)
          reject(error)
        }
      })
    } catch (error) {
      discardWindow(windowId)
      throw error
    } finally {
      if (isPdf) {
        pdfLoad.abort()
        activePdfUrl = undefined
        discardWindow(windowId)
      }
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
    prepare,
    submit,
  }
}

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

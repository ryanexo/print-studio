import type { PreviewHandle } from '/@sdk-release/printer.js'

import type { Scenario } from './preview-perf-fixtures'

import { buildWorkload, scenarios } from './preview-perf-fixtures'

import { createDesigner } from '/@sdk-release/index.js'
import { createPrinter } from '/@sdk-release/printer.js'

type Mode = 'designer' | 'html' | 'printer'
type Settings = {
  mode: Mode
  pages: number
  scenario: Scenario
  timeoutMs: number
}
function required<T>(value: null | T | undefined, name: string): T {
  if (value == null) {
    throw new Error('Missing ' + name)
  }
  return value
}

const host = required(document.querySelector<HTMLElement>('#host'), 'host')
const form = required(document.querySelector<HTMLFormElement>('form'), 'form')
const status = required(
  document.querySelector<HTMLOutputElement>('#status'),
  'status',
)
const thumbnail = '[data-component="preview-dialog__thumbnail"]'
let closePreview: (() => void) | undefined
let handle: PreviewHandle | undefined

function afterPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  )
}

function close() {
  handle?.close()
  handle = undefined
  closePreview?.()
  closePreview = undefined
}

/** 测量真实 SDK 请求，数据生成不计入预览耗时。 */
async function run({ mode, pages, scenario, timeoutMs }: Settings) {
  close()
  status.value = `运行 ${mode} / ${scenario} / ${pages}…`
  const { input, template } = buildWorkload(scenario, pages)
  const label = ['preview-perf', mode, scenario, pages].join(':')
  if (mode === 'html') {
    const printer = createPrinter()
    const stages: Record<string, number> = {}
    const start = performance.now()
    try {
      const result = await printer.toHTML(template, input, undefined, {
        onProgress({ stage }) {
          stages[stage] ??= performance.now() - start
        },
        timeoutMs,
      })
      performance.measure(label, { start })
      const readyMs = performance.now() - start
      const data = {
        chars: result.html.length,
        pages: Array.from(result.html.matchAll(/<section data-print-page\b/g))
          .length,
        readyMs,
        renderMs: result.execution?.durationMs,
        stages,
        warnings: result.warnings.length,
        warningSamples: result.warnings
          .slice(0, 3)
          .map((warning) => warning.slice(0, 200)),
      }
      status.value = `${data.pages} 页 / ${Math.round(readyMs)} ms`
      return data
    } finally {
      printer.dispose()
    }
  }

  const printer = mode === 'printer' ? createPrinter() : undefined
  const designer =
    mode === 'designer' ? createDesigner({ storage: false }) : undefined
  closePreview = () => {
    designer?.dispose()
    printer?.dispose()
  }
  designer?.document.loadJson(JSON.stringify(template))
  await afterPaint()
  const longTasks: number[] = []
  const observer = new PerformanceObserver((list) => {
    longTasks.push(...list.getEntries().map(({ duration }) => duration))
  })
  observer.observe({ type: 'longtask' })
  const start = performance.now()
  let loadingFrameMs: number | undefined
  let pollFrame: number
  const pollShell = () => {
    const loading =
      host.querySelector('[data-preview-loading]') ??
      Array.from(host.querySelectorAll('iframe')).find((frame) =>
        frame.contentDocument?.querySelector(
          '[data-preview-loading], [data-component="preview-dialog__spinner"]',
        ),
      )
    if (loading) {
      loadingFrameMs = performance.now() - start
    } else {
      pollFrame = requestAnimationFrame(pollShell)
    }
  }
  pollFrame = requestAnimationFrame(pollShell)
  try {
    const result = designer
      ? await designer.preview(input, {
          container: host,
          mode: 'designer',
          timeoutMs,
        })
      : await required(printer, 'printer').preview(template, input, {
          container: host,
          timeoutMs,
        })
    handle = result
    const readyMs = performance.now() - start
    await afterPaint()
    const paintMs = performance.now() - start
    performance.measure(label, { duration: paintMs, start })
    const inner = required(result.element.contentDocument, 'preview document')
    const shell = result.element.ownerDocument
    const track = inner.querySelector<HTMLElement>('[data-preview-track]')
    const firstPaper = inner.querySelector('[data-print-page]')
    const images =
      track && firstPaper
        ? firstPaper.querySelectorAll<HTMLImageElement>('img')
        : inner.images
    const content = track && firstPaper ? firstPaper : inner
    const thumbnailFrames = shell.querySelectorAll<HTMLIFrameElement>(
      `${thumbnail} iframe`,
    )
    const data = {
      chars: result.element.getAttribute('srcdoc')?.length,
      imageCount: images.length,
      imageFailures: content.querySelectorAll('[data-print-image-failure]')
        .length,
      imageLoaded: Array.from(images).filter(
        (image) => image.complete && image.naturalWidth > 0,
      ).length,
      loadingFrameMs,
      longTaskMaxMs: Math.max(0, ...longTasks),
      longTasks: longTasks.length,
      mountedPages: inner.querySelectorAll('[data-print-page]').length,
      nodes: inner.getElementsByTagName('*').length,
      pages: track
        ? Number(track.dataset.previewPageCount)
        : inner.querySelectorAll('[data-print-page]').length,
      paintMs,
      readyMs,
      svgCount: content.querySelectorAll('svg').length,
      tableRows: content.querySelectorAll('tbody tr').length,
      thumbnailContexts: Array.from(thumbnailFrames).filter(
        (frame) => frame.contentWindow,
      ).length,
      thumbnails: thumbnailFrames.length,
      virtual: !!track,
      warnings: result.warnings.length,
      warningSamples: result.warnings
        .slice(0, 3)
        .map((warning) => warning.slice(0, 200)),
    }
    const sidebar =
      mode === 'designer'
        ? ` / 缩略图上下文 ${data.thumbnailContexts}/${data.thumbnails}`
        : ''
    status.value = `${data.pages} 页 / ${Math.round(paintMs)} ms / ${data.warnings} 条告警${sidebar}`
    return data
  } catch (error) {
    close()
    throw error
  } finally {
    cancelAnimationFrame(pollFrame)
    observer.disconnect()
  }
}

/** 触发真实点击处理器或滚动，测到后续两帧；不含 Playwright 调度开销。 */
async function interact(mode: Exclude<Mode, 'html'>) {
  const frame = required(handle, 'preview handle').element
  const inner = required(frame.contentDocument, 'preview document')
  const shell = frame.ownerDocument
  const scroller = required(inner.scrollingElement, 'scrolling element')
  const track = inner.querySelector<HTMLElement>('[data-preview-track]')
  const pages = inner.querySelectorAll<HTMLElement>('[data-print-page]')
  const count = track ? Number(track.dataset.previewPageCount) : pages.length
  const zoomIn = shell.querySelector<HTMLButtonElement>(
    '[data-component="preview-dialog__zoom-select"] + button',
  )
  const pageInput = shell.querySelector<HTMLInputElement>(
    '[data-component="preview-dialog__page-input"] input',
  )

  function getPage(index: number) {
    return track
      ? inner.querySelector<HTMLElement>(
          `[data-preview-slot="${index}"] > [data-print-page]`,
        )
      : pages[index]
  }

  function jump(index: number) {
    if (mode === 'designer' && pageInput && !pageInput.disabled) {
      pageInput.focus()
      pageInput.value = String(index + 1)
      pageInput.dispatchEvent(new Event('input', { bubbles: true }))
      pageInput.blur()
    } else if (mode === 'designer') {
      shell.querySelectorAll<HTMLButtonElement>(thumbnail)[index]?.click()
    } else {
      scroller.scrollTop = index === 0 ? 0 : scroller.scrollHeight
    }
  }

  async function measure(action: () => void, settle?: () => unknown) {
    const start = performance.now()
    action()
    await afterPaint()
    while (settle && !settle() && performance.now() - start < 4000) {
      await afterPaint()
    }
    return performance.now() - start
  }

  const scrollMs = await measure(() => {
    scroller.scrollTop += frame.clientHeight * 2
  })
  const jumpEndMs = await measure(
    () => jump(count - 1),
    () => getPage(count - 1),
  )
  const lastPage = required(getPage(count - 1), 'last page content')
  const lastContent = {
    images: lastPage.querySelectorAll('img').length,
    rows: lastPage.querySelectorAll('tbody tr').length,
    svg: lastPage.querySelectorAll('svg').length,
  }
  const reachedEnd =
    lastPage.getBoundingClientRect().top < frame.clientHeight &&
    lastPage.getBoundingClientRect().bottom > 0
  const previous = getPage(count - 2)
  const tailPageStepPx = previous
    ? lastPage.getBoundingClientRect().top -
      previous.getBoundingClientRect().top
    : undefined
  const scrollHeightPx = scroller.scrollHeight
  const tailBottomReachable =
    lastPage.getBoundingClientRect().bottom <= frame.clientHeight + 1
  const zoomMs = zoomIn ? await measure(() => zoomIn.click()) : undefined
  const scrollNearEndMs = await measure(() => {
    scroller.scrollTop -= frame.clientHeight
  })
  const returnMs = await measure(
    () => jump(0),
    () => getPage(0),
  )
  const reachedStart = (getPage(0)?.getBoundingClientRect().bottom ?? 0) > 0

  return {
    jumpEndMs,
    lastContent,
    reachedEnd,
    reachedStart,
    returnMs,
    scrollHeightPx,
    scrollMs,
    scrollNearEndMs,
    tailBottomReachable,
    tailPageStepPx,
    zoomMs,
  }
}

function outputError(error: unknown) {
  status.value =
    error instanceof DOMException && error.name === 'AbortError'
      ? '已关闭'
      : String(error)
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  const data = new FormData(form)
  const scenario =
    scenarios.find((value) => value === data.get('scenario')) ?? 'table'
  const mode = data.get('mode') as Mode
  const pages = Number(data.get('pages'))
  void run({ mode, pages, scenario, timeoutMs: 75_000 }).catch(outputError)
})
document.querySelector('#close')?.addEventListener('click', () => {
  close()
  status.value = '已关闭'
})

Object.assign(window, { previewPerf: { close, interact, run } })

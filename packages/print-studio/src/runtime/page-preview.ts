import type { FrameLoadOptions } from '../core/render/frame'
import type { PagedPreview } from '../parser/preview-document'

import { loadFrameHtml, waitForPreviewImages } from '../core/render/frame'
import { mmToPx } from '../core/units'

const PAGE_GAP = 24
const PADDING = 32
const MAX_SCROLL_HEIGHT = 16_000_000
const WINDOW_RADIUS = 2

/** 控制无脚本预览帧的窗口化纸张。不持有已离开窗口的 DOM。 */
export interface PagePreviewViewport {
  configure(
    zoom: number,
    single: boolean,
    anchor?: { x: number; y: number },
  ): void
  dispose(): void
  onPageChange(handler: (index: number) => void): () => void
  select(index: number): void
}

/** 加载首张及其资源，首屏以后只为视口附近的页面请求 HTML。 */
export async function loadPagePreview(
  frame: HTMLIFrameElement,
  source: PagedPreview,
  options: FrameLoadOptions & { onError(error: unknown): void },
): Promise<PagePreviewViewport> {
  const first = await source.renderPage(0, options.signal)
  await loadFrameHtml(
    frame,
    source.frameHtml(
      first,
      `@media screen {
    html { overflow-anchor: none; }
    body { padding: 0 !important; }
    [data-preview-track] { position: relative; }
    [data-preview-slot] { position: absolute; }
    [data-preview-slot] > [data-print-page] { margin: 0 !important; }
  }`,
    ),
    options,
  )
  const document = frame.contentDocument
  const target = frame.contentWindow
  const scheduler = frame.ownerDocument.defaultView ?? window
  const root = document?.scrollingElement
  const firstPage = document?.querySelector('[data-print-page]')
  if (!document || !target || !root || !firstPage) {
    throw new Error('Preview frame is unavailable')
  }

  const scrollRoot = root
  const track = document.createElement('div')
  track.dataset.previewTrack = ''
  track.dataset.previewPageCount = String(source.pages.length)
  document.body.append(track)
  const slots = createPreviewSlots(track, source, scheduler, options)
  const listeners = new Set<(index: number) => void>()
  const extents = source.pages.map(({ height, width }) => {
    return { height: mmToPx(height), width: mmToPx(width) }
  })
  const maxWidth = extents.reduce((max, item) => Math.max(max, item.width), 0)
  const starts: number[] = []
  let disposed = false
  let single = false
  let scale = 1
  let current = 0
  let pendingFrame = 0
  let logicalHeight = 0
  let physicalHeight = 0
  let selectedScrollTop: number | undefined

  function emit(index: number) {
    if (index !== current) {
      current = index
      for (const listener of listeners) {
        listener(index)
      }
    }
  }

  /** 对累计页高二分；滚动不逐页读取 DOM 几何。 */
  function findPage(offset: number) {
    let low = 0
    let high = starts.length - 1
    while (low < high) {
      const mid = Math.ceil((low + high) / 2)
      if (starts[mid] <= offset) {
        low = mid
      } else {
        high = mid - 1
      }
    }
    return low
  }

  function scrollRatio() {
    return (
      Math.max(1, logicalHeight - scrollRoot.clientHeight) /
      Math.max(1, physicalHeight - scrollRoot.clientHeight)
    )
  }

  function update(index?: number) {
    if (disposed) {
      return
    }
    const scrollTop = scrollRoot.scrollTop
    const offset = single ? 0 : scrollTop * scrollRatio()
    const first = single ? current : findPage(offset + PADDING)
    const last = single ? current : findPage(offset + scrollRoot.clientHeight)
    if (!single && index === undefined && scrollTop !== selectedScrollTop) {
      selectedScrollTop = undefined
      emit(
        scrollTop > 0 &&
          scrollTop + scrollRoot.clientHeight >= physicalHeight - 1
          ? extents.length - 1
          : first,
      )
    }
    const start = single
      ? current
      : Math.max(0, Math.min(first, current) - WINDOW_RADIUS)
    const end = single
      ? current
      : Math.min(extents.length - 1, Math.max(last, current) + WINDOW_RADIUS)
    slots.retain(start, end)
    // 先生成活动页，再预取邻页。
    const order = [
      current,
      ...Array.from({ length: end - start + 1 }, (_, i) => start + i).filter(
        (i) => i !== current,
      ),
    ]
    for (const i of order) {
      const holder = slots.mount(i)
      const size = extents[i]
      holder.style.top = `${single ? PADDING : starts[i] - offset + scrollTop}px`
      holder.style.left = `max(${PADDING}px, calc((100% - ${size.width * scale}px) / 2))`
      holder.style.width = `${size.width * scale}px`
      holder.style.height = `${size.height * scale}px`
      holder.style.setProperty('--preview-page-scale', String(scale))
    }
  }

  function recalculate() {
    let top = PADDING
    for (const [i, page] of extents.entries()) {
      starts[i] = top
      top += page.height * scale + PAGE_GAP
    }
    logicalHeight =
      (single ? PADDING + extents[current].height * scale : top - PAGE_GAP) +
      PADDING
    physicalHeight = Math.min(logicalHeight, MAX_SCROLL_HEIGHT)
    track.style.height = `${physicalHeight}px`
    track.style.minWidth = `${(single ? extents[current].width : maxWidth) * scale + PADDING * 2}px`
  }

  function select(index: number) {
    emit(Math.max(0, Math.min(index, extents.length - 1)))
    if (single) {
      recalculate()
    }
    scrollRoot.scrollTop = single ? 0 : starts[current] / scrollRatio()
    selectedScrollTop = scrollRoot.scrollTop
    update(current)
  }

  function schedule() {
    if (!pendingFrame) {
      pendingFrame = scheduler.requestAnimationFrame(() => {
        pendingFrame = 0
        update()
      })
    }
  }

  const style = document.createElement('style')
  style.textContent =
    '[data-preview-slot] > [data-print-page] { zoom: var(--preview-page-scale, 1) !important; }'
  document.head.append(style)
  target.addEventListener('scroll', schedule, { passive: true })
  target.addEventListener('resize', schedule)
  slots.mount(0, firstPage)
  recalculate()
  update(0)
  return {
    configure(zoom, pagesAreSingle, anchor) {
      if (scale === zoom && single === pagesAreSingle) {
        return
      }
      if (!anchor || single !== pagesAreSingle) {
        scale = zoom
        single = pagesAreSingle
        recalculate()
        select(current)
        return
      }
      // 鼠标缩放锚定同一张纸内的位置，避免缩放后跳回页首。
      const offset = scrollRoot.scrollTop * scrollRatio() + anchor.y
      const index = single ? current : findPage(offset)
      const start = single ? PADDING : starts[index]
      const pageWidth = extents[index].width
      const left = Math.max(
        PADDING,
        (track.clientWidth - pageWidth * scale) / 2,
      )
      const x = (scrollRoot.scrollLeft + anchor.x - left) / scale
      const y = (offset - start) / scale
      scale = zoom
      recalculate()
      const newStart = single ? PADDING : starts[index]
      const newLeft = Math.max(
        PADDING,
        (track.clientWidth - pageWidth * scale) / 2,
      )
      scrollRoot.scrollLeft = newLeft + x * scale - anchor.x
      scrollRoot.scrollTop = (newStart + y * scale - anchor.y) / scrollRatio()
      selectedScrollTop = scrollRoot.scrollTop
      update(current)
    },
    dispose() {
      if (disposed) {
        return
      }
      disposed = true
      scheduler.cancelAnimationFrame(pendingFrame)
      target.removeEventListener('scroll', schedule)
      target.removeEventListener('resize', schedule)
      slots.retain(0, -1)
      listeners.clear()
      track.remove()
      style.remove()
    },
    onPageChange(handler) {
      listeners.add(handler)
      return () => {
        listeners.delete(handler)
      }
    },
    select,
  }
}

/** 管理预览纸张的物化与资源取消；滚动布局只负责决定保留哪些页。 */
function createPreviewSlots(
  track: HTMLElement,
  source: PagedPreview,
  scheduler: Window,
  options: FrameLoadOptions & { onError(error: unknown): void },
) {
  const slots = new Map<
    number,
    { element: HTMLElement; resources: AbortController }
  >()

  async function load(
    index: number,
    element: HTMLElement,
    signal: AbortSignal,
  ) {
    try {
      // 先提交滚动和占位布局，再生成新区域的内容。
      await new Promise<void>((resolve) => scheduler.setTimeout(resolve, 0))
      signal.throwIfAborted()
      const html = await source.renderPage(index, signal)
      signal.throwIfAborted()
      element.innerHTML = html
      await waitForPreviewImages(element, { ...options, signal })
    } catch (error) {
      if (!signal.aborted) {
        options.onError(error)
      }
    }
  }

  return {
    mount(index: number, existing?: Element) {
      const ready = slots.get(index)
      if (ready) {
        return ready.element
      }
      const element = track.ownerDocument.createElement('div')
      element.dataset.previewSlot = String(index)
      const resources = new AbortController()
      slots.set(index, { element, resources })
      track.append(element)
      if (existing) {
        element.append(existing)
      } else {
        void load(index, element, resources.signal)
      }
      return element
    },
    retain(start: number, end: number) {
      for (const [index, { element, resources }] of slots) {
        if (index < start || index > end) {
          resources.abort()
          element.remove()
          slots.delete(index)
        }
      }
    },
  }
}

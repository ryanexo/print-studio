import type { Ref } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'

import type { PreviewPagesSession } from './use-preview-renderer'

import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { clamp, mmToPx } from '../../../core/units'
import scrollbarStyles from '../../../styles/scrollbar.css?raw'
import { previewWheelScale, previewZoomOffset } from './preview-zoom'

const PREVIEW_THEME_PROPERTIES = [
  '--color-preview-canvas',
  '--color-preview-scrollbar',
  '--color-preview-scrollbar-hover',
  '--color-shadow-soft',
] as const

/** 预览导览使用的物理尺寸与缩略图。 */
interface PreviewPage {
  height: number
  thumbnail: string
  width: number
}

/**
 * 管理预览 iframe 的分页、缩放和导览状态。
 *
 * @param frame - 承载打印 HTML 的 iframe 引用。
 * @param onEscape - 预览内容获焦时将 Esc 交给弹窗处理。
 * @returns 预览视口状态和操作。HTML 加载后调用 `onFrameLoad()` 初始化。
 */
export function usePreviewViewport(
  frame: Ref<HTMLIFrameElement | null>,
  onEscape?: (event: KeyboardEvent) => void,
) {
  const pages = ref<PreviewPage[]>([])
  const currentPage = ref(1)
  const zoom = ref(1)
  const fitMode = ref<'manual' | 'page' | 'width'>('page')
  const layout = ref<'continuous' | 'single'>('continuous')
  const ready = ref(false)
  const activePage = computed(() => pages.value[currentPage.value - 1])
  const keyboardTarget = shallowRef<Document>()
  let elements: HTMLElement[] = []
  let disposeListeners: (() => void) | undefined
  let selectedScrollTop: number | undefined
  let paged: PreviewPagesSession | undefined

  useKeyboardShortcuts(
    [{ preventDefault: false, run: forwardEscape, shortcut: 'Escape' }],
    { enabled: () => ready.value, target: keyboardTarget },
  )

  function updateScreen(anchor?: { x: number; y: number }): void {
    const document = frame.value?.contentDocument
    if (!document || !ready.value) {
      return
    }

    const page = activePage.value
    const viewport = document.documentElement
    if (page && fitMode.value !== 'manual') {
      const visiblePages = layout.value === 'continuous' ? pages.value : [page]
      let { height, width } = page
      for (const item of visiblePages) {
        height = Math.max(height, item.height)
        width = Math.max(width, item.width)
      }
      const widthScale = (viewport.clientWidth - 64) / mmToPx(width)
      const heightScale = (viewport.clientHeight - 64) / mmToPx(height)
      const scale =
        fitMode.value === 'width'
          ? widthScale
          : Math.min(widthScale, heightScale)
      zoom.value = clamp(scale, 0.1, 3)
    }

    viewport.toggleAttribute('data-preview-scaled', zoom.value !== 1)
    if (paged) {
      paged.viewport.configure(zoom.value, layout.value === 'single', anchor)
      return
    }
    document.documentElement.style.setProperty(
      '--preview-zoom',
      String(zoom.value),
    )
    elements.forEach((element, index) => {
      element.toggleAttribute(
        'data-preview-hidden',
        layout.value === 'single' && index !== currentPage.value - 1,
      )
    })
  }

  function selectPage(value: number): void {
    if (!Number.isFinite(value) || pages.value.length === 0) {
      return
    }
    currentPage.value = clamp(Math.round(value), 1, pages.value.length)
    if (paged) {
      if (layout.value === 'single') {
        updateScreen()
      }
      paged.viewport.select(currentPage.value - 1)
      return
    }
    updateScreen()
    const element = elements[currentPage.value - 1]
    const target = frame.value?.contentWindow
    if (element && target) {
      target.scrollBy({
        behavior: 'instant',
        top: element.getBoundingClientRect().top,
      })
      selectedScrollTop =
        frame.value?.contentDocument?.scrollingElement?.scrollTop
    }
  }

  function setZoom(value: number, anchor?: { x: number; y: number }): void {
    if (paged) {
      zoom.value = clamp(value, 0.1, 3)
      fitMode.value = 'manual'
      updateScreen(anchor)
      return
    }
    const element = anchor
      ? elements.find(
          (item) =>
            !item.hasAttribute('data-preview-hidden') &&
            item.getBoundingClientRect().bottom > anchor.y,
        ) || elements[currentPage.value - 1]
      : undefined
    const previousRect = element?.getBoundingClientRect()
    const previousZoom = zoom.value
    fitMode.value = 'manual'
    zoom.value = clamp(value, 0.1, 3)
    if (anchor && element && previousRect) {
      updateScreen()
      const rect = element.getBoundingClientRect()
      const offset = previewZoomOffset(
        anchor,
        previousRect,
        rect,
        zoom.value / previousZoom,
      )
      frame.value?.contentWindow?.scrollBy(offset.x, offset.y)
    } else {
      selectPage(currentPage.value)
    }
  }

  function onWheel(event: WheelEvent): void {
    const scale = previewWheelScale(event, zoom.value)
    if (scale === undefined || !ready.value || pages.value.length === 0) {
      return
    }
    event.preventDefault()
    setZoom(scale, {
      x: event.clientX,
      y: event.clientY,
    })
  }

  function forwardEscape(event: KeyboardEvent): void {
    onEscape?.(event)
  }

  function setFitMode(value: 'page' | 'width'): void {
    fitMode.value = value
    selectPage(currentPage.value)
  }

  function setLayout(value: 'continuous' | 'single'): void {
    layout.value = value
    selectPage(currentPage.value)
  }

  function syncCurrentPage(): void {
    if (layout.value !== 'continuous') {
      return
    }
    const viewport = frame.value?.contentDocument?.scrollingElement
    if (
      selectedScrollTop !== undefined &&
      viewport?.scrollTop === selectedScrollTop
    ) {
      return
    }
    selectedScrollTop = undefined
    const maxScrollTop = viewport
      ? viewport.scrollHeight - viewport.clientHeight
      : 0
    const atEnd =
      viewport && maxScrollTop > 0 && viewport.scrollTop >= maxScrollTop - 1
    const index = atEnd
      ? elements.length - 1
      : elements.findIndex(
          (element) => element.getBoundingClientRect().bottom > 48,
        )
    if (index >= 0 && currentPage.value !== index + 1) {
      currentPage.value = index + 1
    }
  }

  function reset(): void {
    disposeListeners?.()
    disposeListeners = undefined
    keyboardTarget.value = undefined
    selectedScrollTop = undefined
    paged = undefined
    elements = []
    pages.value = []
    ready.value = false
    currentPage.value = 1
  }

  function onFrameLoad(session?: PreviewPagesSession): void {
    const document = frame.value?.contentDocument
    const target = frame.value?.contentWindow
    if (!document || !target) {
      return
    }

    disposeListeners?.()
    disposeListeners = undefined
    keyboardTarget.value = document
    selectedScrollTop = undefined
    const pageSelector = document.querySelector('[data-print-sheet]')
      ? '[data-print-sheet]'
      : '[data-print-page]'
    paged = session
    const pageElements = session
      ? []
      : Array.from(document.querySelectorAll<HTMLElement>(pageSelector))
    const styles = Array.from(
      document.querySelectorAll(
        'head meta[http-equiv="Content-Security-Policy" i], style',
      ),
    )
      .map((element) => element.outerHTML)
      .join('')
    const previewPages: PreviewPage[] = []
    for (const element of pageElements) {
      const width = Number.parseFloat(element.style.width)
      const height = Number.parseFloat(element.style.height)
      if (
        !element.style.width.endsWith('mm') ||
        !element.style.height.endsWith('mm') ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
      ) {
        break
      }
      const scale = 128 / mmToPx(width)
      previewPages.push({
        height,
        get thumbnail() {
          return `<!doctype html><html><head>${styles}<style>
          html, body { margin: 0; padding: 0; overflow: hidden; }
          ${pageSelector} { margin: 0; box-shadow: none; zoom: ${scale}; }
        </style></head><body data-preview-thumbnail>${element.outerHTML}</body></html>`
        },
        width,
      })
    }
    const hasPageSizes =
      session ||
      (previewPages.length > 0 && previewPages.length === pageElements.length)
    elements = hasPageSizes ? pageElements : []
    if (session) {
      pages.value = session.source.pages.map((page) => {
        return { ...page, thumbnail: '' }
      })
    } else {
      pages.value = hasPageSizes ? previewPages : []
    }
    currentPage.value = clamp(
      currentPage.value,
      1,
      Math.max(pages.value.length, 1),
    )
    ready.value = true
    if (!hasPageSizes) {
      return
    }

    const style = document.createElement('style')
    style.textContent = `@media screen {
      ${scrollbarStyles}
      html {
        --scrollbar-track: var(--color-preview-canvas);
        --scrollbar-thumb: var(--color-preview-scrollbar);
        --scrollbar-thumb-hover: var(--color-preview-scrollbar-hover);
        background: var(--color-preview-canvas);
        overflow-anchor: none;
      }
      body { box-sizing: border-box; background: transparent; padding: 32px; width: max-content; min-width: 100%; }
      ${pageSelector} { zoom: var(--preview-zoom, 1); margin: 0 auto 24px; box-shadow: 0 2px 10px var(--color-shadow-soft); }
      ${pageSelector}:last-child { margin-bottom: 0; }
      ${pageSelector}[data-preview-hidden] { display: none; }
    }`
    document.head.append(style)
    const previewRoot = document.documentElement

    function syncTheme(): void {
      const colors = getComputedStyle(window.document.documentElement)
      for (const property of PREVIEW_THEME_PROPERTIES) {
        previewRoot.style.setProperty(
          property,
          colors.getPropertyValue(property).trim(),
        )
      }
    }

    syncTheme()
    const themeObserver = new MutationObserver(syncTheme)
    themeObserver.observe(window.document.documentElement, {
      attributeFilter: ['theme-mode'],
      attributes: true,
    })
    updateScreen()
    selectPage(currentPage.value)
    const unlisten = session?.viewport.onPageChange((index) => {
      currentPage.value = index + 1
    })
    if (!session) {
      target.addEventListener('scroll', syncCurrentPage, { passive: true })
    }
    target.addEventListener('wheel', onWheel, { passive: false })
    disposeListeners = () => {
      unlisten?.()
      target.removeEventListener('scroll', syncCurrentPage)
      target.removeEventListener('wheel', onWheel)
      themeObserver.disconnect()
      for (const property of PREVIEW_THEME_PROPERTIES) {
        previewRoot.style.removeProperty(property)
      }
      style.remove()
    }
  }

  useResizeObserver(frame, () => updateScreen())
  watch(frame, (value) => {
    if (!value) {
      reset()
    }
  })
  onBeforeUnmount(reset)

  return {
    activePage,
    currentPage,
    fitMode,
    layout,
    onFrameLoad,
    pages,
    ready,
    reset,
    selectPage,
    setFitMode,
    setLayout,
    setZoom,
    zoom,
  }
}

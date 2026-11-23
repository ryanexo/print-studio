import type { Ref } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { clamp, mmToPx } from '@/core/units'
import scrollbarStyles from '@/styles/scrollbar.css?raw'

const PREVIEW_THEME_PROPERTIES = [
  '--color-preview-canvas',
  '--color-preview-scrollbar',
  '--color-preview-scrollbar-hover',
  '--color-shadow-soft',
] as const

interface PreviewPage {
  height: number
  thumbnail: string
  width: number
}

export function usePreviewViewport(frame: Ref<HTMLIFrameElement | null>) {
  const pages = ref<PreviewPage[]>([])
  const currentPage = ref(1)
  const zoom = ref(1)
  const fitMode = ref<'manual' | 'page' | 'width'>('page')
  const layout = ref<'continuous' | 'single'>('continuous')
  const ready = ref(false)
  const activePage = computed(() => pages.value[currentPage.value - 1])
  let elements: HTMLElement[] = []
  let disposeListeners: (() => void) | undefined

  function updateScreen(): void {
    const document = frame.value?.contentDocument
    if (!document || !ready.value) {
      return
    }

    const page = activePage.value
    const viewport = document.documentElement
    if (page && fitMode.value !== 'manual') {
      const visiblePages = layout.value === 'continuous' ? pages.value : [page]
      const width = Math.max(...visiblePages.map((item) => item.width))
      const height = Math.max(...visiblePages.map((item) => item.height))
      const widthScale = (viewport.clientWidth - 64) / mmToPx(width)
      const heightScale = (viewport.clientHeight - 64) / mmToPx(height)
      const scale =
        fitMode.value === 'width'
          ? widthScale
          : Math.min(widthScale, heightScale)
      zoom.value = clamp(scale, 0.1, 3)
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
    updateScreen()
    const element = elements[currentPage.value - 1]
    const target = frame.value?.contentWindow
    if (element && target) {
      target.scrollBy({
        behavior: 'instant',
        top: element.getBoundingClientRect().top,
      })
    }
  }

  function setZoom(value: number, anchor?: { x: number; y: number }): void {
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
      const ratio = zoom.value / previousZoom
      frame.value?.contentWindow?.scrollBy(
        rect.left + (anchor.x - previousRect.left) * ratio - anchor.x,
        rect.top + (anchor.y - previousRect.top) * ratio - anchor.y,
      )
    } else {
      selectPage(currentPage.value)
    }
  }

  function onWheel(event: WheelEvent): void {
    if (!(event.ctrlKey || event.metaKey)) {
      return
    }
    event.preventDefault()
    if (!ready.value) {
      return
    }
    setZoom(zoom.value * Math.exp(-event.deltaY * 0.0018), {
      x: event.clientX,
      y: event.clientY,
    })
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
    elements = []
    pages.value = []
    ready.value = false
    currentPage.value = 1
  }

  function onFrameLoad(): void {
    const document = frame.value?.contentDocument
    const target = frame.value?.contentWindow
    if (!document || !target) {
      return
    }

    disposeListeners?.()
    elements = Array.from(
      document.querySelectorAll<HTMLElement>('[data-print-page]'),
    )
    const styles = Array.from(document.querySelectorAll('style'))
      .map((style) => style.outerHTML)
      .join('')
    pages.value = elements.map((element) => {
      const width = Number.parseFloat(element.style.width)
      const height = Number.parseFloat(element.style.height)
      const scale = 128 / ((width * 96) / 25.4)
      return {
        height,
        thumbnail: `<!doctype html><html><head>${styles}<style>
          html, body { margin: 0; padding: 0; overflow: hidden; }
          [data-print-page] { margin: 0; box-shadow: none; zoom: ${scale}; }
        </style></head><body>${element.outerHTML}</body></html>`,
        width,
      }
    })
    currentPage.value = clamp(
      currentPage.value,
      1,
      Math.max(pages.value.length, 1),
    )
    ready.value = elements.length > 0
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
      body { background: transparent; padding: 32px; width: max-content; min-width: 100%; }
      [data-print-page] { zoom: var(--preview-zoom, 1); margin: 0 auto 24px; box-shadow: 0 2px 10px var(--color-shadow-soft); }
      [data-print-page]:last-child { margin-bottom: 0; }
      [data-print-page][data-preview-hidden] { display: none; }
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
    target.addEventListener('scroll', syncCurrentPage, { passive: true })
    target.addEventListener('wheel', onWheel, { passive: false })
    disposeListeners = () => {
      target.removeEventListener('scroll', syncCurrentPage)
      target.removeEventListener('wheel', onWheel)
      themeObserver.disconnect()
      for (const property of PREVIEW_THEME_PROPERTIES) {
        previewRoot.style.removeProperty(property)
      }
      style.remove()
    }
  }

  useResizeObserver(frame, updateScreen)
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

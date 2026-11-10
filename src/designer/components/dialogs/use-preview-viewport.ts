import type { Ref } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { clamp, mmToPx } from '@/core/units'
import scrollbarStyles from '@/styles/scrollbar.css?raw'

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
      element.classList.toggle(
        'preview-hidden',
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
    elements[currentPage.value - 1]?.scrollIntoView?.({ block: 'start' })
  }

  function setZoom(value: number, anchor?: { x: number; y: number }): void {
    const element = anchor
      ? elements.find(
          (item) =>
            !item.classList.contains('preview-hidden') &&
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
    const index = elements.findIndex(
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
    elements = Array.from(document.querySelectorAll<HTMLElement>('.print-page'))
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
          html, body { margin: 0; padding: 0; background: white; overflow: hidden; }
          .print-page { margin: 0; box-shadow: none; zoom: ${scale}; }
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
        --scrollbar-track: #d0d0d0;
        --scrollbar-thumb: #666;
        --scrollbar-thumb-hover: #4d4d4d;
        background: #e6e8eb;
        overflow-anchor: none;
      }
      body { background: transparent; padding: 32px; width: max-content; min-width: 100%; }
      .print-page { zoom: var(--preview-zoom, 1); margin: 0 auto 24px; box-shadow: 0 2px 10px #00000020; }
      .print-page:last-child { margin-bottom: 0; }
      .print-page.preview-hidden { display: none; }
    }`
    document.head.append(style)
    updateScreen()
    selectPage(currentPage.value)
    target.addEventListener('scroll', syncCurrentPage, { passive: true })
    target.addEventListener('wheel', onWheel, { passive: false })
    disposeListeners = () => {
      target.removeEventListener('scroll', syncCurrentPage)
      target.removeEventListener('wheel', onWheel)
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

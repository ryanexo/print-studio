import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

import { usePreviewViewport } from '../components/dialogs/use-preview-viewport'

registerBuiltinElements()

vi.mock('@/styles/scrollbar.css?raw', () => {
  return { default: '::-webkit-scrollbar-thumb { background: #4d4d4d; }' }
})

function mountViewport() {
  let viewport!: ReturnType<typeof usePreviewViewport>
  const wrapper = mount(
    defineComponent({
      setup() {
        const frame = ref<HTMLIFrameElement | null>(null)
        viewport = usePreviewViewport(frame)
        return () => h('iframe', { ref: frame })
      },
    }),
    { attachTo: window.document.body },
  )
  const frame = wrapper.get('iframe').element as HTMLIFrameElement
  const document = frame.contentDocument
  if (!document) {
    throw new Error('Missing frame document')
  }
  if (!document.defaultView) {
    throw new Error('Missing frame window')
  }
  vi.spyOn(document.defaultView, 'scrollBy').mockImplementation(() => {})
  document.body.innerHTML =
    '<section data-print-page style="width:210mm;height:297mm">First</section><section data-print-page style="width:148mm;height:210mm">Second</section>'
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 900 })
  Object.defineProperty(document.documentElement, 'clientHeight', {
    value: 700,
  })
  viewport.onFrameLoad()
  return { document, viewport, wrapper }
}

describe('preview viewport', () => {
  it('scrolls only the preview window when navigating pages', () => {
    const { document, viewport, wrapper } = mountViewport()
    try {
      const target = document.defaultView
      const page =
        document.querySelectorAll<HTMLElement>('[data-print-page]')[1]
      if (!target || !page) {
        throw new Error('Missing preview page or window')
      }
      vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({
        top: 420,
      } as DOMRect)
      viewport.selectPage(2)
      expect(target.scrollBy).toHaveBeenLastCalledWith({
        behavior: 'instant',
        top: 420,
      })
      expect(viewport.currentPage.value).toBe(2)
    } finally {
      wrapper.unmount()
    }
  })

  it('applies the shared scrollbar theme only to the active preview', () => {
    const { document, viewport, wrapper } = mountViewport()
    try {
      const styles = document.head.querySelectorAll('style')
      expect(styles).toHaveLength(1)
      expect(styles[0].textContent).toContain('::-webkit-scrollbar-thumb')
      expect(viewport.pages.value[0].thumbnail).not.toContain(
        '::-webkit-scrollbar-thumb',
      )
      viewport.onFrameLoad()
      expect(document.head.querySelectorAll('style')).toHaveLength(1)
      viewport.reset()
      expect(document.head.querySelectorAll('style')).toHaveLength(0)
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps continuous fit stable when scrolling from a smaller page to a larger page', () => {
    const { document, viewport, wrapper } = mountViewport()
    try {
      const pages = document.querySelectorAll<HTMLElement>('[data-print-page]')
      const firstPage = pages[0]
      const secondPage = pages[1]
      const target = document.defaultView
      if (!firstPage || !secondPage || !target) {
        throw new Error('Missing preview pages or window')
      }
      document.body.prepend(secondPage)
      viewport.onFrameLoad()
      for (const mode of ['page', 'width'] as const) {
        viewport.selectPage(1)
        viewport.setFitMode(mode)
        const initialZoom = viewport.zoom.value
        vi.spyOn(secondPage, 'getBoundingClientRect').mockReturnValue({
          bottom: 30,
        } as DOMRect)
        vi.spyOn(firstPage, 'getBoundingClientRect').mockReturnValue({
          bottom: 500,
        } as DOMRect)
        target.dispatchEvent(new Event('scroll'))
        expect(viewport.currentPage.value).toBe(2)
        expect(viewport.zoom.value).toBe(initialZoom)
        viewport.selectPage(1)
        expect(viewport.zoom.value).toBe(initialZoom)
        viewport.setLayout('single')
        expect(viewport.zoom.value).toBeGreaterThan(initialZoom)
        viewport.setLayout('continuous')
      }
    } finally {
      wrapper.unmount()
    }
  })

  it.each(['ctrlKey', 'metaKey'] as const)(
    'zooms around the pointer and prevents browser zoom with %s',
    (modifier) => {
      const { document, viewport, wrapper } = mountViewport()
      try {
        viewport.setZoom(1)
        const target = document.defaultView
        const page = document.querySelector<HTMLElement>('[data-print-page]')
        if (!target || !page) {
          throw new Error('Missing preview page or window')
        }
        const scrollBy = vi
          .spyOn(target, 'scrollBy')
          .mockImplementation(() => {})
        vi.spyOn(page, 'getBoundingClientRect')
          .mockReturnValueOnce({ bottom: 800, left: 50, top: -200 } as DOMRect)
          .mockReturnValueOnce({ bottom: 800, left: 50, top: -200 } as DOMRect)
          .mockReturnValueOnce({ bottom: 1200, left: 30, top: -300 } as DOMRect)
        const event = new WheelEvent('wheel', {
          cancelable: true,
          clientX: 150,
          clientY: 100,
          deltaY: -100,
          [modifier]: true,
        })
        target.dispatchEvent(event)
        const scale = Math.exp(0.18)
        expect(event.defaultPrevented).toBe(true)
        expect(viewport.zoom.value).toBeCloseTo(scale)
        expect(viewport.fitMode.value).toBe('manual')
        expect(scrollBy).toHaveBeenCalledWith(
          30 + 100 * scale - 150,
          -300 + 300 * scale - 100,
        )
        expect(viewport.currentPage.value).toBe(1)
        const normalWheel = new WheelEvent('wheel', {
          cancelable: true,
          deltaY: 100,
        })
        target.dispatchEvent(normalWheel)
        expect(normalWheel.defaultPrevented).toBe(false)
        expect(viewport.zoom.value).toBeCloseTo(scale)
        viewport.reset()
        const afterReset = new WheelEvent('wheel', {
          cancelable: true,
          deltaY: -100,
          [modifier]: true,
        })
        target.dispatchEvent(afterReset)
        expect(afterReset.defaultPrevented).toBe(false)
      } finally {
        wrapper.unmount()
      }
    },
  )

  it('uses output pages for dimensions, thumbnails and bounded navigation', () => {
    const { viewport, wrapper } = mountViewport()
    try {
      expect(viewport.pages.value).toHaveLength(2)
      expect(viewport.pages.value[1]).toMatchObject({ height: 210, width: 148 })
      expect(viewport.pages.value[1].thumbnail).toContain('Second')
      viewport.selectPage(100)
      expect(viewport.currentPage.value).toBe(2)
      viewport.selectPage(-1)
      expect(viewport.currentPage.value).toBe(1)
      viewport.selectPage(Number.NaN)
      expect(viewport.currentPage.value).toBe(1)
    } finally {
      wrapper.unmount()
    }
  })

  it('switches fit modes and clamps manual zoom without modifying page dimensions', () => {
    const { document, viewport, wrapper } = mountViewport()
    try {
      const pageZoom = viewport.zoom.value
      viewport.setFitMode('width')
      expect(viewport.zoom.value).toBeGreaterThan(pageZoom)
      viewport.setZoom(10)
      expect(viewport.zoom.value).toBe(3)
      expect(viewport.fitMode.value).toBe('manual')
      viewport.setZoom(0.01)
      expect(viewport.zoom.value).toBe(0.1)
      expect(
        document.querySelector<HTMLElement>('[data-print-page]')?.style.width,
      ).toBe('210mm')
      const style = document.head.lastElementChild?.textContent
      expect(style).toContain('@media screen')
      expect(style).toContain('[data-print-page][data-preview-hidden]')
    } finally {
      wrapper.unmount()
    }
  })

  it('shows only the selected page in single mode and restores continuous mode', () => {
    const { document, viewport, wrapper } = mountViewport()
    try {
      viewport.setLayout('single')
      viewport.selectPage(2)
      const pages = document.querySelectorAll('[data-print-page]')
      expect(pages[0].hasAttribute('data-preview-hidden')).toBe(true)
      expect(pages[1].hasAttribute('data-preview-hidden')).toBe(false)
      viewport.setLayout('continuous')
      expect(document.querySelectorAll('[data-preview-hidden]')).toHaveLength(0)
      viewport.reset()
      expect(viewport.ready.value).toBe(false)
      expect(viewport.pages.value).toEqual([])
    } finally {
      wrapper.unmount()
    }
  })
})

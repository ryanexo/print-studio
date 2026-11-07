// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import { usePreviewViewport } from '../components/dialogs/use-preview-viewport'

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
  document.body.innerHTML =
    '<section class="print-page" style="width:210mm;height:297mm">First</section><section class="print-page" style="width:148mm;height:210mm">Second</section>'
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 900 })
  Object.defineProperty(document.documentElement, 'clientHeight', {
    value: 700,
  })
  viewport.onFrameLoad()
  return { document, viewport, wrapper }
}

describe('preview viewport', () => {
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
        document.querySelector<HTMLElement>('.print-page')?.style.width,
      ).toBe('210mm')
      const style = document.head.lastElementChild?.textContent
      expect(style).toContain('@media screen')
      expect(style).toContain('.print-page.preview-hidden')
    } finally {
      wrapper.unmount()
    }
  })

  it('shows only the selected page in single mode and restores continuous mode', () => {
    const { document, viewport, wrapper } = mountViewport()
    try {
      viewport.setLayout('single')
      viewport.selectPage(2)
      const pages = document.querySelectorAll('.print-page')
      expect(pages[0].classList.contains('preview-hidden')).toBe(true)
      expect(pages[1].classList.contains('preview-hidden')).toBe(false)
      viewport.setLayout('continuous')
      expect(document.querySelectorAll('.preview-hidden')).toHaveLength(0)
      viewport.reset()
      expect(viewport.ready.value).toBe(false)
      expect(viewport.pages.value).toEqual([])
    } finally {
      wrapper.unmount()
    }
  })
})

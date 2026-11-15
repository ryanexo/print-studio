import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadFrameHtml } from '@/core/render/frame'
import { printHtml } from '@/designer/services/file-service'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

registerBuiltinElements()

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function fixture() {
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const content = document.implementation.createHTMLDocument()
  content.body.innerHTML = '<img src="https://example.com/slow.png">'
  const image = content.images[0]
  let resolveDecode!: () => void
  const decode = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        resolveDecode = resolve
      }),
  )
  Object.defineProperties(image, {
    complete: { configurable: true, value: false },
    decode: { value: decode },
    naturalWidth: { configurable: true, value: 0 },
  })
  function navigate(): void {
    Object.defineProperty(frame, 'contentDocument', { value: content })
  }
  function loaded(): void {
    Object.defineProperties(image, {
      complete: { value: true },
      naturalWidth: { value: 100 },
    })
    frame.dispatchEvent(new Event('load'))
  }
  return {
    content,
    decode,
    frame,
    image,
    loaded,
    navigate,
    resolveDecode: () => resolveDecode(),
  }
}

describe('frame resource readiness', () => {
  it('reports slow image progress and waits for image decoding and fonts', async () => {
    vi.useFakeTimers()
    const test = fixture()
    const progress = vi.fn()
    const done = vi.fn()
    let resolveFonts!: () => void
    Object.defineProperty(test.content, 'fonts', {
      value: {
        ready: new Promise<void>((resolve) => {
          resolveFonts = resolve
        }),
      },
    })
    const pending = loadFrameHtml(test.frame, '<img>', {
      onProgress: progress,
    }).then(done)
    test.navigate()
    await vi.advanceTimersByTimeAsync(100)
    expect(progress).toHaveBeenLastCalledWith({ loaded: 0, total: 1 })
    expect(done).not.toHaveBeenCalled()
    test.loaded()
    await vi.advanceTimersByTimeAsync(100)
    expect(progress).toHaveBeenLastCalledWith({ loaded: 1, total: 1 })
    expect(done).not.toHaveBeenCalled()
    test.resolveDecode()
    await Promise.resolve()
    expect(done).not.toHaveBeenCalled()
    resolveFonts()
    await pending
    expect(done).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('replaces broken images and preserves the rest of the document', async () => {
    const test = fixture()
    const warning = vi.fn()
    test.content.body.insertAdjacentHTML(
      'beforeend',
      '<p>Remaining content</p>',
    )
    test.image.style.cssText = 'width:100%;height:100%'
    const pending = loadFrameHtml(test.frame, '<img>', { onWarning: warning })
    test.navigate()
    test.frame.dispatchEvent(new Event('load'))
    await expect(pending).resolves.toBeUndefined()
    expect(warning).toHaveBeenCalledWith(
      '图片加载失败：https://example.com/slow.png',
    )
    const placeholder = test.content.querySelector<HTMLElement>(
      '.print-image__failure',
    )
    expect(placeholder?.textContent).toBe('图片加载失败')
    expect(placeholder?.style.width).toBe('100%')
    expect(placeholder?.style.height).toBe('100%')
    expect(test.content.querySelector('p')?.textContent).toBe(
      'Remaining content',
    )
    expect(test.content.images).toHaveLength(0)
  })

  it('rejects failed font faces even when the font ready promise resolves', async () => {
    const test = fixture()
    test.content.body.replaceChildren()
    Object.defineProperty(test.content, 'fonts', {
      value: {
        forEach(callback: (face: { family: string; status: string }) => void) {
          callback({ family: 'Receipt', status: 'error' })
        },
        ready: Promise.resolve(),
      },
    })
    const pending = loadFrameHtml(test.frame, '<p>Receipt</p>')
    test.navigate()
    test.frame.dispatchEvent(new Event('load'))
    await expect(pending).rejects.toMatchObject({
      code: 'render.font-load-failed',
    })
  })

  it('degrades decode failures without blocking rendering', async () => {
    const test = fixture()
    test.decode.mockRejectedValueOnce(new Error('decode failed'))
    const pending = loadFrameHtml(test.frame, '<img>')
    test.navigate()
    test.loaded()
    await expect(pending).resolves.toBeUndefined()
    expect(
      test.content.querySelector('.print-image__failure')?.textContent,
    ).toBe('图片加载失败')
  })

  it('times out stalled resources and cleans up', async () => {
    vi.useFakeTimers()
    const test = fixture()
    const pending = loadFrameHtml(test.frame, '<img>', { timeoutMs: 500 })
    const rejected = expect(pending).rejects.toThrow('超时')
    await vi.advanceTimersByTimeAsync(500)
    await rejected
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels stale loads and stops progress updates', async () => {
    vi.useFakeTimers()
    const test = fixture()
    const controller = new AbortController()
    const pending = loadFrameHtml(test.frame, '<img>', {
      signal: controller.signal,
    })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('direct printing waits for resources without requiring preview', async () => {
    vi.useFakeTimers()
    const create = document.createElement.bind(document)
    const test = fixture()
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      return tag === 'iframe' ? test.frame : create(tag)
    }) as typeof document.createElement)
    const pending = printHtml('<img>')
    const target = test.frame.contentWindow
    if (!target) {
      throw new Error('Missing print frame window')
    }
    const print = vi.spyOn(target, 'print').mockImplementation(() => {})
    vi.spyOn(target, 'focus').mockImplementation(() => {})
    test.navigate()
    expect(print).not.toHaveBeenCalled()
    test.loaded()
    await Promise.resolve()
    expect(print).not.toHaveBeenCalled()
    test.resolveDecode()
    await pending
    expect(print).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(60000)
    expect(test.frame.isConnected).toBe(false)
  })
})

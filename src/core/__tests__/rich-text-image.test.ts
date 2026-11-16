// @vitest-environment jsdom
import type { GState, jsPDF } from 'jspdf'

import { afterEach, describe, expect, it, vi } from 'vitest'

import * as imageLoader from '../render/image'
import { PdfDraw } from '../render/pdf-draw'
import {
  isRichTextDocument,
  parseRichTextHtml,
  renderRichTextHtml,
} from '../render/rich-text'
import {
  fitRichTextImage,
  loadRichTextImage,
  prepareRichTextImages,
  resolveRichTextImageBox,
  sanitizeRichTextImageSrc,
} from '../render/rich-text-image'
import {
  layoutTextContent,
  paginateRichTextLayout,
  renderRichTextLayoutHtml,
} from '../render/rich-text-layout'

const options = {
  color: '#111111',
  fontFamily: 'Arial',
  fontSize: 10,
  lineHeight: 1.4,
  measure: () => 1,
  width: 80,
}
function layout(html: string, width = 80) {
  return layoutTextContent(
    { format: 'rich', value: html },
    { ...options, width },
  )
}
function loadedImage(width = 200, height = 100): HTMLImageElement {
  const image = document.createElement('img')
  Object.defineProperties(image, {
    naturalHeight: { value: height },
    naturalWidth: { value: width },
  })
  return image
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('rich text images', () => {
  it('parses image dimensions, constraints, fit, position and linked images', () => {
    const parsed = parseRichTextHtml(
      '<p><a href="https://example.test/"><img src="/photo.png" alt="&lt;photo&gt;" width="200" height="100" style="width:50%;height:20mm;min-width:10mm;max-width:90%;min-height:5mm;max-height:30mm;object-fit:cover;object-position:right top;position:fixed" onerror="alert(1)"></a></p>',
    )
    expect(isRichTextDocument(parsed)).toBe(true)
    expect(parsed.children[0]).toMatchObject({
      children: [
        {
          children: [
            {
              alt: '<photo>',
              height: 20,
              maxHeight: 30,
              maxWidth: '90%',
              minHeight: 5,
              minWidth: 10,
              objectFit: 'cover',
              objectPosition: [100, 0],
              src: '/photo.png',
              type: 'image',
              width: '50%',
            },
          ],
        },
      ],
    })
    const html = renderRichTextHtml(parsed)
    expect(html).toContain('&lt;photo&gt;')
    expect(html).not.toMatch(/onerror|position:fixed/u)
    expect(
      layout('<img src="/photo.png" width="96" height="48">').lines[0].runs[0],
    ).toMatchObject({
      height: expect.closeTo(12.7),
      width: expect.closeTo(25.4),
    })
  })
  it.each([
    'javascript:alert(1)',
    'data:text/html;base64,YQ==',
    'data:image/svg+xml;base64,YQ==',
    'file:///image.png',
    'java\nscript:x',
    'https:\\evil.test/x',
  ])('blocks unsafe image source %s', (src) => {
    expect(sanitizeRichTextImageSrc(src)).toBeUndefined()
    const html = renderRichTextHtml(
      parseRichTextHtml(`<p><img src="${src}" alt="bad">Other</p>`),
    )
    expect(html).not.toContain('<img')
    expect(html).toContain('print-image__failure')
    expect(html).toContain('Other')
  })
  it.each([
    '/assets/a.png',
    'https://example.test/a.png',
    '//example.test/a.png',
    'blob:https://example.test/id',
    'data:image/png;base64,YQ==',
  ])('accepts safe image source %s', (src) => {
    expect(sanitizeRichTextImageSrc(src)).toBe(src)
  })
  it('rejects injected model fields and accepts empty sources as error placeholders', () => {
    const documentWith = (fields: Record<string, unknown>) => {
      return {
        children: [
          {
            children: [{ src: '', type: 'image', ...fields }],
            type: 'paragraph',
          },
        ],
        type: 'doc',
      }
    }
    expect(isRichTextDocument(documentWith({}))).toBe(true)
    expect(
      isRichTextDocument(documentWith({ src: 'javascript:alert(1)' })),
    ).toBe(false)
    expect(
      isRichTextDocument(documentWith({ width: '10%;position:fixed' })),
    ).toBe(false)
    expect(isRichTextDocument(documentWith({ maxHeight: Infinity }))).toBe(
      false,
    )
    expect(
      isRichTextDocument(documentWith({ objectPosition: [50, '0;'] })),
    ).toBe(false)
    expect(isRichTextDocument(documentWith({ objectFit: {} }))).toBe(false)
  })
  it('reserves stable boxes, clamps oversized images and retains image-only content', () => {
    const image = layout('<img src="/big.png" width="10000" height="5000">', 60)
      .lines[0].runs[0]
    expect(image).toMatchObject({
      height: expect.closeTo(30),
      width: expect.closeTo(60),
      y: 0,
    })
    expect(
      resolveRichTextImageBox({ src: '/x', type: 'image', width: '50%' }, 60),
    ).toMatchObject({ height: 15, width: 30 })
    expect(layout('<img src="/x">', 60).height).toBeCloseTo(30)
    expect(layout('<img src="">', 60).lines[0].runs[0].image?.src).toBe('')
    const constrained = layout(
      '<img src="/x" style="width:100mm;max-width:50%;height:100mm;max-height:20mm">',
      60,
    )
    expect(constrained.lines[0].runs[0]).toMatchObject({
      height: 20,
      width: 30,
    })
  })
  it('wraps atomic images and aligns text on the image baseline without overlap', () => {
    const result = layout(
      '<p>A<img src="/x" style="width:40mm;height:20mm">B</p>',
      40,
    )
    expect(result.lines).toHaveLength(3)
    expect(result.lines[1].runs[0].image).toBeDefined()
    const inline = layout(
      '<p>A<img src="/x" style="width:20mm;height:15mm">B</p>',
    )
    expect(inline.lines).toHaveLength(1)
    for (const run of inline.lines[0].runs) {
      expect(run.y).toBeGreaterThanOrEqual(0)
      expect(run.y + (run.height ?? (10 * 25.4) / 72)).toBeLessThanOrEqual(
        inline.height + 0.000001,
      )
    }
    const html = renderRichTextLayoutHtml(inline, 2)
    expect(html).toContain('height: 30px')
    expect(html).toContain('width: 40px')
  })
  it('keeps semantic percentage sizes bounded and positioned constraints in layout units', () => {
    const html = renderRichTextHtml(
      parseRichTextHtml(
        '<img src="/x" style="width:50%;min-width:10mm;max-height:20mm">',
      ),
    )
    expect(html).toContain('width: 50%')
    expect(html).toContain('height: auto')
    expect(html).toContain('aspect-ratio: 2 / 1')
    expect(html).toContain('min-width: 10mm')
    const positioned = renderRichTextLayoutHtml(
      layout(
        '<img src="/x" style="width:100mm;min-width:100mm;height:50mm">',
        40,
      ),
    )
    const container = document.createElement('div')
    container.innerHTML = positioned
    const image = container.querySelector('img')
    expect(image?.style.minWidth).toBe('0px')
    expect(image?.style.maxWidth).toBe('none')
    expect(Number.parseFloat(image?.style.width ?? '')).toBeCloseTo(
      (40 * 96) / 25.4,
    )
  })
  it.each(['center', 'right'] as const)(
    'retains %s alignment when pagination shrinks an image',
    (align) => {
      const original = layout(
        `<p style="text-align:${align}"><img src="/x" style="width:40mm;height:80mm"></p>`,
      )
      const chunks = paginateRichTextLayout(original, () => 20)
      const run = chunks[1].lines[0].runs[0]
      expect(run.width).toBe(10)
      expect(run.x).toBe(align === 'center' ? 35 : 70)
    },
  )
  it('keeps linked image attributes escaped in positioned output', () => {
    const html = renderRichTextLayoutHtml(
      layout(
        '<a href="https://example.test/?a=1&amp;b=2"><img src="/x" alt="&quot;&gt;&lt;script&gt;"></a>',
      ),
    )
    expect(html).toContain('href="https://example.test/?a=1&amp;b=2"')
    expect(html).toContain('&quot;&gt;&lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
  it('moves images as whole lines and shrinks an oversized image to continuation height', () => {
    const original = layout(
      '<p>Before</p><img src="/x" style="width:40mm;height:80mm"><p>After</p>',
    )
    const snapshot = JSON.stringify(original)
    const chunks = paginateRichTextLayout(original, () => 30)
    const image = chunks
      .flatMap((chunk) => chunk.lines)
      .find((line) => line.runs[0]?.image)
    expect(image).toMatchObject({
      height: 30,
      runs: [{ height: 30, width: 15, y: expect.closeTo(0) }],
    })
    expect(JSON.stringify(original)).toBe(snapshot)
    expect(
      chunks
        .flatMap((chunk) => chunk.lines)
        .flatMap((line) => line.runs)
        .filter((run) => run.image),
    ).toHaveLength(1)
  })
  it.each([
    ['contain', 20, 10, 0, 5],
    ['cover', 40, 20, -10, 0],
    ['fill', 20, 20, 0, 0],
    [
      'none',
      (200 * 25.4) / 96,
      (100 * 25.4) / 96,
      (20 - (200 * 25.4) / 96) / 2,
      (20 - (100 * 25.4) / 96) / 2,
    ],
    ['scale-down', 20, 10, 0, 5],
  ] as const)('computes %s image fit', (objectFit, width, height, x, y) => {
    const fit = fitRichTextImage(
      { objectFit, src: '/x', type: 'image' },
      { height: 20, width: 20 },
      { height: 100, width: 200 },
    )
    expect(fit).toEqual({
      height: expect.closeTo(height),
      width: expect.closeTo(width),
      x: expect.closeTo(x),
      y: expect.closeTo(y),
    })
  })
  it('loads slowly without changing layout and cleans up timeout and cancellation', async () => {
    vi.useFakeTimers()
    vi.spyOn(imageLoader, 'loadImageElement').mockImplementation(
      (_src, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
        }),
    )
    const done = vi.fn()
    const pending = loadRichTextImage('/slow', undefined, 100).then(done)
    await vi.advanceTimersByTimeAsync(99)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await pending
    expect(done).toHaveBeenCalledWith(null)
    const controller = new AbortController()
    const cancelled = loadRichTextImage('/slow', controller.signal)
    const rejection = expect(cancelled).rejects.toMatchObject({
      name: 'AbortError',
    })
    controller.abort()
    await rejection
    expect(vi.getTimerCount()).toBe(0)
  })
  it('deduplicates resource requests, reports failures and limits simultaneous loads', async () => {
    const releases: (() => void)[] = []
    let active = 0
    let maximum = 0
    const loader = vi
      .spyOn(imageLoader, 'loadImageElement')
      .mockImplementation(() => {
        active += 1
        maximum = Math.max(active, maximum)
        return new Promise((resolve) =>
          releases.push(() => {
            active -= 1
            resolve(loadedImage())
          }),
        )
      })
    const content = layout(
      Array.from({ length: 6 }, (_, i) => `<img src="/${i}">`).join('') +
        '<img src="/0">',
    )
    const pending = prepareRichTextImages(content)
    expect(loader).toHaveBeenCalledTimes(4)
    while (releases.length) {
      releases.shift()?.()
      await Promise.resolve()
      await Promise.resolve()
    }
    const images = await pending
    expect(images.size).toBe(6)
    expect(loader).toHaveBeenCalledTimes(6)
    expect(maximum).toBe(4)
    loader.mockRejectedValue(new Error('bad image'))
    const warning = vi.fn()
    await prepareRichTextImages(layout('<img src="/bad">'), {
      onWarning: warning,
    })
    expect(warning).toHaveBeenCalledOnce()
  })
  it('bounds image decoding and treats decode errors as individual image failures', async () => {
    vi.useFakeTimers()
    const image = loadedImage()
    const decode = vi.fn().mockRejectedValue(new Error('decode failed'))
    Object.defineProperty(image, 'decode', { value: decode })
    vi.spyOn(imageLoader, 'loadImageElement').mockResolvedValue(image)
    expect(await loadRichTextImage('/bad')).toBeNull()
    decode.mockImplementation(() => new Promise(() => {}))
    const pending = loadRichTextImage('/slow', undefined, 100)
    await vi.advanceTimersByTimeAsync(100)
    expect(await pending).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('waits for images before PDF serialization, clips fit and preserves surrounding text on failures', async () => {
    const loaded = loadedImage(20000, 10000)
    const loader = vi
      .spyOn(imageLoader, 'loadImageElement')
      .mockImplementation(async (src) => {
        if (src === '/bad') {
          throw new Error('bad image')
        }
        return loaded
      })
    const context = {
      beginPath: vi.fn(),
      clip: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: '',
      fillText: vi.fn(),
      font: '',
      rect: vi.fn(),
      restore: vi.fn(),
      save: vi.fn(),
      scale: vi.fn(),
      textBaseline: '',
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    )
    const addImage = vi.fn()
    const pdf = { addImage, link: vi.fn() } as unknown as jsPDF
    const draw = new PdfDraw(pdf, class {} as unknown as typeof GState)
    const result = layout(
      '<p>Before</p><img src="/big" style="width:20mm;height:20mm;object-fit:cover"><img src="/bad" alt="Failed"><p>After</p>',
    )
    const warning = vi.fn()
    const pending = draw.richText(
      result,
      { height: 100, width: 80, x: 0, y: 0 },
      { onWarning: warning },
    )
    expect(addImage).not.toHaveBeenCalled()
    await pending
    expect(loader).toHaveBeenCalledTimes(2)
    expect(context.drawImage).toHaveBeenCalledWith(
      loaded,
      -10,
      expect.any(Number),
      40,
      20,
    )
    expect(context.clip).toHaveBeenCalledTimes(2)
    expect(
      context.fillText.mock.calls.some((call) => call[0] === 'Failed'),
    ).toBe(true)
    expect(
      context.fillText.mock.calls.map((call) => call[0]).join(''),
    ).toContain('BeforeFailedAfter')
    expect(warning).toHaveBeenCalledOnce()
    expect(addImage).toHaveBeenCalledOnce()
    warning.mockClear()
    context.drawImage.mockImplementation(() => {
      throw new Error('cannot draw')
    })
    await draw.richText(
      layout('<p>Before<img src="/big" alt="Draw failed">After</p>'),
      { height: 100, width: 80, x: 0, y: 0 },
      { onWarning: warning },
    )
    expect(warning).toHaveBeenCalledOnce()
    expect(
      context.fillText.mock.calls.some((call) => call[0] === 'Draw failed'),
    ).toBe(true)
    expect(addImage).toHaveBeenCalledTimes(2)
  })
})

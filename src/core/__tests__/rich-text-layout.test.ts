import type { GState, jsPDF } from 'jspdf'

// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import type { RichTextDocument, TextContent } from '../render/rich-text'
import type { RichTextLayoutOptions } from '../render/rich-text-layout'

import { PdfDraw } from '../render/pdf-draw'
import { renderRichTextHtml } from '../render/rich-text'
import {
  collectTextContentFonts,
  layoutTextContent,
  paginateRichTextLayout,
  renderRichTextLayoutHtml,
} from '../render/rich-text-layout'
import { ptToMm } from '../units'

const options: RichTextLayoutOptions = {
  color: '#111111',
  fontFamily: 'Arial',
  fontSize: 10,
  lineHeight: 1.4,
  measure: () => 1,
  width: 4,
}
function plain(value: string): TextContent {
  return { format: 'plain', value }
}
function textOf(layout: ReturnType<typeof layoutTextContent>): string {
  return layout.lines
    .flatMap((line) => line.runs)
    .map((run) => run.text)
    .join('')
}
const mixed: RichTextDocument = {
  children: [
    {
      children: [
        {
          background: '#eee',
          color: '#f00',
          fontSize: 20,
          marks: ['bold', 'underline', 'strike'],
          text: 'A',
          type: 'text',
        },
        { marks: ['italic'], text: 'B', type: 'text' },
      ],
      type: 'paragraph',
    },
  ],
  type: 'doc',
}

describe('shared rich text layout', () => {
  it('wraps long text without losing content and preserves blank lines', () => {
    const layout = layoutTextContent(plain('abcdefghij'), options)
    expect(
      layout.lines.map((line) => textOf({ ...layout, lines: [line] })),
    ).toEqual(['abcd', 'efgh', 'ij'])
    expect(textOf(layout)).toBe('abcdefghij')
    expect(layoutTextContent(plain('A\n\nB\n'), options).lines).toHaveLength(4)
  })
  it('keeps combining marks and emoji sequences together', () => {
    const layout = layoutTextContent(plain('e\u0301👨‍👩‍👧‍👦Z'), {
      ...options,
      width: 1,
    })
    expect(layout.lines.map((line) => line.runs[0].text)).toEqual([
      'e\u0301',
      '👨‍👩‍👧‍👦',
      'Z',
    ])
  })
  it('uses the largest size per line, aligns baselines and retains styles', () => {
    const layout = layoutTextContent(
      { format: 'rich', value: renderRichTextHtml(mixed) },
      options,
    )
    expect(layout.height).toBeCloseTo(ptToMm(20) * 1.4)
    const [first, second] = layout.lines[0].runs
    expect(first.style).toMatchObject({
      background: '#eeeeee',
      color: '#ff0000',
      fontWeight: '700',
      strike: true,
      underline: true,
    })
    expect(second.style.fontStyle).toBe('italic')
    expect(first.y + ptToMm(first.style.fontSize * 0.8)).toBeCloseTo(
      second.y + ptToMm(second.style.fontSize * 0.8),
    )
  })
  it('applies right alignment and spacing without changing content', () => {
    const layout = layoutTextContent(plain('AB'), {
      ...options,
      align: 'right',
      letterSpacing: 1,
      width: 10,
    })
    expect(layout.lines[0].runs[1].x + 1).toBeCloseTo(10)
    expect(layout.lines[0].runs[1].x - layout.lines[0].runs[0].x).toBeCloseTo(
      1 + ptToMm(1),
    )
  })
  it('uses only the fonts on each wrapped line to calculate its height', () => {
    const layout = layoutTextContent(
      {
        format: 'rich',
        value: '<p><span style="font-size:20pt">A</span>BC</p>',
      },
      { ...options, width: 1 },
    )
    expect(layout.lines.map((line) => line.height)).toEqual([
      expect.closeTo(ptToMm(20) * 1.4),
      expect.closeTo(ptToMm(10) * 1.4),
      expect.closeTo(ptToMm(10) * 1.4),
    ])
  })
  it('paginates exactly once at boundaries and rebases coordinates', () => {
    const layout = layoutTextContent(plain('abcdefghijkl'), options)
    const lineHeight = layout.lines[0].height
    const chunks = paginateRichTextLayout(layout, () => lineHeight * 2)
    expect(chunks.map((chunk) => chunk.lines.length)).toEqual([2, 1])
    expect(chunks.map(textOf).join('')).toBe('abcdefghijkl')
    expect(chunks[1].lines[0].y).toBe(0)
    expect(chunks[1].lines[0].runs[0].y).toBeCloseTo(layout.lines[0].runs[0].y)
    expect(layout.lines[2].y).toBeCloseTo(lineHeight * 2)
  })
  it('leaves the first fragment empty when only the next page can hold a line', () => {
    const layout = layoutTextContent(plain('A'), options)
    const chunks = paginateRichTextLayout(layout, (index) =>
      index === 0 ? 0 : 100,
    )
    expect(chunks.map((chunk) => chunk.lines.length)).toEqual([0, 1])
    expect(() => paginateRichTextLayout(layout, () => 0)).toThrow()
    expect(() => paginateRichTextLayout(layout, () => NaN)).toThrow()
    expect(() =>
      layoutTextContent(plain('A'), { ...options, width: 0 }),
    ).toThrow()
  })
  it('collects bold and italic font requests before layout and does not mutate content', () => {
    const before = JSON.stringify(mixed)
    const fonts = collectTextContentFonts(
      { format: 'rich', value: renderRichTextHtml(mixed) },
      options,
    )
    expect(fonts).toContainEqual({
      family: 'Arial',
      style: 'normal',
      text: 'A',
      weight: '700',
    })
    expect(fonts).toContainEqual({
      family: 'Arial',
      style: 'italic',
      text: 'B',
      weight: '400',
    })
    expect(JSON.stringify(mixed)).toBe(before)
  })
  it('renders safe positioned HTML with the same run coordinates', () => {
    const layout = layoutTextContent(plain('<&'), options)
    const host = document.createElement('div')
    host.innerHTML = renderRichTextLayoutHtml(layout)
    expect(host.textContent).toBe('<&')
    expect(host.querySelectorAll('span')).toHaveLength(2)
    expect(renderRichTextLayoutHtml(layout)).toContain('position: absolute')
  })
  it('draws all rich marks and colors into PDF without plain text fallback', () => {
    const layout = layoutTextContent(
      { format: 'rich', value: renderRichTextHtml(mixed) },
      options,
    )
    const fillText = vi.fn()
    const fillRect = vi.fn()
    const context = {
      fillRect,
      fillStyle: '',
      fillText,
      font: '',
      scale: vi.fn(),
      textBaseline: '',
    }
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as unknown as CanvasRenderingContext2D)
    const addImage = vi.fn()
    const pdf = { addImage, link: vi.fn() } as unknown as jsPDF
    const draw = new PdfDraw(pdf, class {} as unknown as typeof GState)
    draw.richText(layout, { height: 20, width: 10, x: 1, y: 2 })
    expect(fillText.mock.calls.map((call) => call[0])).toEqual(['A', 'B'])
    expect(fillRect).toHaveBeenCalledTimes(3)
    expect(addImage).toHaveBeenCalledOnce()
    spy.mockRestore()
  })
})

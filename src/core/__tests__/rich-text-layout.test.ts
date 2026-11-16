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

  it('applies first-line indent, whitespace modes and fixed line height', () => {
    const indented = layoutTextContent(
      { format: 'rich', value: '<p style="text-indent:2mm">ABCDEFG</p>' },
      { ...options, width: 5 },
    )
    expect(indented.lines[0].runs[0].x).toBeCloseTo(2)
    expect(indented.lines[0].runs.map((run) => run.text).join('')).toBe('ABC')
    expect(indented.lines[1].runs[0].x).toBeCloseTo(0)

    const collapsed = layoutTextContent(
      {
        format: 'rich',
        value: '<p style="white-space:normal">A  <span>B</span></p>',
      },
      { ...options, width: 20 },
    )
    expect(textOf(collapsed)).toBe('A B')

    const pre = layoutTextContent(
      { format: 'rich', value: '<p style="white-space:pre">A  B</p>' },
      { ...options, width: 20 },
    )
    expect(textOf(pre)).toBe('A  B')

    const fixed = layoutTextContent(
      { format: 'rich', value: '<p style="line-height:20pt">A</p>' },
      options,
    )
    expect(fixed.lines[0].height).toBeCloseTo(ptToMm(20))
  })

  it('keeps explicit breaks and avoids duplicate spacing at line boundaries', () => {
    const layout = layoutTextContent(
      { format: 'rich', value: '<p style="white-space:normal">A <br> B</p>' },
      { ...options, width: 20 },
    )
    expect(layout.lines).toHaveLength(2)
    expect(textOf(layout)).toBe('AB')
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
  it('positions superscript and subscript on a shared line', () => {
    const layout = layoutTextContent(
      { format: 'rich', value: '<p>H<sup>+</sup><sub>2</sub></p>' },
      { ...options, width: 20 },
    )
    const runs = layout.lines[0].runs
    expect(runs.find((run) => run.text === '+')?.style.verticalAlign).toBe(
      'super',
    )
    expect(runs.find((run) => run.text === '2')?.style.verticalAlign).toBe(
      'sub',
    )
    expect(runs.find((run) => run.text === '+')?.y).toBeLessThan(
      runs.find((run) => run.text === 'H')?.y ?? 0,
    )
  })
  it('resolves block inheritance once and allows nested typography resets', () => {
    const layout = layoutTextContent(
      {
        format: 'rich',
        value:
          '<p style="vertical-align:super;line-height:30pt"><b><i>' +
          '<span style="vertical-align:baseline;font-weight:normal;font-style:normal;line-height:normal">A</span>' +
          'B</i></b></p>',
      },
      { ...options, width: 20 },
    )
    const [normal, raised] = layout.lines[0].runs
    expect(normal.style).toMatchObject({
      fontSize: 10,
      fontStyle: 'normal',
      fontWeight: '400',
      lineHeight: 'normal',
      verticalAlign: 'baseline',
    })
    expect(normal.style.lineHeightPt).toBeUndefined()
    expect(raised.style).toMatchObject({
      fontSize: 8,
      fontStyle: 'italic',
      fontWeight: '700',
    })
    expect(layout.lines[0].height).toBeCloseTo(ptToMm(30))
    const resetOnly = layoutTextContent(
      {
        format: 'rich',
        value:
          '<p style="line-height:30pt"><span style="line-height:normal">A</span></p>',
      },
      options,
    )
    expect(resetOnly.height).toBeCloseTo(ptToMm(14))
  })
  it('preserves explicit superscript sizes and vertical offsets when paginating', () => {
    const layout = layoutTextContent(
      {
        format: 'rich',
        value:
          '<p style="font-size:20pt;line-height:1">H<sup>+</sup><sub>2</sub><br>H<sup>+</sup><sub>2</sub></p>',
      },
      { ...options, width: 20 },
    )
    expect(layout.lines[0].runs.map((run) => run.style.fontSize)).toEqual([
      20, 16, 16,
    ])
    for (const line of layout.lines) {
      for (const run of line.runs) {
        expect(run.y).toBeGreaterThanOrEqual(line.y - 0.000001)
        expect(run.y + ptToMm(run.style.fontSize)).toBeLessThanOrEqual(
          line.y + line.height + 0.000001,
        )
      }
    }
    const fragments = paginateRichTextLayout(
      layout,
      () => layout.lines[0].height,
    )
    expect(fragments).toHaveLength(2)
    expect(fragments[1].lines[0].runs.map((run) => run.y)).toEqual(
      layout.lines[1].runs.map((run) => run.y - layout.lines[1].y),
    )
  })
  it.each([
    ['normal', 'A B C', 1],
    ['nowrap', 'A B C', 1],
    ['pre-line', 'A BC', 2],
    ['pre', 'A  B  C', 2],
    ['pre-wrap', 'A  B  C', 2],
    ['break-spaces', 'A  B  C', 2],
  ])(
    'handles %s whitespace across spans and newlines',
    (mode, text, lineCount) => {
      const layout = layoutTextContent(
        {
          format: 'rich',
          value: `<p style="white-space:${mode}">A <span> B \n C</span></p>`,
        },
        { ...options, width: 20 },
      )
      expect(textOf(layout)).toBe(text)
      expect(layout.lines).toHaveLength(lineCount)
      const nbsp = layoutTextContent(
        {
          format: 'rich',
          value: `<p style="white-space:${mode}">A&nbsp;&nbsp;B</p>`,
        },
        { ...options, width: 20 },
      )
      expect(textOf(nbsp)).toBe('A\u00a0\u00a0B')
    },
  )
  it.each(['pre', 'nowrap'])('disables soft wrapping for %s', (mode) => {
    const layout = layoutTextContent(
      {
        format: 'rich',
        value: `<p style="white-space:${mode}">ABCDEF<br>G</p>`,
      },
      options,
    )
    expect(
      layout.lines.map((line) => line.runs.map((run) => run.text).join('')),
    ).toEqual(['ABCDEF', 'G'])
  })
  it('honors word breaking and overflow wrapping policies', () => {
    const render = (style: string, text: string) =>
      layoutTextContent(
        { format: 'rich', value: `<p style="${style}">${text}</p>` },
        options,
      )
    expect(
      render('word-break:keep-all;overflow-wrap:normal', '中文测试文本').lines,
    ).toHaveLength(1)
    expect(
      render('word-break:keep-all;overflow-wrap:anywhere', '中文测试文本')
        .lines,
    ).toHaveLength(2)
    expect(render('overflow-wrap:normal', 'ABCDEF').lines).toHaveLength(1)
    expect(
      render('word-break:break-all;overflow-wrap:normal', 'ABCDEF').lines,
    ).toHaveLength(2)
    expect(render('overflow-wrap:anywhere', 'ABCDEF').lines).toHaveLength(2)
  })
  it('measures per-run letter and word spacing without duplicating positioned CSS', () => {
    const layout = layoutTextContent(
      {
        format: 'rich',
        value:
          '<p style="letter-spacing:1pt;word-spacing:2pt">A B<span style="letter-spacing:0;word-spacing:normal"> C</span></p>',
      },
      { ...options, width: 20 },
    )
    const runs = layout.lines[0].runs
    expect(runs[1].x).toBeCloseTo(1 + ptToMm(1))
    expect(runs[1].width).toBeCloseTo(1 + ptToMm(2))
    expect(runs[3].x).toBeCloseTo(runs[2].x + 1)
    expect(runs[3].width).toBe(1)
    expect(renderRichTextLayoutHtml(layout)).not.toMatch(
      /letter-spacing|word-spacing/u,
    )
    const wrapped = layoutTextContent(
      { format: 'rich', value: '<p style="letter-spacing:1pt">ABC</p>' },
      { ...options, width: 2 + ptToMm(1) },
    )
    expect(wrapped.lines).toHaveLength(2)
    expect(wrapped.lines[1].runs[0].x).toBe(0)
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
  it.each(['solid', 'double', 'dotted', 'dashed', 'wavy'])(
    'draws %s PDF decorations with the requested color and shared coordinates',
    (style) => {
      const layout = layoutTextContent(
        {
          format: 'rich',
          value: `<p><span style="text-decoration:underline ${style} red">A</span></p>`,
        },
        options,
      )
      const rectangles: unknown[][] = []
      const context = {
        beginPath: vi.fn(),
        fillRect: vi.fn((...args: number[]) => {
          rectangles.push([context.fillStyle, ...args])
        }),
        fillStyle: '',
        fillText: vi.fn(),
        font: '',
        lineTo: vi.fn(),
        lineWidth: 0,
        moveTo: vi.fn(),
        scale: vi.fn(),
        stroke: vi.fn(),
        strokeStyle: '',
        textBaseline: '',
      }
      const spy = vi
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockReturnValue(context as unknown as CanvasRenderingContext2D)
      try {
        const pdf = { addImage: vi.fn(), link: vi.fn() } as unknown as jsPDF
        new PdfDraw(pdf, class {} as unknown as typeof GState).richText(
          layout,
          { height: 20, width: 10, x: 1, y: 2 },
        )
        const run = layout.lines[0].runs[0]
        expect(context.fillText).toHaveBeenCalledWith(
          'A',
          run.x,
          expect.closeTo(run.y + ptToMm(8)),
        )
        if (style === 'wavy') {
          expect(context.stroke).toHaveBeenCalledOnce()
          expect(context.strokeStyle).toBe('#ff0000')
          expect(context.lineTo).toHaveBeenCalled()
        } else {
          expect(rectangles.length).toBeGreaterThanOrEqual(
            style === 'double' ? 2 : 1,
          )
          expect(rectangles.every(([color]) => color === '#ff0000')).toBe(true)
        }
      } finally {
        spy.mockRestore()
      }
    },
  )
})

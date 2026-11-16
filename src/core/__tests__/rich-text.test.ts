import { describe, expect, it } from 'vitest'

import type { RichTextDocument } from '../render/rich-text'

import {
  isRichTextDocument,
  parseRichTextHtml,
  renderRichTextHtml,
  renderTextContentHtml,
  RICH_TEXT_STYLE_ALLOWLIST,
  richTextToPlainText,
} from '../render/rich-text'
import { sanitizeRichTextHtml } from '../render/rich-text-html'

const document: RichTextDocument = {
  children: [
    {
      children: [
        { marks: ['bold'], text: '<安全>', type: 'text' },
        { type: 'break' },
        {
          children: [{ text: '危险链接', type: 'text' }],
          href: 'javascript:alert(1)',
          type: 'link',
        },
      ],
      type: 'paragraph',
    },
    {
      children: [
        {
          children: [
            { children: [{ text: '项目', type: 'text' }], type: 'paragraph' },
          ],
          type: 'list-item',
        },
      ],
      type: 'bullet-list',
    },
  ],
  type: 'doc',
}

describe('rich text renderer', () => {
  it('preserves image dimensions supplied as HTML attributes', () => {
    const html = sanitizeRichTextHtml(
      '<img src="/image.png" width="96" height="48" alt="Picture" />',
    )
    expect(Number(html.match(/; width: ([\d.]+)mm/u)?.[1])).toBeCloseTo(25.4)
    expect(Number(html.match(/; height: ([\d.]+)mm/u)?.[1])).toBeCloseTo(12.7)
    expect(html).toContain('alt="Picture"')
  })
  it('preserves nested box styles and CSS shorthand order while filtering unsafe input', () => {
    const html = sanitizeRichTextHtml(
      '<div onclick="alert(1)" style="padding:2mm;border:1px solid red;border-left:3px dashed blue;border:2px solid green;position:fixed;background-color:rgba(255,0,0,.3)">' +
        '<span style="text-decoration:overline 2px rebeccapurple;vertical-align:middle">A&amp;B</span>' +
        '<a href="javascript:alert(1)">Unsafe link</a><script>alert(1)</script></div>',
    )
    expect(html).toContain('padding:2mm')
    expect(html).toContain('border-left:3px dashed blue;border:2px solid green')
    expect(html).toContain('background-color:rgba(255,0,0,.3)')
    expect(html).toContain('text-decoration:overline 2px rebeccapurple')
    expect(html).toContain('vertical-align:middle')
    expect(html).toContain('A&amp;B')
    expect(html).not.toMatch(/onclick|javascript:|<script|position:fixed/u)
  })
  it('keeps the exact style allowlist and ignores unsafe or unknown declarations', () => {
    expect(RICH_TEXT_STYLE_ALLOWLIST).toEqual([
      'color',
      'font-family',
      'font-size',
      'font-weight',
      'font-style',
      'text-align',
      'text-decoration',
      'text-decoration-color',
      'text-decoration-line',
      'text-decoration-style',
      'text-indent',
      'line-height',
      'letter-spacing',
      'word-spacing',
      'white-space',
      'word-break',
      'overflow-wrap',
      'vertical-align',
      'margin',
      'margin-top',
      'margin-right',
      'margin-bottom',
      'margin-left',
      'padding',
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'border',
      'border-top',
      'border-right',
      'border-bottom',
      'border-left',
      'border-width',
      'border-style',
      'border-color',
      'border-radius',
      'background-color',
      'width',
      'height',
      'min-width',
      'min-height',
      'max-width',
      'max-height',
      'object-fit',
      'object-position',
    ])
    const parsed = parseRichTextHtml(
      '<p style="position:fixed;color:red;line-height:bad;background:url(x)">' +
        '<u><span style="text-decoration:none">A</span>B</u></p>',
    )
    expect(parsed.children[0]).toMatchObject({
      children: [
        { marks: [], text: 'A' },
        { marks: ['underline'], text: 'B' },
      ],
    })
  })

  it('rejects unsafe direct style fields before rendering', () => {
    expect(
      isRichTextDocument({
        children: [
          {
            children: [
              { fontFamily: 'Arial; color:red', text: 'x', type: 'text' },
            ],
            type: 'paragraph',
          },
        ],
        type: 'doc',
      }),
    ).toBe(false)
    expect(
      isRichTextDocument({
        children: [
          {
            children: [
              { text: 'x', textDecorationStyle: 'url(x)', type: 'text' },
            ],
            type: 'paragraph',
          },
        ],
        type: 'doc',
      }),
    ).toBe(false)
  })
  it('parses superscript, subscript and allowlisted styles', () => {
    const parsed = parseRichTextHtml(
      '<p style="text-indent:4mm;position:absolute"><span style="font-family:Arial;line-height:1.5;letter-spacing:2pt;vertical-align:super">x</span><sub>2</sub></p>',
    )
    const paragraph = parsed.children[0]
    expect(paragraph).toMatchObject({ style: { textIndent: 4 } })
    if (paragraph.type !== 'paragraph') {
      return
    }
    expect(paragraph.children[0]).toMatchObject({
      fontFamily: 'Arial',
      letterSpacing: 2,
      lineHeight: 1.5,
      verticalAlign: 'super',
    })
    expect(paragraph.children[1]).toMatchObject({ verticalAlign: 'sub' })
    expect(renderRichTextHtml(parsed)).not.toContain('position:absolute')
  })
  it('normalizes physical lengths, keeps font names and respects decoration order', () => {
    const parsed = parseRichTextHtml(
      '<p style="text-indent:1cm;font-family:&quot;Source Han Sans&quot;,sans-serif;font-size:16px;letter-spacing:1mm;word-spacing:normal">' +
        '<span style="text-decoration-color:blue;text-decoration:underline dashed rgb(255, 0, 0)">A</span>' +
        '<span style="text-decoration:underline dashed red;text-decoration-line:line-through;text-decoration-style:double">B</span></p>',
    )
    expect(isRichTextDocument(parsed)).toBe(true)
    expect(parsed.children[0]).toMatchObject({
      children: [
        {
          letterSpacing: expect.closeTo(72 / 25.4),
          marks: ['underline'],
          textDecorationColor: '#ff0000',
          textDecorationStyle: 'dashed',
          wordSpacing: 0,
        },
        {
          marks: ['strike'],
          textDecorationColor: '#ff0000',
          textDecorationStyle: 'double',
        },
      ],
      style: { fontFamily: 'Source Han Sans', fontSize: 12, textIndent: 10 },
    })
  })

  it('ignores invalid property values and text-phase box styles', () => {
    const parsed = parseRichTextHtml(
      '<p style="font-family:expression(x);font-size:2em;font-weight:1200;white-space:invalid;line-height:0.01pt;letter-spacing:calc(1px);text-indent:3000pt;color:red;margin:20px;border:1px solid red;width:1px">A</p>',
    )
    expect(isRichTextDocument(parsed)).toBe(true)
    expect(parsed.children[0]).toMatchObject({
      children: [{ color: '#ff0000', text: 'A' }],
    })
    const html = renderRichTextHtml(parsed)
    expect(html).not.toMatch(
      /expression|invalid|calc\(|3000|border|width:1px|margin:20px/u,
    )
  })

  it('parses pasted HTML with nested blocks, entities, lists and inline styles', () => {
    const parsed = parseRichTextHtml(
      'Before<div><p style="text-align:center"><b>A &amp; B</b><br>' +
        '<span style="font-size:24px;color:rgb(255,0,0);background-color:#eee;font-style:italic;text-decoration:underline line-through">C</span></p>' +
        '<ol start="3"><li>One<ul><li><a href="https://example.test/">Two</a></li></ul></li></ol></div>After',
    )
    expect(isRichTextDocument(parsed)).toBe(true)
    expect(richTextToPlainText(parsed)).toBe(
      'Before\nA & B\nC\nOne\nTwo\nAfter',
    )
    expect(parsed.children[1]).toMatchObject({
      align: 'center',
      children: [
        { marks: ['bold'], text: 'A & B' },
        { type: 'break' },
        {
          background: '#eeeeee',
          color: '#ff0000',
          fontSize: 18,
          marks: ['italic', 'underline', 'strike'],
          text: 'C',
        },
      ],
    })
    expect(renderRichTextHtml(parsed)).toContain('<ol start="3"')
  })

  it('drops active HTML and unsafe styles without loading resources', () => {
    const source =
      '<script>alert(1)</script><style>body{color:red}</style>' +
      '<img src="https://example.test/x" onerror="alert(1)">' +
      '<p onclick="alert(1)" style="position:fixed;background:url(x)">' +
      '<a href="javascript:alert(1)">Safe</a><iframe src="x">Hidden</iframe></p>'
    const html = renderTextContentHtml({ format: 'rich', value: source })
    expect(richTextToPlainText(source)).toBe('\nSafe')
    expect(html).toContain('Safe')
    expect(html).not.toMatch(
      /script|onclick|onerror|iframe|url\(|position:fixed/u,
    )
  })

  it('renders only the supported semantic HTML', () => {
    const html = renderRichTextHtml(document)

    expect(html).toContain('&lt;安全&gt;')
    expect(html).toContain('<strong>')
    expect(html).toContain('<br />')
    expect(html).toContain('危险链接')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<ul ')
  })

  it('extracts text for non-HTML output paths', () => {
    expect(richTextToPlainText(document)).toBe('<安全>\n危险链接\n项目')
  })

  it('rejects malformed structures instead of falsely narrowing them', () => {
    expect(isRichTextDocument({ children: [null], type: 'doc' })).toBe(false)
    expect(
      isRichTextDocument({
        children: [{ text: 'x', type: 'script' }],
        type: 'doc',
      }),
    ).toBe(false)
    expect(
      isRichTextDocument({
        children: [
          {
            children: [
              {
                children: [{ children: [], href: '#y', type: 'link' }],
                href: '#x',
                type: 'link',
              },
            ],
            type: 'paragraph',
          },
        ],
        type: 'doc',
      }),
    ).toBe(false)
    expect(() =>
      renderRichTextHtml({
        children: [null],
        type: 'doc',
      } as unknown as RichTextDocument),
    ).toThrow()
  })

  it('rejects cycles, excessive depth and injected styles', () => {
    const cyclic: Record<string, unknown> = {
      children: [],
      type: 'bullet-list',
    }
    cyclic.children = [{ children: [cyclic], type: 'list-item' }]
    expect(isRichTextDocument({ children: [cyclic], type: 'doc' })).toBe(false)
    let nested: unknown = { children: [], type: 'paragraph' }
    for (let index = 0; index < 40; index += 1) {
      nested = {
        children: [{ children: [nested], type: 'list-item' }],
        type: 'bullet-list',
      }
    }
    expect(isRichTextDocument({ children: [nested], type: 'doc' })).toBe(false)
    expect(
      isRichTextDocument({
        children: [
          {
            children: [
              { color: 'red;position:fixed', text: 'x', type: 'text' },
            ],
            type: 'paragraph',
          },
        ],
        type: 'doc',
      }),
    ).toBe(false)
  })

  it('preserves nested list semantics and ordered starts', () => {
    const nested: RichTextDocument = {
      children: [
        {
          children: [
            {
              children: [
                { children: [{ text: 'A', type: 'text' }], type: 'paragraph' },
                {
                  children: [
                    {
                      children: [
                        {
                          children: [{ text: 'B', type: 'text' }],
                          type: 'paragraph',
                        },
                      ],
                      type: 'list-item',
                    },
                  ],
                  type: 'bullet-list',
                },
              ],
              type: 'list-item',
            },
          ],
          start: 3,
          type: 'ordered-list',
        },
      ],
      type: 'doc',
    }
    expect(renderRichTextHtml(nested)).toContain('<ol start="3"')
    expect(richTextToPlainText(nested)).toBe('A\nB')
  })

  it('escapes plain content and renders rich content through the same dispatcher', () => {
    expect(renderTextContentHtml({ format: 'plain', value: '<b>x</b>' })).toBe(
      '&lt;b&gt;x&lt;/b&gt;',
    )
    expect(
      renderTextContentHtml({ format: 'rich', value: '<p><b>x</b></p>' }),
    ).toBe(renderRichTextHtml(parseRichTextHtml('<p><b>x</b></p>')))
  })

  it('escapes safe links and discards obfuscated unsafe protocols', () => {
    const links: RichTextDocument = {
      children: [
        {
          children: [
            {
              children: [{ text: 'safe', type: 'text' }],
              href: 'https://example.test/?a=1&b="x"',
              type: 'link',
            },
            {
              children: [{ text: 'unsafe', type: 'text' }],
              href: 'java\nscript:alert(1)',
              type: 'link',
            },
          ],
          type: 'paragraph',
        },
      ],
      type: 'doc',
    }
    const html = renderRichTextHtml(links)
    expect(html).toContain('a=1&amp;b=&quot;x&quot;')
    expect(html.match(/<a /g)).toHaveLength(1)
    expect(html).toContain('unsafe')
  })
})

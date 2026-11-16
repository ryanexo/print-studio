import { describe, expect, it } from 'vitest'

import type { RichTextDocument } from '../render/rich-text'

import {
  isRichTextDocument,
  parseRichTextHtml,
  renderRichTextHtml,
  renderTextContentHtml,
  richTextToPlainText,
} from '../render/rich-text'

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
    expect(richTextToPlainText(source)).toBe('Safe')
    expect(html).toContain('Safe')
    expect(html).not.toMatch(
      /script|onclick|onerror|iframe|src=|url\(|position:fixed/u,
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

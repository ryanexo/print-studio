import { beforeEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '@/elements'

import type { PrintDocument } from '../types'

import { expandDocument } from '../document-expand'
import {
  BLANK_TEMPLATE_ID,
  createBlankTemplate,
  createElement,
  createPage,
  createTemplate,
  deserializeDocument,
  findElement,
  findElementContainer,
  NO_TEMPLATE_ID,
  resolveDocumentTemplate,
  resolvePageTemplates,
  resolveTemplateBase,
} from '../document-model'

beforeEach(() => {
  registerBuiltinElements()
})

function buildDocument(): PrintDocument {
  const { document } = deserializeDocument({
    pages: [
      {
        elements: [
          { id: 'e1', props: { text: '内容' }, type: 'text', x: 2, y: 2 },
        ],
        id: 'p1',
      },
      { elements: [], id: 'p2', templateId: 'tpl-header' },
      { elements: [], id: 'p3', templateId: 'missing-template' },
    ],
    templates: [
      {
        background: '#ffeecc',
        id: 'tpl-header',
        name: '页眉模板',
        page: {
          elements: [{ id: 'tpl-el', props: { text: '页眉' }, type: 'text' }],
          guides: [{ orientation: 'horizontal', position: 10 }],
        },
      },
    ],
  })
  return document
}

describe('page templates deserialization', () => {
  it('always keeps a builtin blank template after deserialization', () => {
    const { document } = deserializeDocument({ pages: [{ id: 'p1' }] })
    const blank = document.templates?.find(
      (template) => template.id === BLANK_TEMPLATE_ID,
    )
    expect(blank?.builtin).toBe(true)
    expect(blank?.background).toBeUndefined()
    expect(blank?.page.elements).toEqual([])
  })

  it('restores template content and drops dangling page references', () => {
    const doc = buildDocument()
    const master = doc.templates?.find(
      (template) => template.id === 'tpl-header',
    )
    expect(master?.name).toBe('页眉模板')
    expect(master?.background).toBe('#ffeecc')
    expect(master?.page.elements).toHaveLength(1)
    // 约定：容器 page.id 对齐模板 id
    expect(master?.page.id).toBe('tpl-header')
    // 悬空引用归位空白语义
    expect(doc.pages[2].templateId).toBeUndefined()
    // 缺省 / 悬空引用都解析到内置空白模板
    expect(resolveDocumentTemplate(doc, doc.pages[0])?.id).toBe(
      BLANK_TEMPLATE_ID,
    )
    expect(resolveDocumentTemplate(doc, doc.pages[1])?.id).toBe('tpl-header')
    expect(resolveDocumentTemplate(doc, doc.pages[2])?.id).toBe(
      BLANK_TEMPLATE_ID,
    )
  })
})

describe('resolvePageTemplates', () => {
  it('keeps retained even-page content addressable when facing pages are disabled', () => {
    const template = createTemplate('Template')
    template.evenPage = createPage()
    template.facingPages = false
    const node = createElement('text')
    template.evenPage.elements = [node]
    const document = {
      name: 'Doc',
      pages: [],
      templates: [template],
      version: '1.0',
    }
    expect(findElementContainer(document, template.evenPage.id)).toBe(
      template.evenPage,
    )
    expect(findElement(document, node.id)?.node).toBe(node)
  })

  it('honors base template parity in both preview and materialization', () => {
    const base = createTemplate('Base')
    base.oddPages = false
    base.page.elements = [createElement('text')]
    const child = createTemplate('Child')
    child.baseTemplateId = base.id
    const document = {
      name: 'Doc',
      pages: [],
      templates: [base, child],
      version: '1.0',
    }
    expect(resolveTemplateBase(document, child, 1)).toBeUndefined()
    expect(resolveTemplateBase(document, child, 2)?.page.elements).toHaveLength(
      1,
    )
  })

  it('restores facing pages and resolves the matching side throughout inheritance', () => {
    const base = createTemplate('Base')
    base.facingPages = true
    base.page.elements = [createElement('text', { props: { text: 'odd' } })]
    base.evenPage = createPage()
    base.evenPage.elements = [
      createElement('text', { props: { text: 'even' } }),
    ]
    base.evenPage.guides = [
      { id: 'base-guide', orientation: 'vertical', position: 12 },
    ]
    const child = createTemplate('Child')
    child.baseTemplateId = base.id
    child.facingPages = true
    child.evenPage = createPage()
    child.evenPage.elements = [
      createElement('text', { props: { text: 'child-even' } }),
    ]
    const { document } = deserializeDocument({
      pages: [
        { templateId: child.id },
        {
          guides: [
            { id: 'page-guide', orientation: 'horizontal', position: 30 },
          ],
          templateId: child.id,
        },
      ],
      templates: [base, child],
    })
    const restored = document.templates?.find(
      (template) => template.id === child.id,
    )
    expect(restored?.evenPage?.id).toBe(`${child.id}-even`)
    const output = resolvePageTemplates(document)
    expect(output.pages[0].elements.map((node) => node.props.text)).toEqual([
      'odd',
    ])
    expect(output.pages[1].elements.map((node) => node.props.text)).toEqual([
      'even',
      'child-even',
    ])
    expect(output.pages[1].guides).toEqual(document.pages[1].guides)
    expect(
      resolveDocumentTemplate(document, document.pages[1])?.page.guides,
    ).toEqual([])
  })

  it('inherits template content and lets the derived background override its base', () => {
    const doc = buildDocument()
    const base = doc.templates?.find((item) => item.id === 'tpl-header')
    expect(base).toBeDefined()
    const child = createTemplate('Child')
    child.baseTemplateId = 'tpl-header'
    child.background = '#123456'
    child.page.elements = [createElement('text', { props: { text: 'Child' } })]
    doc.templates?.push(child)
    doc.pages[1].templateId = child.id
    const output = resolvePageTemplates(doc)
    expect(output.pages[1].elements.map((node) => node.props.text)).toEqual([
      '页眉',
      'Child',
    ])
    expect(output.pages[1].background).toBe('#123456')
    expect(output.pages[1].guides).toEqual([])
  })

  it('rejects circular inheritance', () => {
    const doc = buildDocument()
    const child = createTemplate('Child')
    child.baseTemplateId = child.id
    doc.templates?.push(child)
    doc.pages[1].templateId = child.id
    expect(() => resolvePageTemplates(doc)).toThrow()
  })

  it('preserves an explicit none reference even when the default template has content', () => {
    const blank = createBlankTemplate()
    blank.page.elements = [createElement('text')]
    const { document } = deserializeDocument({
      pages: [{ templateId: NO_TEMPLATE_ID }],
      templates: [blank],
    })
    expect(document.pages[0].templateId).toBe(NO_TEMPLATE_ID)
    expect(resolvePageTemplates(document).pages[0].elements).toHaveLength(0)
  })

  it('materializes template elements below page elements with live background', () => {
    const doc = buildDocument()
    const resolved = resolvePageTemplates(doc)
    const applied = resolved.pages[1]
    // 模板元素在前（叠放更底层），重新编号避免跨页重复 id
    expect(applied.elements).toHaveLength(1)
    expect(applied.elements[0].props.text).toBe('页眉')
    expect(applied.elements[0].id).not.toBe('tpl-el')
    expect(applied.background).toBe('#ffeecc')
    expect(applied.guides).toEqual(doc.pages[1].guides)
    // 物化输出剥离 templateId，保证管线重复调用幂等
    expect(applied.templateId).toBeUndefined()
    // 未应用非空白模板的页面保持原样（空白模板无内容时无感）
    expect(resolved.pages[0]).toBe(doc.pages[0])
    expect(resolved.pages[2]).toBe(doc.pages[2])
  })

  it('materializes edited blank template content for default pages', () => {
    const blank = createBlankTemplate()
    blank.page.elements = [
      createElement('text', { props: { text: '默认页脚' }, y: 280 }),
    ]
    const { document } = deserializeDocument({
      pages: [{ elements: [], id: 'p1' }],
      templates: [blank],
    })
    const resolved = resolvePageTemplates(document)
    expect(resolved.pages[0].elements[0].props.text).toBe('默认页脚')
    // 空白模板未指定背景：页面沿用自身背景
    expect(resolved.pages[0].background).toBe(document.pages[0].background)
  })

  it('is idempotent across repeated resolution', () => {
    const doc = buildDocument()
    const once = resolvePageTemplates(doc)
    const twice = resolvePageTemplates(once)
    expect(twice.pages[1].elements).toHaveLength(1)
    expect(twice.pages[1].background).toBe('#ffeecc')
  })
})

describe('expandDocument with page templates', () => {
  it('carries template header onto continuation pages', () => {
    const master = createTemplate('页眉模板', { height: 60, width: 60 })
    master.background = '#fffeee'
    master.page.elements = [
      createElement('text', { height: 5, props: { text: '页眉' }, y: 0 }),
    ]
    const page = createPage(60, 60, 'Page')
    page.id = 'page'
    page.templateId = master.id
    const member = createElement('text', {
      height: 20,
      props: { text: '{{ name }}:{{ $index }}' },
      width: 20,
      x: 5,
      y: 10,
    })
    page.elements = [member]
    const doc: PrintDocument = {
      name: 'Doc',
      pages: [page],
      repeatGroups: [
        {
          collection: 'items',
          columns: 1,
          direction: 'vertical',
          elementIds: [member.id],
          gapX: 2,
          gapY: 2,
          id: 'g1',
          name: 'Group',
          pageId: page.id,
        },
      ],
      templates: [createBlankTemplate(), master],
      version: '1.0',
    }

    const result = expandDocument(doc, {
      items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    })
    expect(result.warnings).toEqual([])
    expect(result.document.pages).toHaveLength(2)
    // 模板页眉在每个输出页重复（含延续页）
    for (const outputPage of result.document.pages) {
      expect(outputPage.elements[0].props.text).toBe('页眉')
    }
    // 模板背景实时生效并被延续页继承
    expect(result.document.pages[0].background).toBe('#fffeee')
    expect(result.document.pages[1].background).toBe('#fffeee')
  })
})

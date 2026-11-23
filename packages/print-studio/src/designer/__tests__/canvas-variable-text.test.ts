// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import { ZIndexKey } from '@/composables/use-z-index'
import { WarningCollector } from '@/core/data-context'
import { resolveDocumentVariableNode } from '@/core/document-variable-resolver'
import { registerBuiltinElements } from '@/elements'

import PageView from '../components/stage/page-view.vue'
import { getEditorContext } from '../context/editor-context'
import { elementPreviewsPlugin } from '../plugins/element-previews'

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
let pinia: ReturnType<typeof createPinia>
let disposePreviews: (() => void) | void

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  ctx.store().document.create()
  ctx.store().dataSource.upsert({
    key: 'data',
    label: '订单',
    sampleData: { orderNo: '{{ literal }}' },
    schema: [{ label: '单号', name: 'orderNo', type: 'string' }],
    type: 'object',
  })
  disposePreviews = elementPreviewsPlugin.setup(ctx)
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  disposePreviews?.()
  disposePinia(pinia)
})

function mountCanvas(text: string) {
  const store = ctx.store()
  const node = store.element.add('text')
  if (!node) {
    throw new Error('Missing text element')
  }
  store.element.updateProps(node.id, { text })
  const wrapper = mount(PageView, {
    attachTo: document.body,
    global: {
      provide: { [ZIndexKey]: ctx.zIndex },
      stubs: {
        FollowOverlay: true,
        GuidesLayer: true,
        RepeatOverlay: true,
        SelectionOverlay: true,
      },
    },
    props: {
      offsetX: 0,
      offsetY: 0,
      page: store.page.active,
      pxPerMm: 4,
    },
  })
  wrappers.push(wrapper)
  return { node, wrapper }
}

describe('canvas variable text', () => {
  it('preserves only declared expression properties without coupling them to inline editing', async () => {
    const { node, wrapper } = mountCanvas('{{ $document.pageNumber }}')
    const definition = ctx.elements.get(node.type)
    if (!definition) {
      throw new Error('Missing text definition')
    }
    const capability = definition.inlineEditable
    try {
      delete definition.inlineEditable
      ctx.store().element.updateProps(node.id, {
        text: '{{ $document.pageCount }}',
      })
      await nextTick()
      expect(
        wrapper.get('[data-component~="variable-text__chip"]').text(),
      ).toBe('总页数')

      const resolved = resolveDocumentVariableNode(
        {
          ...node,
          props: { ...node.props, metadata: '{{ $document.pageNumber }}' },
        },
        {
          documentName: 'Test',
          now: new Date(),
          pageCount: 1,
          pageName: 'Page',
          pageNumber: 3,
        },
        new WarningCollector(),
        new Set(definition.previewExpressionKeys),
      )
      expect(resolved.props.text).toBe('{{ $document.pageCount }}')
      expect(resolved.props.metadata).toBe(3)
    } finally {
      definition.inlineEditable = capability
    }
  })

  it('keeps variable labels identical before, during and after editing without preview interactions', async () => {
    const source = '单号：{{ data.orderNo }}\n第 {{ $document.pageNumber }} 页'
    const { node, wrapper } = mountCanvas(source)
    const element = wrapper.get(`[data-element-id="${node.id}"]`)
    const preview = element.get('[data-test-part~="variable-text-preview"]')
    const labels = preview
      .findAll('[data-component~="variable-text__chip"]')
      .map((chip) => chip.text())
    expect(labels).toEqual(['单号', '当前页码'])
    expect(preview.find('[contenteditable]').exists()).toBe(false)
    expect(
      preview.find('[data-test-part~="variable-text__insert"]').exists(),
    ).toBe(false)
    await preview
      .get('[data-component~="variable-text__chip"]')
      .trigger('click')
    expect(
      wrapper.findComponent({ name: 'VariableFormatterEditor' }).exists(),
    ).toBe(false)

    await element.trigger('dblclick')
    await nextTick()
    expect(
      element
        .findAll('[data-component~="variable-text__chip"]')
        .map((chip) => chip.text()),
    ).toEqual(labels)
    expect(
      element
        .get('[data-component~="variable-text__editor"]')
        .attributes('contenteditable'),
    ).toBe('true')
    await element
      .get('[data-component~="variable-text__editor"]')
      .trigger('keydown', {
        code: 'Enter',
        ctrlKey: true,
        key: 'Enter',
      })
    expect(node.props.text).toBe(source)
    expect(
      element
        .findAll('[data-component~="variable-text__chip"]')
        .map((chip) => chip.text()),
    ).toEqual(labels)
  })

  it('refreshes preview labels when a data source field is renamed', async () => {
    const { wrapper } = mountCanvas('{{ data.orderNo }}')
    ctx.store().dataSource.upsert({
      key: 'data',
      label: '订单',
      schema: [{ label: '订单编号', name: 'orderNo', type: 'string' }],
      type: 'object',
    })
    await nextTick()
    expect(wrapper.get('[data-component~="variable-text__chip"]').text()).toBe(
      '订单编号',
    )
  })

  it('commits edited content when selecting another element before blur', async () => {
    const { node, wrapper } = mountCanvas('Original')
    const other = ctx.store().element.add('rect')
    if (!other) {
      throw new Error('Missing second element')
    }
    await nextTick()
    const element = wrapper.get(`[data-element-id="${node.id}"]`)
    await element.trigger('dblclick')
    const editor = element.get('[data-component~="variable-text__editor"]')
    editor.element.textContent = 'Edited {{ data.orderNo }}'
    await editor.trigger('input')

    ctx.store().selection.set([other.id])
    await nextTick()
    expect(node.props.text).toBe('Edited {{ data.orderNo }}')
    expect(ctx.store().selection.ids).toEqual([other.id])
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.props.text).toBe('Original')
    ctx.store().history.redo()
    expect(ctx.store().element.get(node.id)?.props.text).toBe(
      'Edited {{ data.orderNo }}',
    )
  })

  it('discards an inline draft when Escape exits editing', async () => {
    const { node, wrapper } = mountCanvas('Original')
    const element = wrapper.get(`[data-element-id="${node.id}"]`)
    await element.trigger('dblclick')
    const editor = element.get('[data-component~="variable-text__editor"]')
    editor.element.textContent = 'Cancelled'
    await editor.trigger('input')
    await editor.trigger('keydown', { code: 'Escape', key: 'Escape' })
    expect(node.props.text).toBe('Original')
    expect(ctx.store().selection.editingId).toBeNull()
  })

  it('does not save a stale inline draft into a replacement document', async () => {
    const { node, wrapper } = mountCanvas('Original')
    const store = ctx.store()
    const replacement = store.document.getDocument()
    const element = wrapper.get(`[data-element-id="${node.id}"]`)
    await element.trigger('dblclick')
    const editor = element.get('[data-component~="variable-text__editor"]')
    editor.element.textContent = 'Stale draft'
    await editor.trigger('input')

    store.document.load(replacement)
    await nextTick()
    expect(store.element.get(node.id)?.props.text).toBe('Original')
    expect(store.selection.editingId).toBeNull()
  })

  it('shows resolved data as plain text in data preview and restores chips when it is disabled', async () => {
    const source = '{{ data.orderNo }} / {{ $document.pageNumber }}'
    const { node, wrapper } = mountCanvas(source)
    ctx.store().view.updateSettings({ previewWithData: true })
    await nextTick()
    const element = wrapper.get(`[data-element-id="${node.id}"]`)
    expect(
      element.find('[data-test-part~="variable-text-preview"]').exists(),
    ).toBe(false)
    expect(element.text()).toBe('{{ literal }} / 1')
    expect(node.props.text).toBe(source)

    ctx.store().view.updateSettings({ previewWithData: false })
    await nextTick()
    expect(
      element.findAll('[data-component~="variable-text__chip"]'),
    ).toHaveLength(2)
  })

  it.each([0, 42, false, true])(
    'shows the resolved scalar %s in data preview without changing the template',
    async (value) => {
      const source = '{{ data.orderNo }}'
      const { node, wrapper } = mountCanvas(source)
      ctx.store().dataSource.upsert({
        key: 'data',
        label: '订单',
        sampleData: { orderNo: value },
        schema: [],
        type: 'object',
      })
      ctx.store().view.updateSettings({ previewWithData: true })
      await nextTick()

      expect(wrapper.get(`[data-element-id="${node.id}"]`).text()).toBe(
        String(value),
      )
      expect(node.props.text).toBe(source)
    },
  )
})

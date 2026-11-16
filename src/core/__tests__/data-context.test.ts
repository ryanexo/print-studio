import vm from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '@/elements'
import { renderPrintTemplate } from '@/parser'

import {
  createChildContext,
  createDataContext,
  isPlainObject,
  mapBindingProps,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from '../data-context'
import { createElement } from '../document-model'
import { defineElement, elementRegistry } from '../element-registry'

registerBuiltinElements()

afterEach(() => {
  elementRegistry.unregister('custom-binding')
})

describe('element binding capabilities', () => {
  it('preserves skipped text content values and resolves sibling properties', () => {
    const source = {
      caption: '{{ title }}',
      format: 'plain',
      value: '{{ literal }}',
    }
    const resolve = (text: string) => text.replace('{{ title }}', 'Resolved')
    expect(mapBindingProps(source, resolve, new Set(['value']))).toEqual({
      caption: 'Resolved',
      format: 'plain',
      value: '{{ literal }}',
    })
    expect(source.caption).toBe('{{ title }}')
    expect(
      mapBindingProps({ format: 'plain', value: '{{ amount }}' }, (text) =>
        text === '{{ amount }}' ? 0 : text,
      ),
    ).toEqual({ format: 'plain', value: '0' })
  })

  it('resolves custom bindings without element type branches', () => {
    elementRegistry.register(
      defineElement({
        createProps: () => {
          return { caption: '{{ title }}', output: '' }
        },
        defaultSize: { height: 10, width: 10 },
        icon: 'rect',
        inspectorSections: [],
        label: 'Custom',
        order: 100,
        resolveBindings: ({ context, node }) => {
          return {
            props: { ...node.props, output: context.root.literal },
            skipKeys: new Set(['output']),
          }
        },
        toHtml: () => '',
        toPdf: () => {},
        type: 'custom-binding',
      }),
    )
    const node = createElement('custom-binding')
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(
      node,
      createDataContext({
        literal: '{{ untouched }}',
        title: 'Resolved',
      }),
      warnings,
    )

    expect(resolved.props).toEqual({
      caption: 'Resolved',
      output: '{{ untouched }}',
    })
    expect(node.props.caption).toBe('{{ title }}')
    expect(warnings.list()).toEqual([])
  })

  it('preserves table binding, column guessing and literal cell contents', () => {
    const node = createElement('table', {
      bindings: { rows: 'items' },
      props: {
        columns: [{ title: 'NAME' }, { bind: 'quantity', title: 'Count' }],
        rows: [['design', '0']],
      },
    })
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(
      node,
      createDataContext({
        items: [{ name: '{{ literal }}', quantity: 2 }],
      }),
      warnings,
    )

    expect(resolved.props.rows).toEqual([['{{ literal }}', '2']])
    expect(node.props.rows).toEqual([['design', '0']])
    expect(warnings.list()).toEqual([])
  })

  it('keeps design rows and reports invalid collections', () => {
    const node = createElement('table', { bindings: { rows: 'missing' } })
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(node, createDataContext({}), warnings)

    expect(resolved.props.rows).toEqual(node.props.rows)
    expect(warnings.list()).toHaveLength(1)
    expect(warnings.list()[0]).toContain('missing')
  })

  it('resolves loop fields from objects created in another realm', () => {
    // 独立打印预览在 iframe realm 里 JSON.parse 打印输入，再跨 realm 交给宿主
    // 渲染管线；plain object 判定必须与 realm 无关，否则表格列与循环区块
    // 的相对字段全部解析失败（表现为整表告警、单元格为空）。
    const foreignRealm = vm.createContext({})
    const foreignItems = vm.runInContext(
      'JSON.parse(JSON.stringify([{ name: "商品 1", quantity: 2 }]))',
      foreignRealm,
    )
    // instanceof 跨 realm 必然为 false，正是 foreign-realm 对象的特征
    expect(typeof foreignItems[0]).toBe('object')
    expect(Object.getPrototypeOf(foreignItems[0])).not.toBe(Object.prototype)
    expect(isPlainObject(foreignItems[0])).toBe(true)

    const context = createDataContext({ items: foreignItems })
    expect(resolvePath(context, 'items')).toBe(foreignItems)

    const child = createChildContext(context, {
      collectionPath: 'items',
      index: 0,
      item: foreignItems[0],
    })
    expect(resolvePath(child, 'name')).toBe('商品 1')
    expect(resolvePath(child, 'quantity')).toBe(2)

    const node = createElement('table', {
      bindings: { rows: 'items' },
      props: {
        columns: [
          { bind: 'name', title: '商品' },
          { bind: 'quantity', title: '数量' },
        ],
        rows: [],
      },
    })
    const warnings = new WarningCollector()
    const resolved = resolveElementNode(node, context, warnings)

    expect(resolved.props.rows).toEqual([['商品 1', '2']])
    expect(warnings.list()).toEqual([])
  })

  it('imports and uses the parser without Vue components or a DOM', async () => {
    const { html } = await renderPrintTemplate(
      {
        name: 'Standalone',
        pages: [
          {
            background: '#ffffff',
            elements: [
              createElement('text', {
                props: {
                  content: { format: 'plain', value: '{{ title }}' },
                  fontSize: 12,
                },
              }),
            ],
            guides: [],
            height: 100,
            id: 'page',
            name: 'Page',
            width: 100,
          },
        ],
        version: '1.0',
      },
      { title: 'Standalone output' },
    )

    expect(html).toContain('Standalone output')
  })
})

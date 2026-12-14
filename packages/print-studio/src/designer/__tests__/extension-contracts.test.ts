import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, toRaw } from 'vue'

import type { ElementNode, InspectorField } from '../../core/types'

import {
  getSFormComponent,
  registerSFormComponent,
  unregisterSFormComponent,
} from '../../components/s-form'
import { ZIndexKey } from '../../composables/use-z-index'
import { ElementRegistry } from '../../core/element-registry'
import { pointsSpanLength } from '../../core/geometry'
import { propertyBinding } from '../../core/inspector'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { rectElement } from '../../elements/definitions/rect-element'
import { tableElement } from '../../elements/definitions/table-element'
import { installBuiltinCommands } from '../commands/builtins'
import { commandMenuItems, toMenuItems } from '../commands/menu-adapter'
import ToolBar from '../components/bars/tool-bar.vue'
import BindingPicker from '../components/binding/binding-picker.vue'
import { registerInspectorControl } from '../components/forms/inspector-schema'
import InspectorFieldPanel from '../components/panels/inspector-field.vue'
import { transformFieldsFor } from '../components/panels/transform-fields'
import ElementRenderer from '../components/stage/element-renderer.vue'
import PageView from '../components/stage/page-view.vue'
import { getEditorContext } from '../context/editor-context'
import { bindElementRegistryEvents } from '../events/store-event-bindings'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'
import { importElementFile } from '../services/element-drop'
import {
  getElementPreview,
  registerElementPreview,
} from '../services/element-previews'

registerBuiltinElements()

declare module '../../core/types' {
  interface InspectorFieldTypeRegistry {
    customContract: true
  }
}

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
const disposers: (() => void)[] = []
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  ctx.store().view.setTool('select')
  disposers.push(bindElementRegistryEvents(ctx.elements, ctx.events))
  const dispose = tdesignFormsPlugin.setup(ctx)
  if (dispose) {
    disposers.push(dispose)
  }
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
  vi.restoreAllMocks()
})

function addNode(type = 'rect'): ElementNode {
  const node = ctx.store().element.add(type)
  if (!node) {
    throw new Error('Missing element')
  }
  return node
}

function mountField(node: ElementNode, field: InspectorField) {
  const wrapper = mount(InspectorFieldPanel, {
    global: { provide: { [ZIndexKey]: ctx.zIndex } },
    props: { field, node, onCommit: () => ctx.store().history.commit() },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('inspector extension contracts', () => {
  it.each(['width', 'height', 'x', 'y', 'rotation', 'opacity', 'name'])(
    'keeps a props field named %s separate from node fields',
    async (key) => {
      const node = addNode()
      const original = { ...node }
      ctx.store().element.updateProps(node.id, { [key]: 'Original' })
      ctx.store().history.reset()
      const wrapper = mountField(node, { key, label: key, type: 'string' })
      await wrapper.get('input').setValue('Changed')
      await wrapper.get('input').trigger('blur')
      expect(node.props[key]).toBe('Changed')
      expect(node[key as keyof ElementNode]).toBe(
        original[key as keyof ElementNode],
      )
      ctx.store().history.undo()
      expect(ctx.store().element.get(node.id)?.props[key]).toBe('Original')
    },
  )

  it('registers a custom control and commits an accessor updating multiple properties', async () => {
    disposers.push(
      registerInspectorControl('customContract', (_field, commit) => {
        return { field: 'value', props: { onBlur: commit }, type: 'input' }
      }),
    )
    const node = addNode()
    ctx.store().history.reset()
    const wrapper = mountField(node, {
      key: 'combined',
      label: 'Combined',
      type: 'customContract',
      value: {
        get(current) {
          return String(current.width)
        },
        set(current, value) {
          return {
            props: { ...current.props, derived: Number(value) * 2 },
            width: Number(value),
          }
        },
      },
    })
    const originalWidth = node.width
    await wrapper.get('input').setValue('37')
    await wrapper.get('input').trigger('blur')
    expect(node.width).toBe(37)
    expect(node.props.derived).toBe(74)
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.width).toBe(originalWidth)
    expect(ctx.store().element.get(node.id)?.props.derived).toBeUndefined()
  })

  it('validates the raw number draft without replacing input options', async () => {
    const node = addNode()
    const onInputChange = vi.fn()
    ctx.store().element.updateProps(node.id, { amount: 4 })
    const wrapper = mountField(node, {
      controlProps: {
        inputProps: { onChange: onInputChange, placeholder: 'Amount' },
      },
      key: 'amount',
      label: 'Amount',
      min: 0,
      type: 'number',
    })

    const input = wrapper.get<HTMLInputElement>('input')
    expect(input.attributes('placeholder')).toBe('Amount')
    await input.setValue('not a number')
    await input.trigger('blur')

    expect(onInputChange).toHaveBeenCalled()
    expect(node.props.amount).toBe(4)
    expect(wrapper.get<HTMLInputElement>('input').element.value).toBe('4')
    expect(wrapper.get('[role="alert"]').text()).toBe('请输入有效数字')
  })

  it('edits point geometry through declared accessors and restores it with undo', async () => {
    const node = addNode('line')
    const original = structuredClone(toRaw(node.points))
    const field = transformFieldsFor(ctx.elements.get('line')).find(
      (candidate) => candidate.key === 'width',
    )
    if (!field || !node.points) {
      throw new Error('Missing length field')
    }
    ctx.store().history.reset()
    const wrapper = mountField(node, field)
    await wrapper.get('input').setValue('42')
    await wrapper.get('input').trigger('blur')
    expect(pointsSpanLength(node.points)).toBeCloseTo(42)
    expect(node.rotation).toBe(0)
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.points).toEqual(original)
  })

  it('supports structured collection binding on an ordinary string control', async () => {
    const node = addNode()
    expect(node).toBe(ctx.store().element.get(node.id))
    const wrapper = mountField(node, {
      binding: propertyBinding('collection'),
      key: 'records',
      label: 'Records',
      type: 'string',
    })
    ctx.store().history.reset()
    const frame = wrapper.get(
      '[data-component="split-input-frame"][data-joined]',
    )
    expect(frame.find('input').exists()).toBe(true)
    await frame.get('button').trigger('click')
    const picker = wrapper.getComponent(BindingPicker)
    expect(picker.props('mode')).toBe('collection')
    expect(picker.props('appendable')).toBe(false)
    picker.vm.$emit('apply', 'orders.items')
    await nextTick()
    expect(node.bindings?.records).toBe('orders.items')
    expect(node.props.records).toBeUndefined()
    expect(wrapper.text()).toContain('orders.items')
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.bindings?.records).toBeUndefined()
  })

  it('keeps registered inspector controls and their binding actions independent', async () => {
    disposers.push(
      registerInspectorControl('string', () => {
        return { field: 'value', type: 'input' }
      }),
    )
    const node = addNode()
    const wrapper = mountField(node, {
      binding: propertyBinding('collection'),
      key: 'records',
      label: 'Records',
      type: 'string',
    })
    expect(wrapper.find('[data-component="split-input-frame"]').exists()).toBe(
      false,
    )
    const trigger = wrapper.get('button[aria-label]')
    await trigger.trigger('click')
    expect(wrapper.findComponent(BindingPicker).exists()).toBe(true)
  })

  it('disables the joined binding action with its input', () => {
    const node = addNode()
    const wrapper = mountField(node, {
      binding: propertyBinding('collection'),
      disabledIf: () => true,
      key: 'records',
      label: 'Records',
      type: 'string',
    })
    const frame = wrapper.get('[data-component="split-input-frame"]')
    expect(frame.get('input').attributes()).toHaveProperty('disabled')
    expect(frame.get('button').attributes()).toHaveProperty('disabled')
  })

  it('supports append binding independently of the control type', async () => {
    const node = addNode()
    ctx.store().element.updateProps(node.id, { caption: 'Prefix ' })
    const wrapper = mountField(node, {
      binding: { appendable: true },
      key: 'caption',
      label: 'Caption',
      type: 'textarea',
    })
    await wrapper
      .get('[data-test-part="variable-text__insert"]')
      .trigger('click')
    wrapper.getComponent(BindingPicker).vm.$emit('apply', 'order.id')
    await nextTick()
    expect(node.props.caption).toBe('Prefix {{ order.id }}')
  })

  it('uses an accessor for expression binding instead of assuming a props key', async () => {
    const node = addNode()
    const wrapper = mountField(node, {
      binding: { appendable: true },
      key: 'virtual',
      label: 'Virtual',
      type: 'string',
      value: {
        get(current) {
          return current.name
        },
        set(_current, value) {
          return { name: String(value) }
        },
      },
    })
    const original = node.name
    await wrapper
      .get('[data-test-part="variable-text__insert"]')
      .trigger('click')
    wrapper.getComponent(BindingPicker).vm.$emit('apply', 'order.id')
    await nextTick()
    expect(node.name).toBe(`${original}{{ order.id }}`)
    expect(node.props.virtual).toBeUndefined()
    expect(wrapper.text()).toContain('order.id')
  })

  it('uses the registered table control for synchronized column and row editing', async () => {
    const node = addNode('table')
    const field = tableElement.inspectorSections
      .flatMap((section) => section.fields)
      .find((item) => item.key === 'columns') as InspectorField
    const originalColumns = (node.props.columns as unknown[]).length
    const originalRows = structuredClone(
      JSON.parse(JSON.stringify(node.props.rows)),
    )
    ctx.store().history.reset()
    const wrapper = mountField(node, field)
    await wrapper
      .get('[data-component="table-structure__add-column"]')
      .trigger('click')
    expect(node.props.columns).toHaveLength(originalColumns + 1)
    expect((node.props.rows as string[][])[0]).toHaveLength(originalColumns + 1)
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.props.rows).toEqual(originalRows)
    expect(ctx.store().element.get(node.id)?.props.columns).toHaveLength(
      originalColumns,
    )
  })

  it('allows an element to supply its own transform fields', () => {
    const fields: InspectorField[] = [
      { key: 'pathLength', label: 'Path length', type: 'number' },
    ]
    expect(
      transformFieldsFor({ ...rectElement, transformFields: fields }).slice(
        0,
        fields.length,
      ),
    ).toEqual(fields)
  })
})

describe('designer extension lifecycle', () => {
  it('updates an existing element preview when its contribution is registered or released', async () => {
    const definition = { ...rectElement, type: 'contract-preview' }
    const releaseElement = ctx.elements.registerScoped(definition)
    disposers.push(releaseElement)
    const node = addNode(definition.type)
    const wrapper = mount(ElementRenderer, {
      props: { index: 0, node, page: ctx.store().page.active, pxPerMm: 4 },
    })
    wrappers.push(wrapper)
    const preview = defineComponent({
      render: () => h('div', { class: 'contract-preview' }),
    })
    const placeholder = '[data-part="preview-placeholder"]'
    expect(wrapper.find(placeholder).exists()).toBe(true)
    const releasePreview = registerElementPreview(
      ctx.elements,
      definition,
      preview,
    )
    disposers.push(releasePreview)
    await nextTick()
    expect(wrapper.find('.contract-preview').exists()).toBe(true)
    expect(wrapper.find(placeholder).exists()).toBe(false)

    const releaseReplacement = ctx.elements.registerScoped(
      { ...definition, label: 'Replacement' },
      true,
    )
    await nextTick()
    expect(wrapper.find('.contract-preview').exists()).toBe(false)
    releaseReplacement()
    await nextTick()
    expect(wrapper.find('.contract-preview').exists()).toBe(true)
    releasePreview()
    await nextTick()
    expect(wrapper.find('.contract-preview').exists()).toBe(false)
    expect(wrapper.find(placeholder).exists()).toBe(true)
  })

  it('isolates previews when two workspaces register the same definition', () => {
    const first = new ElementRegistry()
    const second = new ElementRegistry()
    first.register(rectElement)
    second.register(rectElement)
    const firstPreview = defineComponent({ render: () => h('div') })
    const secondPreview = defineComponent({ render: () => h('span') })
    const releaseFirst = registerElementPreview(
      first,
      rectElement,
      firstPreview,
    )
    const releaseSecond = registerElementPreview(
      second,
      rectElement,
      secondPreview,
    )
    disposers.push(releaseFirst, releaseSecond)

    expect(getElementPreview(first, rectElement)).toBe(firstPreview)
    expect(getElementPreview(second, rectElement)).toBe(secondPreview)
    releaseFirst()
    expect(getElementPreview(first, rectElement)).toBeUndefined()
    expect(getElementPreview(second, rectElement)).toBe(secondPreview)
  })

  it('adds and removes tool commands, shortcuts, and toolbar entries after installation', async () => {
    disposers.push(installBuiltinCommands(ctx))
    const wrapper = mount(ToolBar)
    wrappers.push(wrapper)
    const definition = {
      ...rectElement,
      label: 'Custom runtime tool',
      shortcut: 'z',
      type: 'contract-runtime',
    }
    ctx.elements.register(definition)
    disposers.push(() => ctx.elements.unregister(definition.type))
    await nextTick()
    const command = ctx.commands.get('tool.use.element:contract-runtime')
    expect(command?.shortcut).toBe('z')
    expect(
      wrapper.find('button[aria-label="Custom runtime tool（Z）"]').exists(),
    ).toBe(true)
    await ctx.commands.execute('tool.use.element:contract-runtime')
    expect(ctx.store().view.activeTool).toBe('element:contract-runtime')
    ctx.elements.unregister(definition.type)
    await nextTick()
    expect(ctx.commands.has('tool.use.element:contract-runtime')).toBe(false)
    expect(
      wrapper.find('button[aria-label="Custom runtime tool（Z）"]').exists(),
    ).toBe(false)
  })

  it('keeps a tool visible and invokes its replacement command', async () => {
    disposers.push(installBuiltinCommands(ctx))
    const wrapper = mount(ToolBar)
    wrappers.push(wrapper)
    const original = ctx.commands.get('tool.use.element:rect')
    const run = vi.fn()
    ctx.commands.register({
      id: 'tool.use.element:rect',
      run,
      title: 'Replacement',
    })
    disposers.push(() => {
      if (original) {
        ctx.commands.register(original)
      }
    })
    await nextTick()
    await wrapper.get('button[aria-label="矩形（R）"]').trigger('click')
    expect(run).toHaveBeenCalledOnce()
  })

  it('does not expose or create a disabled element tool through a command override', async () => {
    disposers.push(installBuiltinCommands(ctx))
    const type = 'contract-disabled-tool'
    const definition = {
      ...rectElement,
      label: 'Disabled tool',
      toolEnabled: false,
      type,
    }
    const releaseElement = ctx.elements.registerScoped(definition)
    const releaseTool = ctx.elements.enableTool(type)
    const tool = {
      elementType: type,
      icon: 'rect',
      id: `element:${type}`,
      kind: 'element' as const,
      label: 'Disabled tool',
    }
    const id = `tool.use.${tool.id}`
    const releaseCommand = ctx.commands.registerScoped([
      {
        id,
        run: (context) => context.store().view.setTool(tool.id),
        title: 'Override',
        tool,
      },
    ])
    disposers.push(releaseElement, releaseTool, releaseCommand)
    const toolbar = mount(ToolBar)
    const page = ctx.store().page.active
    const pageView = mount(PageView, {
      props: { offsetX: 0, offsetY: 0, page, pxPerMm: 4 },
    })
    wrappers.push(toolbar, pageView)
    ctx.store().view.setTool(tool.id)
    releaseTool()
    await nextTick()

    expect(ctx.store().view.activeTool).toBe('select')
    expect(ctx.commands.has(id)).toBe(true)
    expect(
      toolbar.find(`button[data-tutorial="tool-${tool.id}"]`).exists(),
    ).toBe(false)
    const releaseAgain = ctx.elements.enableTool(type)
    await nextTick()
    expect(
      toolbar.find(`button[data-tutorial="tool-${tool.id}"]`).exists(),
    ).toBe(true)
    releaseAgain()
    await nextTick()
    expect(
      toolbar.find(`button[data-tutorial="tool-${tool.id}"]`).exists(),
    ).toBe(false)
    await ctx.commands.execute(id)
    await pageView
      .get('[data-test-part="page-surface"]')
      .trigger('pointerdown', { button: 0, pointerId: 1 })
    expect(ctx.store().element.draftElement).toBeNull()
  })

  it('tracks command replacement and removal in computed consumers', () => {
    const id = 'contract.command'
    const selected = computed(() => ctx.commands.get(id)?.title)
    ctx.commands.register({ id, run() {}, title: 'First' })
    disposers.push(() => ctx.commands.unregister(id))
    expect(selected.value).toBe('First')
    ctx.commands.register({ id, run() {}, title: 'Second' })
    expect(selected.value).toBe('Second')
    ctx.commands.unregister(id)
    expect(selected.value).toBeUndefined()
  })

  it('expands dynamic menu entries with command metadata and arguments', async () => {
    const run = vi.fn()
    const definition = {
      enabled: () => false,
      icon: 'loop',
      id: 'contract.menu',
      menuItems: () => [{ args: ['record-1'], label: 'Record one' }],
      run,
      title: 'Records',
    }
    const execute = vi.fn()
    const items = toMenuItems(definition, execute)
    expect(items[0]).toMatchObject({
      disabled: true,
      icon: 'loop',
      label: 'Record one',
    })
    if (items[0].type === 'item') {
      items[0].action()
    }
    expect(execute).toHaveBeenCalledWith('contract.menu', 'record-1')
    expect(
      commandMenuItems(ctx.commands, ['missing-command'], execute),
    ).toEqual([])
  })

  it('uses the target arguments to derive menu state for a non-primary row', () => {
    disposers.push(installBuiltinCommands(ctx))
    const first = addNode()
    const second = addNode()
    ctx.store().element.toggleFlag(second.id, 'locked')
    ctx.store().selection.set([first.id, second.id])
    const items = commandMenuItems(
      ctx.commands,
      [{ args: [second.id], id: 'element.toggleLock' }],
      vi.fn(),
    )
    expect(items[0]).toMatchObject({ icon: 'unlock', label: '解锁' })
  })

  it('restores earlier form controls when the builtin plugin is disposed', () => {
    const custom = defineComponent({
      emits: ['update:modelValue'],
      props: { modelValue: { default: '', type: String } },
    })
    registerSFormComponent('colorField', custom, { override: true })
    disposers.push(() => unregisterSFormComponent('colorField'))
    const dispose = tdesignFormsPlugin.setup(ctx)
    dispose?.()
    expect(getSFormComponent('colorField')).toBe(custom)
  })

  it('preserves later form controls when the builtin plugin is disposed', () => {
    const dispose = tdesignFormsPlugin.setup(ctx)
    const custom = defineComponent({
      emits: ['update:modelValue'],
      props: { modelValue: { default: '', type: String } },
    })
    registerSFormComponent('colorField', custom, { override: true })
    disposers.push(() => unregisterSFormComponent('colorField'))
    dispose?.()
    expect(getSFormComponent('colorField')).toBe(custom)
  })

  it('updates an already mounted field when its registered control is replaced', async () => {
    const node = addNode()
    const wrapper = mountField(node, {
      key: 'fill',
      label: 'Fill',
      type: 'color',
    })
    const previous = getSFormComponent('colorField')
    const custom = defineComponent({
      emits: ['update:modelValue'],
      props: { modelValue: { default: '', type: String } },
      setup() {
        return function () {
          return h('span', 'Replacement control')
        }
      },
    })
    registerSFormComponent('colorField', custom, { override: true })
    disposers.push(() => {
      if (previous) {
        registerSFormComponent('colorField', previous, { override: true })
      }
    })
    await nextTick()
    expect(wrapper.text()).toContain('Replacement control')
  })

  it('supports inline editing a custom property with a custom patch and one undo step', async () => {
    const definition = {
      ...rectElement,
      inlineEditable: {
        read(node: ElementNode) {
          return String(node.props.caption ?? '')
        },
        write(node: ElementNode, value: string) {
          return { height: 23, props: { ...node.props, caption: value } }
        },
      },
      type: 'contract-inline',
    }
    ctx.elements.register(definition)
    disposers.push(() => ctx.elements.unregister(definition.type))
    const node = addNode(definition.type)
    const page = ctx.store().page.active
    if (!page) {
      throw new Error('Missing page')
    }
    const originalHeight = node.height
    ctx.store().history.reset()
    const wrapper = mount(ElementRenderer, {
      props: { index: 0, node, page, pxPerMm: 4 },
    })
    wrappers.push(wrapper)
    await wrapper.trigger('dblclick')
    await wrapper.get('textarea').setValue('Custom caption')
    await wrapper.get('textarea').trigger('blur')
    expect(node.props.caption).toBe('Custom caption')
    expect(node.props.text).toBeUndefined()
    expect(node.height).toBe(23)
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.height).toBe(originalHeight)
    expect(ctx.store().element.get(node.id)?.props.caption).toBeUndefined()
  })

  it('imports a file using a registered element capability in a single undo step', async () => {
    const definition = {
      ...rectElement,
      fileDrop: {
        accepts: (file: File) => file.type === 'application/x-contract',
        create() {
          return { props: { imported: true }, x: 12, y: 17 }
        },
      },
      type: 'contract-file',
    }
    ctx.elements.register(definition)
    disposers.push(() => ctx.elements.unregister(definition.type))
    const store = ctx.store()
    const page = store.page.active
    if (!page) {
      throw new Error('Missing page')
    }
    const count = page.elements.length
    store.history.reset()
    await importElementFile(
      ctx,
      new File(['data'], 'test.contract', { type: 'application/x-contract' }),
      page,
      { x: 12, y: 17 },
    )
    expect(page.elements).toHaveLength(count + 1)
    expect(page.elements[page.elements.length - 1]).toMatchObject({
      props: { ...rectElement.createProps(), imported: true },
      type: definition.type,
      x: 12,
      y: 17,
    })
    store.history.undo()
    expect(store.page.active?.elements).toHaveLength(count)
  })
})

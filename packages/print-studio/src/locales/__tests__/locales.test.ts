import { config, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { Select } from 'tdesign-vue-next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive } from 'vue'

import type { Translations } from '../types'

import { BaseDialog } from '../../components/base-dialog'
import { ZIndexKey } from '../../composables/use-z-index'
import { createElement } from '../../core/document-model'
import { elementRegistry } from '../../core/element-registry'
import { createZIndexState, ZIndexManager } from '../../core/z-index'
import { installBuiltinCommands } from '../../designer/commands/builtins'
import { toMenuItem } from '../../designer/commands/menu-adapter'
import BindingPicker from '../../designer/components/binding/binding-picker.vue'
import GuideDialog from '../../designer/components/dialogs/guide-dialog.vue'
import PageDialog from '../../designer/components/dialogs/page-dialog.vue'
import InfoBar from '../../designer/components/panels/info-bar.vue'
import { transformFieldsFor } from '../../designer/components/panels/transform-fields'
import { getEditorContext } from '../../designer/context/editor-context'
import { tdesignFormsPlugin } from '../../designer/plugins/tdesign-forms'
import { buildToolList } from '../../designer/tools'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { createRemoteLocaleLoader } from '../adapters/locale-loaders'
import * as app from '../index'
import { defaultMessages, trans } from '../runtime'
import { isTranslations, mergeTranslations } from '../utils'

registerBuiltinElements()

beforeEach(() => {
  config.global.provide = {
    ...config.global.provide,
    [ZIndexKey]: new ZIndexManager(reactive(createZIndexState())),
  }
  app.configureAppI18n({
    loaders: undefined,
    onError: undefined,
    storage: undefined,
  })
  for (const locale of app.i18n.global.availableLocales) {
    app.i18n.global.setLocaleMessage(locale, {})
  }
  app.i18n.global.setLocaleMessage(
    'zh-CN',
    mergeTranslations([defaultMessages]),
  )
  app.i18n.global.locale.value = 'zh-CN'
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('locale runtime', () => {
  it('compiles every message and keeps binding syntax literal', () => {
    const onWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onError = vi.spyOn(console, 'error').mockImplementation(() => {})
    function verify(messages: Record<string, unknown>, prefix = ''): void {
      for (const [key, message] of Object.entries(messages)) {
        expect(key).toMatch(/^[a-z][a-zA-Z0-9]*$/)
        const fullKey = prefix ? `${prefix}.${key}` : key
        if (typeof message === 'string') {
          expect(fullKey.split('.')).toHaveLength(3)
          expect(
            app.i18n.global.t(
              fullKey,
              Object.fromEntries(
                [...message.matchAll(/\{([a-z]\w*)\}/g)].map((match) => {
                  return [match[1], match[1]]
                }),
              ),
            ),
          ).not.toBe(fullKey)
        } else {
          verify(message as Record<string, unknown>, fullKey)
        }
      }
    }
    verify(defaultMessages)
    expect(trans('core.documentModel.sampleOrderInfoContent')).toContain(
      '{{ data.orderNo }}',
    )
    expect(trans('core.documentModel.sampleOrderInfoContent')).toContain(
      '{{ data.date | date:yyyy-MM-dd }}',
    )
    expect(onWarn).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it('loads local namespaces and merges remote sources without mutating them', async () => {
    const local = { designer: { menuBar: { brandName: 'Local studio' } } }
    const remote = { designer: { menuBar: { brandName: 'Remote studio' } } }
    app.configureAppI18n({
      loaders: [
        async () => local,
        createRemoteLocaleLoader(async () => remote),
      ],
    })
    await app.setLocale('en')
    expect(app.i18n.global.t('designer.menuBar.brandName')).toBe(
      'Remote studio',
    )
    expect(local.designer.menuBar.brandName).toBe('Local studio')
    expect(mergeTranslations([local, remote])).toEqual(remote)
    expect(isTranslations(JSON.parse('{"__proto__":{"polluted":"yes"}}'))).toBe(
      false,
    )
  })

  it('deduplicates concurrent loading and lets the most recent selection win', async () => {
    let finishEnglish: ((messages: typeof defaultMessages) => void) | undefined
    const loader = vi.fn(async (locale: string) => {
      if (locale === 'zh-CN') {
        return defaultMessages
      }
      return new Promise<typeof defaultMessages>((resolve) => {
        finishEnglish = resolve
      })
    })
    const storage = { get: vi.fn(), set: vi.fn() }
    app.configureAppI18n({ loaders: [loader], storage })
    const first = app.setLocale('en')
    const second = app.setLocale('en')
    await app.setLocale('zh-CN')
    finishEnglish?.(defaultMessages)
    expect(await first).toBe(false)
    expect(await second).toBe(false)
    expect(
      loader.mock.calls.filter(([locale]) => locale === 'en'),
    ).toHaveLength(1)
    expect(app.i18n.global.locale.value).toBe('zh-CN')
    expect(storage.set).toHaveBeenCalledExactlyOnceWith('zh-CN')
  })

  it('restores persisted languages and reports failures through the injected error outlet', async () => {
    const onError = vi.fn()
    const storage = { get: vi.fn(() => 'en'), set: vi.fn() }
    app.configureAppI18n({
      loaders: [
        async () => {
          throw new Error('offline')
        },
      ],
      onError,
      storage,
    })
    expect(await app.restoreLocale()).toBe(false)
    expect(app.i18n.global.locale.value).toBe('zh-CN')
    expect(storage.set).toHaveBeenLastCalledWith('zh-CN')
    expect(onError).toHaveBeenCalledOnce()
    expect(await app.setLocale('../invalid')).toBe(false)
    expect(onError).toHaveBeenCalledTimes(2)
    app.configureAppI18n({ loaders: undefined })
    storage.set.mockImplementation(() => {
      throw new Error('storage disabled')
    })
    expect(await app.setLocale('zh-CN')).toBe(true)
    expect(onError).toHaveBeenCalledTimes(3)
  })

  it('updates registered commands, tools and inspector fields without reinstalling', async () => {
    setActivePinia(createPinia())
    const ctx = getEditorContext()
    const dispose = installBuiltinCommands(ctx)
    try {
      const command = ctx.commands.get('file.new')
      expect(command).toBeDefined()
      if (!command) {
        return
      }
      const menu = computed(() => toMenuItem(command, vi.fn()))
      const tools = buildToolList()
      const fields = transformFieldsFor(elementRegistry.get('text'))
      const originalNode = createElement('text')
      const originalContent = originalNode.props.text
      expect(menu.value).toMatchObject({ label: '新建文档' })
      app.i18n.global.setLocaleMessage('en', {
        designer: {
          builtins: {
            alignElementsTitle: 'Align: {alignment}',
            alignLeftTitle: 'Left',
            newDocumentTitle: 'New document',
            verticalPageLayoutTitle: 'Vertical pages',
          },
          tools: { selectToolLabel: 'Select / Move (V)' },
          transformFields: { widthLabel: 'Width' },
        },
        elements: { textElement: { textSection: 'Text' } },
      })
      app.i18n.global.locale.value = 'en'
      await nextTick()
      expect(menu.value).toMatchObject({ label: 'New document' })
      expect(fields.find((field) => field.key === 'width')?.label).toBe('Width')
      expect(tools[0].label).toBe('Select / Move (V)')
      expect(elementRegistry.get('text')?.label).toBe('Text')
      expect(
        tools.find((tool) => tool.elementType === 'text')?.label,
      ).toContain('Text')
      expect(ctx.commands.get('view.pageLayout.vertical')?.title).toBe(
        'Vertical pages',
      )
      expect(ctx.commands.get('element.align.left')?.title).toBe('Align: Left')
      expect(originalNode.props.text).toBe(originalContent)
    } finally {
      dispose()
    }
  })

  it('reports partial loader failures and retries the incomplete locale', async () => {
    const error = new Error('remote offline')
    const remote = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValue({
        designer: { menuBar: { brandName: 'Remote studio' } },
      })
    const onError = vi.fn()
    app.configureAppI18n({
      loaders: [
        async () => {
          return { designer: { menuBar: { brandName: 'Local studio' } } }
        },
        remote,
      ],
      onError,
    })

    expect(await app.setLocale('en')).toBe(true)
    expect(trans('designer.menuBar.brandName')).toBe('Local studio')
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(await app.setLocale('en')).toBe(true)
    expect(trans('designer.menuBar.brandName')).toBe('Remote studio')
    expect(remote).toHaveBeenCalledTimes(2)
  })

  it('preserves original errors when every loader fails', async () => {
    const offline = new Error('offline')
    const denied = new Error('access denied')
    const onError = vi.fn()
    app.configureAppI18n({
      loaders: [
        async () => {
          throw offline
        },
      ],
      onError,
    })
    expect(await app.setLocale('en')).toBe(false)
    expect(onError).toHaveBeenLastCalledWith(offline)

    app.configureAppI18n({
      loaders: [
        async () => {
          throw offline
        },
        async () => {
          throw denied
        },
      ],
    })
    expect(await app.setLocale('en')).toBe(false)
    const reported = onError.mock.lastCall?.[0]
    expect(reported).toBeInstanceOf(AggregateError)
    expect(reported.errors).toEqual([offline, denied])
  })

  it('does not mark fallback messages as loaded custom default messages', async () => {
    const loader = vi.fn(async (locale: string) => {
      if (locale !== 'zh-CN') {
        throw new Error('offline')
      }
      return { app: { app: { browserTitle: 'Custom title' } } }
    })
    app.configureAppI18n({ loaders: [loader], onError: vi.fn() })

    expect(await app.setLocale('en')).toBe(false)
    expect(await app.setLocale('zh-CN')).toBe(true)
    expect(loader).toHaveBeenCalledWith('zh-CN')
    expect(trans('app.app.browserTitle')).toBe('Custom title')
    expect(trans('designer.menuBar.brandName')).toBe('Print Studio')
  })

  it('rejects empty namespaces without caching them', async () => {
    const loader = vi
      .fn()
      .mockResolvedValueOnce({ app: { app: {} } })
      .mockResolvedValue({ app: { app: { browserTitle: 'Loaded title' } } })
    const onError = vi.fn()
    app.configureAppI18n({ loaders: [loader], onError })

    expect(await app.setLocale('en')).toBe(false)
    expect(app.i18n.global.locale.value).toBe('zh-CN')
    expect(onError).toHaveBeenCalledOnce()
    expect(await app.setLocale('en')).toBe(true)
    expect(loader).toHaveBeenCalledTimes(2)
    expect(trans('app.app.browserTitle')).toBe('Loaded title')
  })

  it('does not install stale messages after loaders are reconfigured', async () => {
    let finishPrevious: ((messages: Translations) => void) | undefined
    app.configureAppI18n({
      loaders: [
        () =>
          new Promise<Translations>((resolve) => {
            finishPrevious = resolve
          }),
      ],
    })
    const previous = app.setLocale('en')
    app.configureAppI18n({
      loaders: [
        async () => {
          return { designer: { menuBar: { brandName: 'Current studio' } } }
        },
      ],
    })
    expect(await app.setLocale('en')).toBe(true)
    finishPrevious?.({ designer: { menuBar: { brandName: 'Stale studio' } } })
    expect(await previous).toBe(false)
    expect(trans('designer.menuBar.brandName')).toBe('Current studio')
  })

  it('retains all failures when no error outlet is configured', async () => {
    const offline = new Error('offline')
    const storageError = new Error('storage disabled')
    app.configureAppI18n({
      loaders: [
        async () => {
          return { designer: { menuBar: { brandName: 'Local studio' } } }
        },
        async () => {
          throw offline
        },
      ],
      storage: {
        get: () => null,
        set: () => {
          throw storageError
        },
      },
    })

    await expect(app.setLocale('en')).rejects.toMatchObject({
      errors: [offline, storageError],
    })
  })

  it('lets translated sentences reorder dynamic values and react to field changes', async () => {
    setActivePinia(createPinia())
    const ctx = getEditorContext()
    const disposeForms = tdesignFormsPlugin.setup(ctx)
    ctx.store().ui.openDialog('guide')
    const wrapper = mount(GuideDialog, {
      global: {
        stubs: {
          BaseDialog: { template: '<div><slot /></div>' },
        },
      },
    })
    try {
      const page = ctx.store().page.active
      expect(page).toBeDefined()
      app.i18n.global.setLocaleMessage(
        'en',
        mergeTranslations([
          defaultMessages,
          {
            designer: {
              guideDialog: {
                leftEdge: 'left',
                positionHint: '0 to {maxExtent} mm from the {edge} edge',
                topEdge: 'top',
              },
            },
          },
        ]),
      )
      app.i18n.global.locale.value = 'en'
      await nextTick()
      expect(wrapper.text()).toContain(
        `0 to ${page?.height} mm from the top edge`,
      )
      wrapper.getComponent(Select).vm.$emit('update:modelValue', 'vertical')
      await nextTick()
      expect(wrapper.text()).toContain(
        `0 to ${page?.width} mm from the left edge`,
      )
    } finally {
      wrapper.unmount()
      disposeForms?.()
    }
  })

  it('renders reordered page and selection parameters directly in the mounted template', async () => {
    setActivePinia(createPinia())
    const store = getEditorContext().store()
    const node = store.element.add('rect', { height: 12, width: 34 })
    expect(node).not.toBeNull()
    if (!node) {
      return
    }
    store.selection.set([node.id])
    const wrapper = mount(InfoBar)
    try {
      expect(wrapper.text()).toContain('34.0 × 12.0')
      app.i18n.global.setLocaleMessage(
        'en',
        mergeTranslations([
          defaultMessages,
          {
            designer: {
              infoBar: {
                dimensions: 'Height {height}; width {width}',
                pageProgress: '{pageCount} pages; current {pageNumber}',
                zoomPercentage: '{percent} percent',
              },
            },
          },
        ]),
      )
      app.i18n.global.locale.value = 'en'
      await nextTick()
      expect(wrapper.text()).toContain('Height 12.0; width 34.0')
      expect(wrapper.text()).toContain(
        `${store.document.data.pages.length} pages; current ${store.page.activeIndex + 1}`,
      )
      expect(wrapper.text()).toContain(
        `${Math.round(store.view.zoom * 100)} percent`,
      )
      store.element.update(node.id, { height: 56 })
      await nextTick()
      expect(wrapper.text()).toContain('Height 56.0; width 34.0')
    } finally {
      wrapper.unmount()
    }
  })

  it('retranslates an existing binding validation message without repeating the action', async () => {
    const wrapper = mount(BindingPicker, {
      global: {
        stubs: {
          BaseDialog: { template: '<div><slot /></div>' },
        },
      },
      props: {
        sources: [
          {
            key: 'data',
            label: 'Data',
            schema: [{ name: 'orders', type: 'array' }],
            type: 'object',
          },
        ],
      },
    })
    try {
      await wrapper
        .getComponent({ name: 'field-tree' })
        .vm.$emit('select', 'data.orders', { name: 'orders', type: 'array' })
      await nextTick()
      expect(wrapper.text()).toContain('「orders」是数组')
      app.i18n.global.setLocaleMessage(
        'en',
        mergeTranslations([
          defaultMessages,
          {
            designer: {
              bindingPicker: {
                arrayType: 'array',
                scalarRequiredMessage:
                  'Choose a scalar, not {fieldType}: {fieldName}',
              },
            },
          },
        ]),
      )
      app.i18n.global.locale.value = 'en'
      await nextTick()
      expect(wrapper.text()).toContain('Choose a scalar, not array: orders')
    } finally {
      wrapper.unmount()
    }
  })

  it('updates mounted default dialog buttons and preserves explicit overrides', async () => {
    const wrapper = mount(BaseDialog, {
      attachTo: document.body,
      props: { title: 'Test', visible: true },
    })
    try {
      await vi.waitFor(() =>
        expect(document.body.textContent).toContain('确定'),
      )
      app.i18n.global.setLocaleMessage('en', {
        components: {
          baseDialog: {
            cancelButton: 'Cancel',
            closeLabel: 'Close',
            confirmButton: 'Confirm',
          },
        },
      })
      app.i18n.global.locale.value = 'en'
      await nextTick()
      expect(document.body.textContent).toContain('Confirm')
      expect(document.body.textContent).toContain('Cancel')
      await wrapper.setProps({ cancelBtn: null, confirmBtn: 'Custom' })
      expect(document.body.textContent).toContain('Custom')
      expect(document.body.textContent).not.toContain('Cancel')
    } finally {
      wrapper.unmount()
    }
  })

  it('updates mounted form schema copy when the language changes', async () => {
    setActivePinia(createPinia())
    const ctx = getEditorContext()
    ctx.store().ui.openDialog('page')
    const wrapper = mount(PageDialog, {
      global: {
        stubs: {
          BaseDialog: { template: '<div><slot /></div>' },
          SForm: {
            props: ['schema'],
            template:
              '<div>{{ schema.map(field => field.label).join(",") }}</div>',
          },
        },
      },
    })
    try {
      expect(wrapper.text()).toContain('名称')
      app.i18n.global.setLocaleMessage('en', {
        designer: { pageDialog: { nameLabel: 'Name' } },
      })
      app.i18n.global.locale.value = 'en'
      await nextTick()
      expect(wrapper.text()).toContain('Name')
    } finally {
      wrapper.unmount()
    }
  })
})

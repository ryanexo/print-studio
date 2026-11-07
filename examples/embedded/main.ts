import type { PrintDocument } from 'print-studio'
import type { EditorContext } from 'print-studio/vue'

import { createPrintStudio, trans } from 'print-studio'
import { createElement, createPage, createTemplate } from 'print-studio/core'
import {
  computed,
  createApp,
  defineAsyncComponent,
  h,
  onBeforeUnmount,
  ref,
  shallowRef,
} from 'vue'
import 'print-studio/style.css'

import './style.css'

const PrintDesigner = defineAsyncComponent(async () => {
  const module = await import('print-studio/vue')
  return module.PrintDesigner
})
const page = createPage()
page.elements.push(
  createElement('text', {
    props: { text: '订单：{{ order.number }}' },
    x: 20,
    y: 20,
  }),
)
let savedTemplate: PrintDocument = {
  name: '订单打印模板',
  pages: [page],
  version: '1.0',
}
const pageTemplate = createTemplate('公司抬头')
pageTemplate.page.elements.push(
  createElement('text', { props: { text: '示例公司' }, x: 20, y: 5 }),
)
const input = { order: { number: 'SO-20261107' } }
const studio = createPrintStudio({ rendering: { worker: true } })

createApp({
  setup() {
    const opened = ref(false)
    const dirty = ref(false)
    const statusKey = ref('examples.embedded.loadedStatus')
    const errorMessage = ref('')
    const status = computed(() => errorMessage.value || trans(statusKey.value))
    const initialDocument = shallowRef(savedTemplate)
    let offEvents: (() => void) | undefined

    async function save(template: PrintDocument): Promise<void> {
      savedTemplate = structuredClone(template)
      errorMessage.value = ''
      statusKey.value = 'examples.embedded.savedStatus'
    }

    function openDesigner(): void {
      initialDocument.value = structuredClone(savedTemplate)
      opened.value = true
    }

    function closeDesigner(): void {
      opened.value = false
      offEvents?.()
    }

    function ready(ctx: EditorContext): void {
      if (import.meta.env.DEV) {
        const debugWindow = window as unknown as { __designer: EditorContext }
        debugWindow.__designer = ctx
        offEvents = debugWindow.__designer.events.on('*', console.log)
      }
    }

    async function output(
      format: 'html' | 'pdf' | 'preview' | 'print',
    ): Promise<void> {
      try {
        if (format === 'preview') {
          await studio.preview(savedTemplate, input)
        } else if (format === 'print') {
          await studio.print(savedTemplate, input)
        } else {
          const result =
            format === 'html'
              ? await studio.toHTML(savedTemplate, input)
              : await studio.toPDF(savedTemplate, input)
          const blob =
            'html' in result
              ? new Blob([result.html], { type: 'text/html' })
              : result.blob
          const url = URL.createObjectURL(blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = `order.${format}`
          anchor.click()
          setTimeout(() => URL.revokeObjectURL(url), 4000)
        }
        errorMessage.value = ''
        statusKey.value = 'examples.embedded.outputStatus'
      } catch (error) {
        errorMessage.value = String(error)
      }
    }

    onBeforeUnmount(() => {
      offEvents?.()
      studio.dispose()
    })

    return () =>
      h('main', { class: 'host-page' }, [
        h('h1', trans('examples.embedded.pageTitle')),
        h('p', trans('examples.embedded.integrationHint')),
        h('div', { class: 'host-actions' }, [
          h(
            'button',
            { onClick: openDesigner },
            trans('examples.embedded.openDesigner'),
          ),
          ...(['html', 'pdf', 'preview', 'print'] as const).map((format) =>
            h(
              'button',
              {
                onClick: () => output(format),
              },
              trans(`examples.embedded.${format}Action`),
            ),
          ),
        ]),
        h('output', status.value),
        opened.value
          ? h('section', { class: 'host-designer' }, [
              h('header', { class: 'host-designer__header' }, [
                h(
                  'span',
                  trans(
                    dirty.value
                      ? 'examples.embedded.dirtyStatus'
                      : 'examples.embedded.cleanStatus',
                  ),
                ),
                h(
                  'button',
                  { onClick: closeDesigner },
                  trans('examples.embedded.closeDesigner'),
                ),
              ]),
              h(PrintDesigner, {
                initialDocument: initialDocument.value,
                'onDirty-change': (value: boolean) => {
                  dirty.value = value
                },
                onError: (error: unknown) => {
                  errorMessage.value = String(error)
                },
                onReady: ready,
                onSave: save,
                presets: {
                  dataSources: [
                    {
                      key: 'order',
                      label: '订单',
                      schema: [{ name: 'number', type: 'string' }],
                    },
                  ],
                  pageTemplates: [pageTemplate],
                },
              }),
            ])
          : null,
      ])
  },
}).mount('#host')

import { createApp, defineComponent, h, ref } from 'vue'

import { desktopI18n, trans } from './locales/runtime'
import { createDesktopPanels } from './panels'
import { PrinterSelectionDialog } from './printer-selection-dialog'
import { useDesktopWorkspace } from './use-desktop-workspace'
import './style.css'

/** 桌面工作区布局，挂载设计器并按当前操作显示侧栏。 */
const App = defineComponent({
  setup() {
    const host = ref<HTMLElement>()
    const workspace = useDesktopWorkspace(host, window.desktop)
    const {
      completePrinterSelection,
      error,
      open,
      printerSelection,
      run,
      save,
      section,
      selectionPrinter,
      showPrinters,
    } = workspace
    const panels = createDesktopPanels(workspace)

    return () =>
      h('main', { class: 'client' }, [
        h('header', { class: 'client__toolbar' }, [
          h('strong', 'Print Studio'),
          h(
            'button',
            { onClick: () => void run(open) },
            trans('client.workspace.open'),
          ),
          h(
            'button',
            { onClick: () => void run(save) },
            trans('client.workspace.save'),
          ),
          h(
            'button',
            {
              onClick: () => void run(showPrinters),
            },
            trans('client.workspace.printSettings'),
          ),
          h(
            'button',
            {
              onClick: () => {
                section.value = 'connection'
              },
            },
            trans('client.connection.title'),
          ),
        ]),
        error.value
          ? h('div', { class: 'client__error', role: 'alert' }, error.value)
          : null,
        h('section', { class: 'client__workspace' }, [
          h('div', { class: 'client__designer', ref: host }),
          section.value === 'designer'
            ? null
            : h('aside', { class: 'client__sidebar' }, [
                h(
                  'button',
                  {
                    'aria-label': trans('client.workspace.closePanel'),
                    class: 'client__close',
                    onClick: () => {
                      section.value = 'designer'
                    },
                  },
                  '×',
                ),
                ...panels[section.value](),
              ]),
        ]),
        printerSelection.value
          ? h(PrinterSelectionDialog, {
              key: printerSelection.value.id,
              onComplete: (name: null | string) =>
                void run(() => completePrinterSelection(name)),
              onSelect: (name: string) => {
                selectionPrinter.value = name
              },
              request: printerSelection.value,
              selectedName: selectionPrinter.value,
            })
          : null,
      ])
  },
})

createApp(App).use(desktopI18n).mount('#app')

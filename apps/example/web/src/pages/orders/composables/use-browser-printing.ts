import type { Designer } from '@printstack/print-studio'
import type { PrintDocument } from '@printstack/print-studio/core'
import type { Ref } from 'vue'

import { createDesigner } from '@printstack/print-studio'
import { createPrinter } from '@printstack/print-studio/printer'
import { MessagePlugin } from 'tdesign-vue-next'
import { onBeforeUnmount, ref, watch } from 'vue'

import { extractErrorMessage as errorMessage } from '@/core/errors'

export function useBrowserPrinting(
  visible: Ref<boolean>,
  current: () => { document: PrintDocument; input: Record<string, unknown> },
) {
  const browserBusy = ref(false)
  const browserPrinter = createPrinter()
  let previewStudio: Designer | undefined

  async function runBrowserOutput(action: () => Promise<void>) {
    if (browserBusy.value) {
      return
    }
    browserBusy.value = true
    try {
      await action()
    } catch (error) {
      void MessagePlugin.error(errorMessage(error))
    } finally {
      browserBusy.value = false
    }
  }

  function closePreview() {
    previewStudio?.dispose()
    previewStudio = undefined
  }

  async function preview() {
    await runBrowserOutput(async () => {
      const { document, input } = current()
      closePreview()
      const studio = createDesigner({
        initialDocument: document,
        storage: false,
      })
      previewStudio = studio
      try {
        const handle = await studio.preview(input, {
          designer: { themeMode: 'light' },
          mode: 'designer',
        })
        if (previewStudio === studio && handle.warnings.length) {
          void MessagePlugin.warning(
            `预览有 ${handle.warnings.length} 条提示：${handle.warnings[0]}`,
          )
        }
      } catch (error) {
        if (previewStudio !== studio) {
          return
        }
        closePreview()
        throw error
      }
    })
  }

  async function browserPrint() {
    await runBrowserOutput(async () => {
      const { document, input } = current()
      const result = await browserPrinter.print(document, input)
      if (result.warnings.length) {
        void MessagePlugin.warning(
          `打印有 ${result.warnings.length} 条提示：${result.warnings[0]}`,
        )
      } else {
        void MessagePlugin.success('已调起浏览器打印')
      }
    })
  }

  watch(visible, (open) => {
    if (!open) {
      closePreview()
    }
  })

  onBeforeUnmount(() => {
    closePreview()
    browserPrinter.dispose()
  })

  return { browserBusy, browserPrint, preview }
}

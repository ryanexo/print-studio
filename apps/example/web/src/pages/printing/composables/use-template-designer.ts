import type { Designer } from '@printstack/print-studio'
import type { PrintDocument } from '@printstack/print-studio/core'

import { createDesigner } from '@printstack/print-studio'
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'

import type { TemplateRecord } from '@/api'

export function useTemplateDesigner(
  save: (
    template: TemplateRecord,
    document: PrintDocument,
  ) => Promise<TemplateRecord>,
) {
  const designerContainer = ref<HTMLElement>()
  const designer = shallowRef<Designer>()
  const activeTemplate = shallowRef<TemplateRecord>()

  async function mountDesigner(template: TemplateRecord) {
    closeDesigner()
    activeTemplate.value = template
    const instance = createDesigner({
      initialDocument: template.document,
      onSave: async (document) => {
        const current = activeTemplate.value
        if (!current || designer.value !== instance) {
          throw new Error('模板不存在')
        }

        const saved = await save(current, document)
        if (designer.value === instance) {
          activeTemplate.value = saved
        }
      },
      storage: false,
    })
    designer.value = instance

    await nextTick()
    if (designer.value !== instance) {
      return
    }

    try {
      if (!designerContainer.value) {
        throw new Error('无法打开设计器')
      }
      await instance.mount({ el: designerContainer.value })
    } catch (error) {
      if (designer.value === instance) {
        closeDesigner()
        throw error
      }
    }
  }

  function closeDesigner() {
    designer.value?.dispose()
    designer.value = undefined
    activeTemplate.value = undefined
  }

  onBeforeUnmount(closeDesigner)

  return {
    activeTemplate,
    closeDesigner,
    designer,
    designerContainer,
    mountDesigner,
  }
}

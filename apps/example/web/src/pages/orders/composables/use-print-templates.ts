import type { Ref } from 'vue'

import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import type { TemplateRecord } from '@/api'

import { printingApi } from '@/api'
import { extractErrorMessage as errorMessage } from '@/core/errors'

export function usePrintTemplates(visible: Ref<boolean>) {
  const templates = ref<TemplateRecord[]>([])
  const templateId = ref('')
  const templatesLoading = ref(false)
  const selected = computed(() =>
    templates.value.find((template) => template.id === templateId.value),
  )
  let loadId = 0
  let currentAbort: (() => void) | undefined

  async function loadTemplates(request: number) {
    templatesLoading.value = true
    const { abort, result } = printingApi.templates()
    currentAbort = abort

    try {
      const loaded = await result
      if (request !== loadId || !visible.value) {
        return
      }

      templates.value = loaded
      if (!loaded.some((template) => template.id === templateId.value)) {
        templateId.value =
          loaded.find((template) => template.id === 'contract')?.id ??
          loaded[0]?.id ??
          ''
      }
    } catch (error) {
      if (request === loadId) {
        templates.value = []
        void MessagePlugin.error(errorMessage(error))
      }
    } finally {
      if (request === loadId) {
        templatesLoading.value = false
        currentAbort = undefined
      }
    }
  }

  watch(visible, (open) => {
    const request = ++loadId
    currentAbort?.()
    if (open) {
      void loadTemplates(request)
    }
  })

  onBeforeUnmount(() => {
    loadId++
    currentAbort?.()
  })

  return { selected, templateId, templates, templatesLoading }
}

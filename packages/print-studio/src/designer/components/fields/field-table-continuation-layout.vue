<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'
import type { TableOverflow } from '@/elements/table/table-style'

import { useClassPrefix } from '@/composables/use-class-prefix'
import HintText from '@/designer/components/ui/hint-text.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const bem = useClassPrefix()
const props = defineProps<{
  modelValue?: TableOverflow
  node: ElementNode
  onCommit?: () => void
}>()
defineEmits<{ 'update:modelValue': [value: TableOverflow] }>()
const ctx = useEditorContext()
const store = ctx.store()
const selected = computed(() =>
  store.template.get(props.modelValue?.templateId ?? ''),
)
const dependencyWarning = computed(() => {
  const template = selected.value
  if (!template) {
    return ''
  }

  const target = template.page.elements.find(
    (item) => item.id === props.modelValue?.elementId,
  )

  if (!target || !target.visible || target.type !== props.node.type) {
    return trans('core.pageExtensions.invalidDependency', {
      elementId: props.modelValue?.elementId ?? '',
      templateName: template.name,
    })
  }

  return ''
})

function editLayout(): void {
  if (selected.value) {
    ctx.commands.invoke('continuation.editLayout', selected.value.id)
  }
}
</script>

<template>
  <div
    class="flex flex-col items-start gap-2 min-w-0"
    :class="bem('continuation-layout')"
  >
    <t-button
      size="small"
      variant="outline"
      :disabled="!selected"
      @click="editLayout"
    >
      {{ trans('designer.continuationLayout.edit') }}
    </t-button>
    <hint-text
      v-if="!selected"
      variant="danger"
      :text="trans('designer.continuationLayout.missingLayout')"
    />
    <hint-text
      v-else-if="dependencyWarning"
      variant="danger"
      :text="dependencyWarning"
    />
  </div>
</template>

<style scoped>
.ps-continuation-layout :deep(.ps-hint-text) {
  width: 100%;
}
</style>

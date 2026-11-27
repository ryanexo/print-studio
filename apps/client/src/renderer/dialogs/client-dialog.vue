<script setup lang="ts">
import type { ActionProps } from '@printstack/print-studio/ui'

import { Dialog } from 'tdesign-vue-next'
import { onMounted, useTemplateRef } from 'vue'

import { trans } from '../locales/runtime'
import { ButtonGroup } from '../ui'

/** 工作区弹层共用的 TDesign 模态容器与操作区。 */
withDefaults(
  defineProps<{
    actions?: ActionProps[]
    cancelLabel?: string
    confirmDisabled?: boolean
    confirmLabel?: string
    confirmLoading?: boolean
    confirmTheme?: 'danger' | 'primary'
    title: string
  }>(),
  {
    actions: () => [],
    cancelLabel: '',
    confirmDisabled: false,
    confirmLabel: '',
    confirmLoading: false,
    confirmTheme: 'primary',
  },
)
const emit = defineEmits<{
  action: [id: number | string]
  cancel: []
  confirm: []
}>()
const heading = useTemplateRef<HTMLElement>('heading')

/** 将底部按钮映射为对话框操作。 */
function handleAction(action: { id: number | string }): void {
  if (action.id === 'dialog-confirm') {
    emit('confirm')
  } else if (action.id === 'dialog-cancel') {
    emit('cancel')
  } else {
    emit('action', action.id)
  }
}

onMounted(() => {
  const input = heading.value
    ?.closest('.client-dialog-card')
    ?.querySelector<HTMLInputElement>('input:not([readonly])')
  const target = input ?? heading.value
  target?.focus()
})
</script>

<template>
  <Dialog
    attach="body"
    :aria-label="title"
    aria-modal="true"
    class="client-dialog"
    :close-on-esc-keydown="true"
    :close-on-overlay-click="false"
    :close-btn="false"
    dialog-class-name="client-dialog-card"
    :draggable="false"
    :footer="true"
    placement="center"
    role="dialog"
    tabindex="-1"
    :visible="true"
    @close="emit('cancel')"
  >
    <template #header>
      <h2 ref="heading" class="m-0 [overflow-wrap:anywhere]" tabindex="-1">
        {{ title }}
      </h2>
    </template>
    <slot />
    <template #footer>
      <button-group
        :actions="[
          ...actions,
          {
            id: 'dialog-cancel',
            text: cancelLabel,
            theme: 'default',
            variant: 'outline',
            visible: Boolean(cancelLabel),
          },
          {
            disabled: confirmDisabled,
            id: 'dialog-confirm',
            loading: confirmLoading,
            text: confirmLabel || trans('client.workspace.confirm'),
            theme: confirmTheme,
          },
        ]"
        @click="handleAction"
      />
    </template>
  </Dialog>
</template>

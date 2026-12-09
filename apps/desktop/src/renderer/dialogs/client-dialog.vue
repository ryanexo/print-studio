<script setup lang="ts">
import { Dialog } from 'tdesign-vue-next'
import { computed, nextTick, onMounted, useTemplateRef } from 'vue'

import type { ButtonAction } from '../components'

import { ButtonGroup } from '../components'
import { trans } from '../locales/runtime'

/** 工作区弹层共用的 TDesign 模态容器与操作区。 */
const props = withDefaults(
  defineProps<{
    actions?: ButtonAction[]
    actionsAfterCancel?: boolean
    cancelDisabled?: boolean
    cancelLabel?: string
    confirmDisabled?: boolean
    confirmLabel?: string
    confirmLoading?: boolean
    confirmTheme?: 'danger' | 'primary'
    title: string
    wide?: boolean
  }>(),
  {
    actions: () => [],
    cancelLabel: '',
    confirmDisabled: false,
    confirmLabel: '',
    confirmLoading: false,
    confirmTheme: 'primary',
    wide: false,
  },
)
const emit = defineEmits<{
  action: [id: number | string]
  cancel: []
  confirm: []
}>()
const heading = useTemplateRef<HTMLElement>('heading')
const footerActions = computed<ButtonAction[]>(() => {
  const cancelAction: ButtonAction = {
    disabled: props.cancelDisabled,
    id: 'dialog-cancel',
    text: props.cancelLabel,
    theme: 'default',
    variant: 'outline',
    visible: Boolean(props.cancelLabel),
  }
  const confirmAction: ButtonAction = {
    disabled: props.confirmDisabled,
    id: 'dialog-confirm',
    loading: props.confirmLoading,
    text: props.confirmLabel || trans('client.workspace.confirm'),
    theme: props.confirmTheme,
  }
  const { actions, actionsAfterCancel } = props
  if (actionsAfterCancel) {
    return [cancelAction, ...actions, confirmAction]
  }
  return [...actions, cancelAction, confirmAction]
})

/** 将底部按钮映射为对话框操作。 */
function handleAction(action: { id: number | string }): void {
  if (action.id === 'dialog-confirm') {
    emit('confirm')
  } else if (action.id === 'dialog-cancel') {
    cancel()
  } else {
    emit('action', action.id)
  }
}

/** 仅在调用方允许时响应取消按钮或 Escape。 */
function cancel(): void {
  if (!props.cancelDisabled) {
    emit('cancel')
  }
}

/** 弹层挂载后，将焦点放入第一个可编辑字段或标题。 */
function focusInitialTarget(): void {
  const card = heading.value?.closest('.client-dialog-card')
  if (!card || card.contains(document.activeElement)) {
    return
  }
  const input = card.querySelector<HTMLElement>(
    'input:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])',
  )
  const target = input ?? heading.value
  target?.focus()
}

onMounted(() => {
  void nextTick(focusInitialTarget)
})
</script>

<template>
  <Dialog
    attach=""
    :aria-label="title"
    aria-modal="true"
    class="client-dialog"
    :close-on-esc-keydown="true"
    :close-on-overlay-click="false"
    :close-btn="false"
    :dialog-class-name="
      wide
        ? 'client-dialog-card client-dialog-card--wide'
        : 'client-dialog-card'
    "
    :draggable="false"
    :footer="true"
    placement="center"
    role="dialog"
    tabindex="-1"
    :visible="true"
    @close="cancel"
    @opened="focusInitialTarget"
  >
    <template #header>
      <h2 ref="heading" class="m-0 [overflow-wrap:anywhere]" tabindex="-1">
        {{ title }}
      </h2>
    </template>
    <slot />
    <template #footer>
      <button-group
        class="justify-end"
        :actions="footerActions"
        @click="handleAction"
      />
    </template>
  </Dialog>
</template>

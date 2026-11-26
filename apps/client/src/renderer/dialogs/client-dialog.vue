<script setup lang="ts">
import { DialogCard } from 'tdesign-vue-next'

import { trans } from '../locales/runtime'
import { ButtonGroup } from '../ui'
import WindowTitlebar from '../ui/window-titlebar.vue'

withDefaults(
  defineProps<{
    cancelLabel?: string
    confirmDisabled?: boolean
    confirmLabel?: string
    title: string
  }>(),
  { cancelLabel: '', confirmDisabled: false, confirmLabel: '' },
)
const emit = defineEmits<{ cancel: []; confirm: [] }>()

function handleAction(action: { id: number | string }): void {
  if (action.id === 'dialog-confirm') {
    emit('confirm')
  } else {
    emit('cancel')
  }
}
</script>

<template>
  <section
    :aria-label="title"
    aria-modal="true"
    class="client__modal flex h-full w-full flex-col overflow-hidden bg-panel text-ink"
    role="dialog"
  >
    <dialog-card :close-btn="false" :footer="true" width="100%">
      <template #header>
        <window-titlebar compact @close="emit('cancel')">
          <h2 class="m-0 text-[16px]">{{ title }}</h2>
        </window-titlebar>
      </template>
      <slot />
      <template #footer>
        <button-group
          :actions="[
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
              text: confirmLabel || trans('client.workspace.confirm'),
              theme: 'primary',
            },
          ]"
          @click="handleAction"
        />
      </template>
    </dialog-card>
  </section>
</template>

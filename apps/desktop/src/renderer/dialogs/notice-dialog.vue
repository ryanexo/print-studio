<script setup lang="ts">
import ClientDialog from './client-dialog.vue'

withDefaults(
  defineProps<{
    cancelLabel?: string
    confirmLabel?: string
    confirmTheme?: 'danger' | 'primary'
    message: string
    title: string
  }>(),
  { cancelLabel: '', confirmLabel: '', confirmTheme: 'primary' },
)
const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <client-dialog
    :cancel-label="cancelLabel"
    :confirm-label="confirmLabel"
    :confirm-theme="confirmTheme"
    :title="title"
    @cancel="emit('close')"
    @confirm="emit('confirm')"
  >
    <p class="whitespace-pre-line [overflow-wrap:anywhere]">{{ message }}</p>
  </client-dialog>
</template>

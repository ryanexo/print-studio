<script setup lang="ts">
import ClientDialog from './client-dialog.vue'

withDefaults(
  defineProps<{
    cancelLabel?: string
    confirmLabel?: string
    message: string
    title: string
  }>(),
  { cancelLabel: '', confirmLabel: '' },
)
const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <ClientDialog
    :cancel-label="cancelLabel"
    :confirm-label="confirmLabel"
    :title="title"
    @cancel="emit('close')"
    @confirm="emit('confirm')"
  >
    <p class="whitespace-pre-line [overflow-wrap:anywhere]">{{ message }}</p>
  </ClientDialog>
</template>

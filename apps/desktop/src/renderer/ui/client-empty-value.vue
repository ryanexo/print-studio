<script setup lang="ts">
import { trans } from '../locales/runtime'

/** 统一展示尚未产生或无法读取的字段值，避免以符号充当数据。 */
defineProps<{ inline?: boolean }>()
</script>

<template>
  <span
    class="client-empty-value"
    :class="{ 'client-empty-value--inline': inline }"
  >
    {{ trans('client.workspace.emptyValue') }}
  </span>
</template>

<style scoped>
.client-empty-value {
  color: var(--td-text-color-placeholder);
  font-size: var(--td-font-size-body-medium);
  font-weight: 400;
}

.client-empty-value--inline {
  font-size: var(--td-font-size-body-small);
}
</style>

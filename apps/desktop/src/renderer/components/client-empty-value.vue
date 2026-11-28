<script setup lang="ts">
import { trans } from '../locales/runtime'

/** 统一展示尚未产生或无法读取的字段值，避免以符号充当数据。 */
defineProps<{ inline?: boolean }>()
</script>

<template>
  <span
    class="font-normal text-client-ink-placeholder"
    :class="inline ? 'text-client-body-sm' : 'text-client-body-md'"
  >
    {{ trans('client.workspace.emptyValue') }}
  </span>
</template>

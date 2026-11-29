<script setup lang="ts">
import type { EmptyProps } from 'tdesign-vue-next'

/** 统一表格空状态的图标、短文案和可选操作的布局。 */
defineProps<{
  title: string
  type?: EmptyProps['type']
}>()
</script>

<template>
  <t-empty
    class="w-full px-3! py-8! [&_.t-empty\_\_action]:mt-3 [&_.t-empty\_\_image>.t-icon]:text-5xl! [&_.t-empty\_\_title]:mt-2 [&_.t-empty\_\_title]:font-semibold [&_.t-empty\_\_title]:text-ink!"
    :title="title"
    :type="type"
  >
    <template v-if="$slots.action" #action>
      <slot name="action" />
    </template>
  </t-empty>
</template>

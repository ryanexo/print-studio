<script setup lang="ts">
import { computed } from 'vue'

import { highlightTs } from './api-highlight'

/**
 * ApiReturn：独立展示返回值类型及说明。
 */
const props = defineProps<{
  /** 返回值 TypeScript 类型 */
  type: string
}>()

const html = computed(() => highlightTs(props.type))
</script>

<template>
  <section class="api-doc api-return">
    <div class="api-doc__heading">返回值</div>
    <pre class="api-return__type api-doc__code" v-html="html"></pre>
    <div class="api-return__desc api-doc__desc">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.api-return__type {
  border-radius: 8px 8px 0 0;
  padding-bottom: 10px;
}

.api-return__desc {
  padding: 10px 16px 12px;
  border: 1px solid var(--api-border);
  border-top: 0;
  border-radius: 0 0 8px 8px;
  font-size: 13.5px;
}

.api-return__desc:empty {
  display: none;
}

.api-return__type:not(:has(+ .api-return__desc:not(:empty))) {
  border-radius: 8px;
}

.api-return__desc :deep(p) {
  margin: 0;
  line-height: 1.7;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'

import { highlightTs } from './api-highlight'

/**
 * ApiExample：代码示例区域。
 */
const props = defineProps<{
  /** 示例源码 */
  code: string
  /** 示例标题，如「基础用法」 */
  title?: string
}>()

const html = computed(() => highlightTs(props.code))
</script>

<template>
  <section class="ps-api-doc ps-api-example">
    <div class="ps-api-doc__heading">
      示例
      <span v-if="props.title" class="ps-api-example__title">
        {{ props.title }}
      </span>
    </div>
    <pre class="ps-api-doc__code" v-html="html"></pre>
  </section>
</template>

<style scoped>
.ps-api-example__title {
  color: var(--api-text-3);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
}
</style>

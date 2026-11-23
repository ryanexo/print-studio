<script setup lang="ts">
import { computed } from 'vue'

import { highlightTs } from './api-highlight'

/**
 * ApiSignature：独立展示函数签名，TS 语法高亮 + 横向滚动。
 */
const props = defineProps<{
  /** 函数签名（TS 语法，含返回类型） */
  signature: string
}>()

const html = computed(() => highlightTs(props.signature))
</script>

<template>
  <section class="ps-api-doc ps-api-signature">
    <div class="ps-api-doc__heading">签名</div>
    <pre class="ps-api-doc__code" v-html="html"></pre>
  </section>
</template>

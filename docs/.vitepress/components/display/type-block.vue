<script setup lang="ts">
import { computed, ref } from 'vue'

/** TypeScript 类型定义展示块：带复制按钮的深色代码面板。 */
const props = defineProps<{
  /** 类型定义源码（TS 语法） */
  code: string
  /** 类型名称，显示在标题栏 */
  title?: string
}>()

const copied = ref(false)
const copyFailed = ref(false)

const buttonText = computed(() => {
  if (copyFailed.value) {
    return '复制失败'
  }
  if (copied.value) {
    return '已复制'
  }
  return '复制'
})

async function copy() {
  try {
    await navigator.clipboard.writeText(props.code)
    copied.value = true
    copyFailed.value = false
    window.setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    // 剪贴板不可用（如非安全上下文）属预期分支，就地提示不抛异常
    copyFailed.value = true
  }
}
</script>

<template>
  <section class="ps-type-block">
    <header class="ps-type-block__header">
      <span class="ps-type-block__title">
        {{ props.title ?? 'Type Definition' }}
      </span>
      <button
        class="ps-type-block__copy"
        :class="{ 'ps-type-block__copy--error': copyFailed }"
        type="button"
        @click="copy"
      >
        {{ buttonText }}
      </button>
    </header>
    <pre class="ps-type-block__code"><code>{{ props.code }}</code></pre>
  </section>
</template>

<style scoped>
.ps-type-block {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  overflow: hidden;
}

.ps-type-block__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 6px 14px;
  background: var(--vp-c-bg-soft);
  border-bottom: 1px solid var(--vp-c-divider);
}

.ps-type-block__title {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
}

.ps-type-block__copy {
  height: 26px;
  padding: 0 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 12px;
  cursor: pointer;
  transition:
    color 0.15s,
    border-color 0.15s;
}

.ps-type-block__copy:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.ps-type-block__copy--error {
  border-color: var(--vp-c-danger-1, #d54941);
  color: var(--vp-c-danger-1, #d54941);
}

.ps-type-block__code {
  margin: 0;
  padding: 14px 16px;
  background: var(--vp-c-bg-soft);
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.6;
  color: var(--vp-c-text-1);
}
</style>

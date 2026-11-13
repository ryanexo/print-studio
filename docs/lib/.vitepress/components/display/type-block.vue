<script setup lang="ts">
import { ref } from 'vue'

/** TypeScript 类型定义展示块：带复制按钮的深色代码面板。 */
const props = defineProps<{
  /** 类型定义源码（TS 语法） */
  code: string
  /** 类型名称，显示在标题栏 */
  title?: string
}>()

const copied = ref(false)

async function copy() {
  try {
    await navigator.clipboard.writeText(props.code)
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    // 剪贴板不可用时静默失败（如非安全上下文）
  }
}
</script>

<template>
  <section class="type-block">
    <header class="type-block__header">
      <span class="type-block__title">{{ props.title ?? 'Type Definition' }}</span>
      <button class="type-block__copy" type="button" @click="copy">
        {{ copied ? '已复制' : '复制' }}
      </button>
    </header>
    <pre class="type-block__code"><code>{{ props.code }}</code></pre>
  </section>
</template>

<style scoped>
.type-block {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  overflow: hidden;
}

.type-block__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 6px 14px;
  background: var(--vp-c-bg-soft);
  border-bottom: 1px solid var(--vp-c-divider);
}

.type-block__title {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
}

.type-block__copy {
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

.type-block__copy:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.type-block__code {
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

<script setup lang="ts">
import { ref } from 'vue'
import { withBase } from 'vitepress'

const props = withDefaults(
  defineProps<{
    example?: string
    title: string
    /** iframe 高度（px）；容器内部自滚动，不与文档页滚动叠加 */
    height?: number
  }>(),
  { example: 'workspace', height: 700 },
)
const generation = ref(0)

function reset() {
  generation.value += 1
}

function frameSrc() {
  return withBase(`/playground/index.html?example=${props.example}&embed=1`)
}
</script>

<template>
  <section class="example-frame">
    <header class="example-frame__header">
      <span class="example-frame__title">{{ props.title }}</span>
      <div class="example-frame__actions">
        <a
          class="example-frame__action"
          :href="withBase(`/playground/index.html?example=${props.example}`)"
          target="_blank"
          rel="noopener"
        >
          在新窗口练习
        </a>
        <button class="example-frame__action" type="button" @click="reset">
          重置运行状态
        </button>
      </div>
    </header>
    <ClientOnly>
      <iframe
        :key="generation"
        :src="frameSrc()"
        :title="props.title"
        class="example-frame__content"
        :style="{ height: `${props.height}px` }"
        loading="lazy"
      />
    </ClientOnly>
  </section>
</template>

<style scoped>
.example-frame {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  overflow: hidden;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 8px 24px rgba(0, 0, 0, 0.05);
}

.example-frame__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 8px 8px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.example-frame__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.example-frame__title::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
}

.example-frame__actions {
  display: flex;
  gap: 8px;
}

.example-frame__action {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 12px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition:
    color 0.15s,
    border-color 0.15s;
}

.example-frame__action:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.example-frame__content {
  display: block;
  width: 100%;
  border: 0;
}
</style>

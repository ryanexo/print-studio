<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'

/**
 * 可交互 Playground 嵌入容器：iframe 打开 playground 编辑模式，
 * 用户可修改代码并实时运行（真实 print-studio 产物，非模拟渲染）。
 */
const props = withDefaults(
  defineProps<{
    /** 初始示例代码标识；无对应注册项时编辑器使用空白项目 */
    example?: string
    title: string
    /** 一句话说明 */
    description?: string
    /** iframe 高度（px） */
    height?: number
  }>(),
  { example: '', height: 760 },
)
const generation = ref(0)

const frameSrc = computed(() => {
  const query = new URLSearchParams({ mode: 'editor', embed: '1' })
  if (props.example) {
    query.set('example', props.example)
  }
  return withBase(`/playground/index.html?${query.toString()}`)
})

const standaloneSrc = computed(() => {
  const query = new URLSearchParams({ mode: 'editor' })
  if (props.example) {
    query.set('example', props.example)
  }
  return withBase(`/playground/index.html?${query.toString()}`)
})

function reset() {
  generation.value += 1
}
</script>

<template>
  <section class="ps-pg-embed">
    <header class="ps-pg-embed__header">
      <div class="ps-pg-embed__heading">
        <span class="ps-pg-embed__title">{{ props.title }}</span>
        <span v-if="props.description" class="ps-pg-embed__description">
          {{ props.description }}
        </span>
      </div>
      <div class="ps-pg-embed__actions">
        <a
          class="ps-pg-embed__action ps-pg-embed__action--brand"
          :href="standaloneSrc"
          target="_blank"
          rel="noopener"
        >
          在新窗口打开
        </a>
        <button class="ps-pg-embed__action" type="button" @click="reset">
          重置编辑状态
        </button>
      </div>
    </header>
    <ClientOnly>
      <iframe
        :key="generation"
        :src="frameSrc"
        :title="props.title"
        class="ps-pg-embed__content"
        :style="{ height: `${props.height}px` }"
        loading="lazy"
      />
    </ClientOnly>
  </section>
</template>

<style scoped>
.ps-pg-embed {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  overflow: hidden;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 8px 24px rgba(0, 0, 0, 0.05);
}

.ps-pg-embed__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 8px 10px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.ps-pg-embed__heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ps-pg-embed__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.ps-pg-embed__title::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
}

.ps-pg-embed__description {
  font-size: 12px;
  color: var(--vp-c-text-3);
}

.ps-pg-embed__actions {
  display: flex;
  gap: 8px;
}

.ps-pg-embed__action {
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

.ps-pg-embed__action:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.ps-pg-embed__action--brand {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.ps-pg-embed__content {
  display: block;
  width: 100%;
  border: 0;
}
</style>

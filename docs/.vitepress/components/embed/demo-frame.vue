<script setup lang="ts">
import { ref } from 'vue'
import { withBase } from 'vitepress'

/**
 * 演示容器：嵌入 playground 预制案例（iframe 隔离运行），
 * 在 example-frame 基础上增加描述与 Playground 编辑入口。
 */
const props = withDefaults(
  defineProps<{
    /** 案例标识，对应 example-registry 的 id */
    example: string
    title: string
    /** 一句话说明，显示在标题下方 */
    description?: string
    /** iframe 高度（px）；容器内部自滚动，不与文档页滚动叠加 */
    height?: number
  }>(),
  { height: 700 },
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
  <section class="ps-demo-frame">
    <header class="ps-demo-frame__header">
      <div class="ps-demo-frame__heading">
        <span class="ps-demo-frame__title">{{ props.title }}</span>
        <span v-if="props.description" class="ps-demo-frame__description">
          {{ props.description }}
        </span>
      </div>
      <div class="ps-demo-frame__actions">
        <a
          class="ps-demo-frame__action ps-demo-frame__action--brand"
          :href="
            withBase(
              `/playground/index.html?mode=editor&example=${props.example}`,
            )
          "
          target="_blank"
          rel="noopener"
        >
          在 Playground 中编辑
        </a>
        <a
          class="ps-demo-frame__action"
          :href="withBase(`/playground/index.html?example=${props.example}`)"
          target="_blank"
          rel="noopener"
        >
          在新窗口练习
        </a>
        <button class="ps-demo-frame__action" type="button" @click="reset">
          重置运行状态
        </button>
      </div>
    </header>
    <ClientOnly>
      <iframe
        :key="generation"
        :src="frameSrc()"
        :title="props.title"
        class="ps-demo-frame__content"
        :style="{ height: `${props.height}px` }"
        loading="lazy"
      />
    </ClientOnly>
  </section>
</template>

<style scoped>
.ps-demo-frame {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  overflow: hidden;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 8px 24px rgba(0, 0, 0, 0.05);
}

.ps-demo-frame__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 8px 10px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.ps-demo-frame__heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ps-demo-frame__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.ps-demo-frame__title::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
}

.ps-demo-frame__description {
  font-size: 12px;
  color: var(--vp-c-text-3);
}

.ps-demo-frame__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ps-demo-frame__action {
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

.ps-demo-frame__action:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.ps-demo-frame__action--brand {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.ps-demo-frame__content {
  display: block;
  width: 100%;
  border: 0;
}
</style>

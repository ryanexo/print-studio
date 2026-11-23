<script setup lang="ts">
import { playgroundExamples } from '../example-registry'

const props = defineProps<{
  /** 嵌入文档站 iframe 时隐藏自带头部，由文档侧 ExampleFrame 提供操作 */
  embedded?: boolean
  /** 当前案例 id，用于切换器回显 */
  example: string
}>()

function switchExample(event: Event) {
  const target = event.target as HTMLSelectElement
  window.location.search = `?example=${target.value}`
}
</script>

<template>
  <div class="ps-app-shell">
    <header v-if="!props.embedded" class="ps-app-shell__header">
      <div class="ps-app-shell__brand">
        <span class="ps-app-shell__logo" aria-hidden="true">P</span>
        <span class="ps-app-shell__name">Print Studio</span>
        <span class="ps-app-shell__badge">示例练习</span>
      </div>
      <div class="ps-app-shell__nav">
        <label class="ps-pg-field">
          案例
          <select
            data-test-part="pg-select"
            class="ps-pg-select"
            :value="props.example"
            @change="switchExample"
          >
            <option
              v-for="item in playgroundExamples"
              :key="item.id"
              :value="item.id"
            >
              {{ item.label }}
            </option>
          </select>
        </label>
        <!-- 编辑模式示例与案例同 id：案例代码在该示例中查看与修改 -->
        <a
          data-test-part="view-code"
          class="ps-pg-button"
          :href="`?mode=editor&example=${props.example}`"
          target="_blank"
          rel="noopener"
        >
          查看代码
        </a>
      </div>
    </header>
    <main class="ps-app-shell__body">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.ps-app-shell {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.ps-app-shell__header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 14px;
  background: var(--pg-panel);
  border-bottom: 1px solid var(--pg-border);
}

.ps-app-shell__brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ps-app-shell__logo {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: linear-gradient(135deg, #3b86ea, #0d5cc4);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
}

.ps-app-shell__name {
  font-size: 14px;
  font-weight: 600;
}

.ps-app-shell__badge {
  padding: 1px 8px;
  border: 1px solid rgba(20, 115, 230, 0.45);
  border-radius: 999px;
  background: var(--pg-accent-soft);
  color: var(--pg-accent-strong);
  font-size: 12px;
}

.ps-app-shell__nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ps-app-shell__body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
</style>

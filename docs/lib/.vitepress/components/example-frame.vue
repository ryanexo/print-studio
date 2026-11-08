<script setup lang="ts">
import { ref } from 'vue'
import { withBase } from 'vitepress'

const props = withDefaults(defineProps<{ example?: string; title: string }>(), {
  example: 'workspace',
})
const generation = ref(0)

function reset() {
  generation.value += 1
}
</script>

<template>
  <section class="example-frame">
    <div class="example-frame__actions">
      <a
        :href="withBase(`/playground/index.html?example=${props.example}`)"
        target="_blank"
        rel="noopener"
      >
        在新窗口练习
      </a>
      <button type="button" @click="reset">重置运行状态</button>
    </div>
    <ClientOnly>
      <iframe
        :key="generation"
        :src="withBase(`/playground/index.html?example=${props.example}`)"
        :title="props.title"
        class="example-frame__content"
        loading="lazy"
      />
    </ClientOnly>
  </section>
</template>

<style scoped>
.example-frame__actions {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin: 16px 0;
}
.example-frame__actions button {
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  padding: 4px 12px;
}
.example-frame__content {
  width: 100%;
  height: 700px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
}
</style>

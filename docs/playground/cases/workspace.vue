<script setup lang="ts">
import QuickStartDemo from '../snippets/quick-start.vue'
</script>

<template>
  <div class="ps-workspace-host">
    <QuickStartDemo />
  </div>
</template>

<style scoped>
.ps-workspace-host {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* quick-start.vue 是文档中直接复制的教学源码，保持 90vh 默认；
   playground 容器内改为铺满视口，避免 iframe 内出现页面级滚动 */
.ps-workspace-host :deep(.ps-quick-start) {
  height: 100%;
  min-width: 0;
}
</style>

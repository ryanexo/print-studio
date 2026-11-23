<script setup lang="ts">
import AdvancedDesignerDemo from '../snippets/advanced-designer.vue'
</script>

<template>
  <div class="ps-extension-host">
    <AdvancedDesignerDemo />
  </div>
</template>

<style scoped>
.ps-extension-host {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* advanced-designer.vue 是文档中直接复制的教学源码，保持 90vh 默认；
   playground 容器内改为铺满视口，避免 iframe 内出现页面级滚动 */
.ps-extension-host :deep(.ps-advanced-demo) {
  height: 100%;
  min-width: 0;
  flex: 1;
}
</style>

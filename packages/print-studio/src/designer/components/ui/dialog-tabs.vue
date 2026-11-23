<script setup lang="ts">
import { useClassPrefix } from '@/composables/use-class-prefix'

/**
 * 弹窗内多 tab 布局封装：t-tabs 纵向铺满、各面板独立滚动。
 * v-model 等属性透传至内部 t-tabs；面板由调用方以 t-tab-panel 提供。
 */

const bem = useClassPrefix()
</script>

<template>
  <t-tabs :class="bem('dialog-tabs')">
    <slot />
  </t-tabs>
</template>

<style scoped>
.ps-dialog-tabs {
  display: flex;
  flex-direction: column;
}

.ps-dialog-tabs :deep(.t-tabs__content) {
  flex: 1;
  min-height: 0;
}

.ps-dialog-tabs :deep(.t-tab-panel) {
  height: 100%;
}
</style>

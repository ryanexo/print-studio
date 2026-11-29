<script setup lang="ts">
/** 以共享表面区分独立面板与页面中的透明内容区。 */
defineProps<{ variant?: 'panel' }>()
</script>

<template>
  <section
    class="min-w-0"
    :class="
      variant === 'panel'
        ? 'rounded-client-panel border border-edge bg-panel'
        : 'border-0 bg-transparent'
    "
  >
    <slot />
  </section>
</template>

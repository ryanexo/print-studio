<script setup lang="ts">
/** 工作区页面共用的滚动容器、居中宽度与响应式网格。 */
defineProps<{ variant?: 'compact' | 'split' }>()
</script>

<template>
  <section
    class="min-w-0 flex-1 overflow-auto has-[[data-sticky-tabs]]:scroll-pt-12"
  >
    <div
      class="mx-auto grid w-full content-start gap-4 p-6 [@media(max-width:1100px)]:p-5"
      :class="[
        variant === 'compact' ? 'max-w-[1024px]' : 'max-w-[1280px]',
        variant === 'split' &&
          'grid-cols-[minmax(0,1fr)_minmax(280px,0.75fr)] items-stretch [@media(max-width:800px)]:grid-cols-1',
      ]"
    >
      <slot />
    </div>
  </section>
</template>

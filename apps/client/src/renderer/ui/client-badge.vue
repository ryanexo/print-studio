<script setup lang="ts">
withDefaults(defineProps<{ tone?: string }>(), { tone: '' })
</script>

<template>
  <span :class="['client__badge', tone && `client__badge--${tone}`]">
    <slot />
  </span>
</template>

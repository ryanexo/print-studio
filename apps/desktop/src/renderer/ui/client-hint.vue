<script setup lang="ts">
withDefaults(defineProps<{ empty?: boolean }>(), { empty: false })
</script>

<template>
  <p
    :class="
      empty ? 'm-0 px-3 py-8 text-center text-ink-muted' : 'text-ink-muted'
    "
  >
    <slot />
  </p>
</template>

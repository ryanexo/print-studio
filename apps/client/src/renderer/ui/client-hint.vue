<script setup lang="ts">
withDefaults(defineProps<{ empty?: boolean }>(), { empty: false })
</script>

<template>
  <p :class="empty ? 'client__empty' : 'client__muted'"><slot /></p>
</template>

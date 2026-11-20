<script setup lang="ts">
defineProps<{
  label: string
}>()

const model = defineModel<boolean>()
</script>

<template>
  <t-checkbox v-model="model">{{ label }}</t-checkbox>
</template>

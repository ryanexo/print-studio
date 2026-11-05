<script setup lang="ts">
import { Checkbox } from 'tdesign-vue-next'

defineProps<{
  label: string
}>()

const model = defineModel<boolean>()
</script>

<template>
  <Checkbox v-model="model">{{ label }}</Checkbox>
</template>

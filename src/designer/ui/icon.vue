<script setup lang="ts">
import { computed } from 'vue'

import { ICON_PATHS } from './icons'

const props = defineProps<{
  name: string
}>()

const paths = computed(function () {
  return ICON_PATHS[props.name] ?? []
})
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="(d, index) in paths" :key="index" :d="d" />
  </svg>
</template>

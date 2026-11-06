<script setup lang="ts">
import { computed } from 'vue'

import { ICON_COMPONENTS } from './icons'

const props = defineProps<{
  name: string
}>()

const iconComponent = computed(function () {
  return ICON_COMPONENTS[props.name]
})
</script>

<template>
  <component :is="iconComponent" v-if="iconComponent" aria-hidden="true" />
</template>

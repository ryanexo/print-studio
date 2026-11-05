<script setup lang="ts">
import { Select } from 'tdesign-vue-next'

import type { InspectorFieldOption } from '@/core/types'

import { withPopupLayer } from '@/components/popup-layer/with-popup-layer'

defineProps<{
  options: InspectorFieldOption[]
}>()

defineEmits<{
  commit: []
}>()

const PopupSelect = withPopupLayer(Select, 'popup')
const model = defineModel<number | string>()
</script>

<template>
  <popup-select v-model="model" :options="options" @change="$emit('commit')" />
</template>

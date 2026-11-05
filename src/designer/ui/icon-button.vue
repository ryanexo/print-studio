<script setup lang="ts">
import { Button } from 'tdesign-vue-next'

import Icon from './icon.vue'

defineProps<{
  active?: boolean
  icon: string
  label: string
}>()

defineEmits<{
  click: []
}>()
</script>

<template>
  <Button
    :variant="active ? 'base' : 'outline'"
    :theme="active ? 'primary' : 'default'"
    shape="square"
    :title="label"
    :aria-label="label"
    @click="$emit('click')"
  >
    <icon :name="icon" class="h-4 w-4" />
  </Button>
</template>

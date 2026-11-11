<script setup lang="ts">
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
  <t-button
    :variant="active ? 'base' : 'outline'"
    :theme="active ? 'primary' : 'default'"
    shape="square"
    :title="label"
    :aria-label="label"
    @click="$emit('click')"
  >
    <slot>
      <icon :name="icon" class="h-4 w-4" />
    </slot>
  </t-button>
</template>

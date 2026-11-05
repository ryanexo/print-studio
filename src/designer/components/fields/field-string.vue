<template>
  <textarea
    v-if="multiline"
    :value="model ?? ''"
    class="w-full resize-y rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
    :rows="rows"
    :placeholder="placeholder"
    spellcheck="false"
    @input="model = ($event.target as HTMLTextAreaElement).value"
    @change="$emit('commit')"
  ></textarea>
  <input
    v-else
    type="text"
    :value="model ?? ''"
    class="w-full rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
    :placeholder="placeholder"
    @input="model = ($event.target as HTMLInputElement).value"
    @change="$emit('commit')"
  />
</template>

<script setup lang="ts">
defineProps<{
  multiline?: boolean
  placeholder?: string
  rows?: number
}>()

defineEmits<{
  commit: []
}>()

const model = defineModel<string>()
</script>

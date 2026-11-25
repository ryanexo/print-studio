<script setup lang="ts">
import { useId } from 'vue'

/** 带内联说明、校验消息和可选操作的连接设置字段。 */
defineProps<{
  error?: string
  hint?: string
  inputmode?: 'numeric'
  label: string
  multiline?: boolean
  placeholder?: string
}>()
const value = defineModel<string>({ required: true })
const emit = defineEmits<{ blur: [] }>()
const id = useId()
const inputStyle =
  'min-w-0 w-full rounded-desktop border border-edge bg-panel px-3 py-2 text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none aria-invalid:border-danger disabled:opacity-60'
</script>

<template>
  <div class="grid min-w-0 gap-1.5">
    <label :for="id" class="font-medium">{{ label }}</label>
    <div class="flex min-w-0 items-start gap-2">
      <textarea
        v-if="multiline"
        :id="id"
        v-model="value"
        :aria-describedby="hint || error ? `${id}-detail` : undefined"
        :aria-invalid="!!error"
        :class="inputStyle"
        :placeholder="placeholder"
        rows="3"
        spellcheck="false"
        @blur="emit('blur')"
      ></textarea>
      <input
        v-else
        :id="id"
        v-model="value"
        :aria-describedby="hint || error ? `${id}-detail` : undefined"
        :aria-invalid="!!error"
        :class="inputStyle"
        :inputmode="inputmode"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        type="text"
        @blur="emit('blur')"
      />
      <slot />
    </div>
    <p
      v-if="hint || error"
      :id="`${id}-detail`"
      class="m-0 text-xs"
      :class="error ? 'text-danger' : 'text-ink-muted'"
    >
      {{ error || hint }}
    </p>
  </div>
</template>

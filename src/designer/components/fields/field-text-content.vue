<script setup lang="ts">
import { computed } from 'vue'

import type { TextContent } from '@/core/render/rich-text'

import { trans } from '@/locales/runtime'

import VariableTextField from '../variable-text/variable-text-field.vue'

const props = defineProps<{ disabled?: boolean }>()
const model = defineModel<TextContent>({
  default: () => {
    return { format: 'plain', value: '' }
  },
})
const emit = defineEmits<{ commit: [] }>()
const rich = computed(() => model.value.format === 'rich')
const value = computed({
  get() {
    return model.value.value
  },
  set(next: string) {
    model.value = rich.value
      ? { format: 'rich', value: next }
      : { format: 'plain', value: next }
  },
})

function toggleRich(enabled: boolean): void {
  model.value = enabled
    ? { format: 'rich', value: value.value }
    : { format: 'plain', value: value.value }
  emit('commit')
}
</script>

<template>
  <div class="text-content-field">
    <t-checkbox
      :checked="rich"
      :disabled="props.disabled"
      @change="toggleRich(Boolean($event))"
    >
      {{ trans('elements.textElement.richTextLabel') }}
    </t-checkbox>
    <variable-text-field
      v-if="!rich"
      v-model="value"
      multiline
      :disabled="props.disabled"
      :placeholder="trans('elements.textElement.contentPlaceholder')"
      @commit="emit('commit')"
    />
    <t-textarea
      v-else
      v-model="value"
      :disabled="props.disabled"
      :placeholder="trans('elements.textElement.richTextPlaceholder')"
      :autosize="{ maxRows: 12, minRows: 3 }"
      :spellcheck="false"
      @blur="emit('commit')"
    />
  </div>
</template>

<style scoped>
.text-content-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>

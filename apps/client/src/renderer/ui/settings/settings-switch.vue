<script setup lang="ts">
import SettingsRow from './settings-row.vue'

/** 在设置行中提供支持键盘操作的开关。 */
const props = defineProps<{
  disabled?: boolean
  hint?: string
  label: string
  value: boolean
}>()
const emit = defineEmits<{ change: [value: boolean] }>()

/** 键盘操作使用与指针相同的布尔状态更新。 */
function toggle(): void {
  if (!props.disabled) {
    emit('change', !props.value)
  }
}
</script>

<template>
  <settings-row v-slot="{ labelId, detailId }" :label="label" :hint="hint">
    <t-switch
      class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
      role="switch"
      :aria-labelledby="labelId"
      :aria-describedby="detailId"
      :aria-checked="value"
      :aria-disabled="disabled"
      :tabindex="disabled ? -1 : 0"
      :value="value"
      :disabled="disabled"
      @update:value="typeof $event === 'boolean' && emit('change', $event)"
      @keydown.space.prevent="toggle"
      @keydown.enter.prevent="toggle"
    />
  </settings-row>
</template>

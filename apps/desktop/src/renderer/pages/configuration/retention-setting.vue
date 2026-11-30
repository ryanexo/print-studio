<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { ref, watch } from 'vue'

import { vInputAttributes } from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { useInteraction } from '@/renderer/services/interaction'
import { isRetentionDays, MAX_RETENTION_DAYS } from '@/shared/preferences'

/** 选择预设或在自定义输入失焦时提交保留天数。 */
const props = defineProps<{
  days: number
  descriptionIds?: string
  disabled: boolean
  labelId: string
}>()
const emit = defineEmits<{ save: [days: number] }>()
const { message } = useInteraction()
const presets = [
  { days: 7, label: 'logWeek' },
  { days: 30, label: 'logMonth' },
] as const
const preset = ref<'custom' | number>('custom')
const customDays = ref('')

/** 根据已生效的天数更新选项及输入框。 */
function reflectDays(days: number): void {
  preset.value =
    presets.find((option) => option.days === days)?.days ?? 'custom'
  customDays.value = String(days)
}

watch(
  [() => props.days, () => props.disabled],
  ([days, disabled]) => {
    if (!disabled || !customDays.value) {
      reflectDays(days)
    }
  },
  { immediate: true },
)

/** 仅在天数变化时提交，相同的天数直接匹配到对应选项。 */
function commitDays(days: number): void {
  if (days === props.days) {
    reflectDays(days)
    return
  }
  emit('save', days)
}

/** 过滤键入或粘贴的非数字字符，同时同步原生输入框。 */
function updateCustom(value: number | string, context?: { e?: Event }): void {
  const digits = String(value).replace(/\D/g, '')
  if (context?.e?.target instanceof HTMLInputElement) {
    context.e.target.value = digits
  }
  customDays.value = digits
}

/** 选择预设时立即提交，选择自定义时展开输入框。 */
function selectPreset(value: unknown): void {
  if (props.disabled) {
    return
  }
  if (value === 'custom') {
    preset.value = value
    return
  }
  const selected = presets.find((option) => option.days === value)
  if (selected) {
    commitDays(selected.days)
  }
}

/** 失焦时校验原始文本，非法值回退到已生效的天数。 */
async function commitCustom(): Promise<void> {
  if (props.disabled) {
    return
  }
  const text = customDays.value.trim()
  const days = Number(text)
  if (!isRetentionDays(days)) {
    customDays.value = String(props.days)
    await message.error(
      trans('client.configuration.invalidLogRetention', {
        max: String(MAX_RETENTION_DAYS),
      }),
    )
    return
  }
  commitDays(days)
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <t-radio-group
      :value="preset"
      role="radiogroup"
      :aria-labelledby="labelId"
      :aria-describedby="descriptionIds"
      variant="default-filled"
      :disabled="disabled"
      @change="selectPreset"
    >
      <t-radio-button
        v-for="option in presets"
        :key="option.days"
        :value="option.days"
      >
        {{ trans(`client.configuration.${option.label}`) }}
      </t-radio-button>
      <t-radio-button value="custom">
        {{ trans('client.configuration.logCustom') }}
      </t-radio-button>
    </t-radio-group>
    <t-input
      v-if="preset === 'custom'"
      v-input-attributes="{
        'aria-describedby': descriptionIds,
        'aria-label': trans('client.configuration.logDays'),
        inputmode: 'numeric',
      }"
      :value="customDays"
      class="w-28! max-w-full"
      :disabled="disabled"
      align="right"
      autocomplete="off"
      :spell-check="false"
      @blur="commitCustom"
      @change="updateCustom"
      @enter="commitCustom"
    >
      <template #suffix>
        {{ trans('client.configuration.daysUnit') }}
      </template>
    </t-input>
  </div>
</template>

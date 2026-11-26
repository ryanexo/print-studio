<script setup lang="ts">
import { ref, useId, watchPostEffect } from 'vue'

import SettingsRow from './settings-row.vue'

const inputPatterns = {
  digits: /^[0-9]*$/,
}

/** 文本设置行，支持输入后缀、旁置操作及外部校验消息。 */
const props = defineProps<{
  align?: 'left' | 'right'
  disabled?: boolean
  error?: string
  hint?: string
  inputKind?: keyof typeof inputPatterns
  label: string
  placeholder?: string
}>()
const value = defineModel<string>({ required: true })
const emit = defineEmits<{ blur: []; enter: [event: KeyboardEvent] }>()
const id = useId()
const detailId = `${id}-detail`
const controlContainer = ref<HTMLElement>()
const control = () => controlContainer.value?.querySelector('input')
watchPostEffect(() => {
  const input = control()
  if (!input) {
    return
  }

  input.id = id
  input.spellcheck = false
  input.setAttribute('aria-invalid', String(Boolean(props.error)))
  if (props.error || props.hint) {
    input.setAttribute('aria-describedby', detailId)
  } else {
    input.removeAttribute('aria-describedby')
  }
  if (props.inputKind === 'digits') {
    input.inputMode = 'numeric'
  }
})

/** 在普通输入落入控件前拒绝非法字符，组合输入由值更新兜底。 */
function beforeInput(event: InputEvent): void {
  const kind = props.inputKind
  if (
    kind &&
    !event.isComposing &&
    event.data &&
    !inputPatterns[kind].test(event.data)
  ) {
    event.preventDefault()
  }
}

/** 接受合法编辑；粘贴或输入法提交含非法字符时保留上一个值。 */
function updateValue(input: number | string): void {
  const text = String(input)
  const kind = props.inputKind
  if (!kind || inputPatterns[kind].test(text)) {
    value.value = text
  }
}

/** 将 TDesign 的回车事件交给字段使用方。 */
function handleEnter(
  _input: number | string,
  context: { e: KeyboardEvent },
): void {
  emit('enter', context.e)
}

defineExpose({ focus: () => control()?.focus() })
</script>

<template>
  <settings-row
    :control-id="id"
    :detail-id="detailId"
    :error="!!error"
    :hint="error || hint"
    :label="label"
  >
    <div
      class="flex w-[var(--settings-control-width,24rem)] max-w-full min-w-0 flex-wrap items-center gap-2"
    >
      <div
        ref="controlContainer"
        class="w-full min-w-0 flex-1"
        :class="$slots.default ? 'min-w-[min(100%,10rem)]' : undefined"
        @beforeinput="beforeInput"
      >
        <t-input
          :model-value="value"
          :align="align"
          :disabled="disabled"
          :placeholder="placeholder"
          :status="error ? 'error' : 'default'"
          autocomplete="off"
          @blur="emit('blur')"
          @enter="handleEnter"
          @update:model-value="updateValue"
        >
          <template v-if="$slots.append" #suffix>
            <slot name="append" />
          </template>
        </t-input>
      </div>
      <slot />
    </div>
  </settings-row>
</template>

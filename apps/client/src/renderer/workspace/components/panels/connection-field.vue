<script setup lang="ts">
import { computed, h, ref, useId, watchPostEffect } from 'vue'

const inputPatterns = {
  address: /^[0-9a-f:.]*$/i,
  port: /^[0-9]*$/,
}

/** 带内联说明、校验消息和可选操作的连接设置字段。 */
const props = defineProps<{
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
const tips = computed(() => {
  const message = props.error || props.hint
  return message ? () => h('span', { id: detailId }, message) : undefined
})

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
  if (props.inputKind === 'port') {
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
  <t-form-item
    :for="id"
    :label="label"
    :status="error ? 'error' : 'default'"
    :tips="tips"
    class="@container min-w-0 !mb-0"
  >
    <div
      class="flex w-full min-w-0 flex-col items-start gap-2 @min-[320px]:flex-row"
    >
      <div
        ref="controlContainer"
        class="w-full min-w-0 flex-1"
        @beforeinput="beforeInput"
      >
        <t-input
          :model-value="value"
          :placeholder="placeholder"
          :status="error ? 'error' : 'default'"
          autocomplete="off"
          @blur="emit('blur')"
          @enter="handleEnter"
          @update:model-value="updateValue"
        />
      </div>
      <slot />
    </div>
  </t-form-item>
</template>

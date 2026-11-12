<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue'

import type { BindingVariable } from '@/core/binding-expression'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import {
  parseBindingVariable,
  serializeBindingVariable,
} from '@/core/binding-expression'
import { useEditorContext } from '@/designer/context/editor-context'
import { registerTextInput } from '@/designer/services/text-input'
import { i18n, trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import Icon from '../ui/icon.vue'
import { useVariableTextBindings } from './use-variable-text-bindings'
import { useVariableTextEditor } from './use-variable-text-editor'
import VariableFormatterEditor from './variable-formatter-editor.vue'

const props = defineProps<{
  ariaLabel?: string
  disabled?: boolean
  inline?: boolean
  multiline?: boolean
  placeholder?: string
  readonly?: boolean
  /** 相对模式：变量路径相对该数组路径解析（循环 / 表格行内字段） */
  relativeTo?: string
  title?: string
}>()

const emit = defineEmits<{
  blur: [event: FocusEvent]
  commit: []
  focus: [event: FocusEvent]
  leave: []
}>()

const model = defineModel<string>()
const bindings = useVariableTextBindings(() => props.relativeTo)
const store = useEditorContext().store()
const editorRef = ref<HTMLElement>()
const wrapperRef = ref<HTMLElement>()
const formatterRef = ref<HTMLElement>()
const pickerOpen = ref(false)
const editingChip = shallowRef<HTMLElement | null>(null)
const editingVariable = ref<BindingVariable | null>(null)
const anchorStyle = ref<Record<string, string>>({})
const { popupProps } = usePopupLayer({}, 'popup', () => {
  return editingChip.value !== null
})
const editable = computed(() => {
  return !props.disabled && !props.readonly
})
const editingField = computed(() => {
  const variable = editingVariable.value
  if (!variable) {
    return undefined
  }
  return bindings.resolveField(variable.path)
})
const editor = useVariableTextEditor({
  describe: bindings.describe,
  editable: () => editable.value,
  getValue: () => model.value ?? '',
  multiline: () => Boolean(props.multiline),
  root: editorRef,
  setValue(value) {
    model.value = value
  },
})
let unregisterTextInput: (() => void) | undefined

function openFormatterEditor(chip: HTMLElement): void {
  const wrapper = wrapperRef.value
  if (!wrapper || !editable.value) {
    return
  }

  const chipRect = chip.getBoundingClientRect()
  const wrapperRect = wrapper.getBoundingClientRect()
  anchorStyle.value = {
    height: `${chipRect.height}px`,
    left: `${chipRect.left - wrapperRect.left}px`,
    top: `${chipRect.top - wrapperRect.top}px`,
    width: `${chipRect.width}px`,
  }
  editingVariable.value = parseBindingVariable(
    (chip.dataset.expression ?? '').replace(/^\{\{|\}\}$/g, ''),
  )
  editingChip.value = chip
}

function closeFormatterEditor(): void {
  if (!editingChip.value) {
    return
  }

  editingChip.value = null
  editingVariable.value = null
  emit('commit')
  checkFocusOutside()
}

function checkFocusOutside(): void {
  void nextTick(() => {
    if (
      editable.value &&
      wrapperRef.value?.isConnected &&
      !pickerOpen.value &&
      !editingChip.value &&
      !wrapperRef.value?.contains(document.activeElement)
    ) {
      emit('leave')
    }
  })
}

function onOutsideClick(): void {
  if (editable.value && !pickerOpen.value) {
    emit('leave')
  }
}

function onEditorClick(event: MouseEvent): void {
  const target = event.target
  const chip =
    target instanceof Element
      ? target.closest<HTMLElement>('.variable-text__chip')
      : null
  if (!chip || !editorRef.value?.contains(chip)) {
    closeFormatterEditor()
    return
  }
  if (editingChip.value === chip) {
    closeFormatterEditor()
    return
  }
  openFormatterEditor(chip)
}

function onEditorInput(event: Event): void {
  if (!editable.value) {
    return
  }

  if (event instanceof InputEvent && event.isComposing) {
    model.value = editor.serialize()
    return
  }
  editor.commitChange()
}

function onEditorFocus(event: FocusEvent): void {
  emit('focus', event)
}

function onEditorBlur(event: FocusEvent): void {
  emit('blur', event)
  emit('commit')
}

function updateVariable(variable: BindingVariable): void {
  const chip = editingChip.value
  if (!chip) {
    return
  }

  editingVariable.value = variable
  editor.updateChip(chip, serializeBindingVariable(variable))
}

function removeVariable(): void {
  const chip = editingChip.value
  if (!chip) {
    return
  }

  editingChip.value = null
  editingVariable.value = null
  editor.removeChip(chip)
  emit('commit')
  editor.focus()
}

/** 阻止按钮抢走焦点，保留编辑器中的光标位置 */
function keepEditorFocus(event: Event): void {
  event.preventDefault()
}

function openPicker(): void {
  pickerOpen.value = true
  closeFormatterEditor()
}

function closePicker(): void {
  pickerOpen.value = false
  editor.focus()
}

function insertVariable(path: string): void {
  pickerOpen.value = false
  editor.insertText(`{{ ${path} }}`)
  emit('commit')
  void nextTick(() => {
    editor.focus()
  })
}

useKeyboardShortcuts(
  [
    { run: editor.insertLineBreak, shortcut: ['Enter', 'Shift+Enter'] },
    {
      preventDefault: false,
      run: (event) => {
        editor.removeAdjacentChip('backward', event)
      },
      shortcut: 'Backspace',
    },
    {
      preventDefault: false,
      run: (event) => {
        editor.removeAdjacentChip('forward', event)
      },
      shortcut: 'Delete',
    },
    { preventDefault: false, run: closeFormatterEditor, shortcut: 'Escape' },
  ],
  { enabled: editable, target: editorRef },
)

onClickOutside(formatterRef, closeFormatterEditor, {
  ignore: [editorRef, '.t-popup'],
})

onClickOutside(wrapperRef, onOutsideClick, {
  ignore: [formatterRef, '.t-popup'],
})

defineExpose({ focus: editor.focus, select: editor.select })

watch(() => model.value, editor.syncFromValue)
watch(
  () => [store.dataSource.list, props.relativeTo, i18n.global.locale.value],
  () => {
    editor.refreshChips()
  },
  { deep: true },
)

onMounted(() => {
  editor.syncFromValue()

  if (editorRef.value) {
    unregisterTextInput = registerTextInput({
      editable: () => editable.value,
      element: editorRef.value,
      multiline: () => Boolean(props.multiline),
      read: editor.serialize,
      write: editor.replaceText,
    })
  }
})
onBeforeUnmount(() => {
  unregisterTextInput?.()
})
</script>

<template>
  <div
    ref="wrapperRef"
    class="variable-text"
    :class="{
      'variable-text--disabled': disabled,
      'variable-text--editable': editable,
      'variable-text--inline': inline,
      'variable-text--multiline': multiline,
    }"
    @focusout="checkFocusOutside"
  >
    <div
      ref="editorRef"
      class="variable-text__editor"
      role="textbox"
      spellcheck="false"
      :contenteditable="editable"
      :aria-label="ariaLabel ?? placeholder"
      :aria-multiline="Boolean(multiline)"
      :aria-readonly="readonly"
      :aria-disabled="disabled"
      :data-empty="!model"
      :data-placeholder="placeholder"
      :title="title"
      @blur="onEditorBlur"
      @click="onEditorClick"
      @compositionend="editor.commitChange"
      @focus="onEditorFocus"
      @copy="editor.onCopy"
      @cut="editor.onCut"
      @input="onEditorInput"
      @paste="editor.onPaste"
    ></div>
    <div v-if="editable" class="variable-text__actions" @pointerdown.stop>
      <t-button
        class="variable-text__insert"
        variant="text"
        theme="primary"
        shape="square"
        size="small"
        :title="trans('designer.variableText.insertVariable')"
        :aria-label="trans('designer.variableText.insertVariable')"
        @mousedown="keepEditorFocus"
        @click="openPicker"
      >
        <icon name="link" class="h-3.5 w-3.5" />
      </t-button>
    </div>

    <t-popup
      v-bind="popupProps"
      :visible="editingChip !== null"
      trigger="click"
      placement="bottom-left"
    >
      <span
        class="variable-text__anchor"
        :style="anchorStyle"
        aria-hidden="true"
      ></span>
      <template #content>
        <div ref="formatterRef">
          <variable-formatter-editor
            v-if="editingVariable"
            :variable="editingVariable"
            :field="editingField"
            @close="closeFormatterEditor"
            @remove="removeVariable"
            @update:variable="updateVariable"
          />
        </div>
      </template>
    </t-popup>

    <binding-picker
      v-if="pickerOpen"
      :sources="store.dataSource.list"
      mode="field"
      :relative-to="relativeTo"
      :title="trans('designer.variableText.pickerTitle')"
      @apply="insertVariable"
      @close="closePicker"
    />
  </div>
</template>

<style src="./variable-text-chip.css"></style>

<style scoped>
.variable-text {
  position: relative;
  width: 100%;
  min-width: 0;
}
.variable-text__editor {
  box-sizing: border-box;
  min-height: var(--td-comp-size-m);
  padding: 4px 8px;
  border: 1px solid var(--td-border-level-2-color, var(--color-edge));
  border-radius: var(--td-radius-default);
  background: var(--td-bg-color-specialcomponent, var(--color-app));
  color: var(--color-ink);
  font-size: 12px;
  line-height: 22px;
  outline: none;
  white-space: nowrap;
  overflow: hidden;
  cursor: text;
}
.variable-text--editable .variable-text__editor {
  padding-right: 40px;
}
.variable-text--multiline .variable-text__editor {
  min-height: 72px;
  max-height: 200px;
  overflow-y: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.variable-text__editor:hover {
  border-color: var(--color-accent);
}
.variable-text__editor:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent-soft);
}
.variable-text__editor[data-empty='true']::before {
  content: attr(data-placeholder);
  color: var(--color-ink-dim);
  pointer-events: none;
}
.variable-text--disabled .variable-text__editor {
  opacity: 0.6;
  cursor: not-allowed;
}
.variable-text__editor :deep(.variable-text__chip) {
  user-select: all;
  cursor: pointer;
}
.variable-text--inline .variable-text__editor {
  flex: 0 1 auto;
  min-height: 1lh;
  max-height: 100%;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: inherit;
  box-shadow: none;
}
.variable-text--inline.variable-text--editable .variable-text__editor {
  padding-right: 40px;
}
.variable-text--inline .variable-text__editor[aria-readonly='true'] {
  overflow: hidden;
}
.variable-text__actions {
  position: absolute;
  top: 1px;
  right: 1px;
  bottom: 1px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  border-left: 1px solid var(--td-border-level-2-color, var(--color-edge));
}
.variable-text__anchor {
  position: absolute;
  pointer-events: none;
}
</style>

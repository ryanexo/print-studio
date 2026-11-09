<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'

import type { BindingVariable } from '@/core/binding-expression'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import {
  parseBindingVariable,
  resolveBindingVariableField,
  serializeBindingVariable,
} from '@/core/binding-expression'
import {
  bindingFormatterRegistry,
  isFormatterCompatible,
} from '@/core/binding-formatters'
import { useEditorContext } from '@/designer/context/editor-context'
import { i18n, trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import Icon from '../ui/icon.vue'
import { useVariableTextEditor } from './use-variable-text-editor'
import VariableFormatterEditor from './variable-formatter-editor.vue'

const props = defineProps<{
  ariaLabel?: string
  disabled?: boolean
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
}>()

const model = defineModel<string>()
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
  return resolveBindingVariableField(
    variable.path,
    store.dataSource.list,
    props.relativeTo,
  )
})
const editor = useVariableTextEditor({
  describe: describeVariable,
  getValue: () => model.value ?? '',
  multiline: () => Boolean(props.multiline),
  root: editorRef,
  setValue(value) {
    model.value = value
  },
})

function describeVariable(variable: BindingVariable) {
  const field = resolveBindingVariableField(
    variable.path,
    store.dataSource.list,
    props.relativeTo,
  )
  const formatter = variable.formatter
    ? bindingFormatterRegistry.get(variable.formatter)
    : undefined
  const labels = [field?.label ?? variable.path]
  if (variable.formatter) {
    labels.push(formatter?.label() ?? variable.formatter)
  }

  const isInvalid =
    !field ||
    Boolean(
      variable.formatter &&
      !isFormatterCompatible(variable.formatter, field.type),
    )

  return {
    invalid: isInvalid,
    label: labels.join(' · '),
    title: serializeBindingVariable(variable),
  }
}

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
  closeFormatterEditor()
  pickerOpen.value = true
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

watch(() => model.value, editor.syncFromValue)
watch(
  () => [store.dataSource.list, props.relativeTo, i18n.global.locale.value],
  () => {
    editor.refreshChips()
  },
  { deep: true },
)

onMounted(editor.syncFromValue)
</script>

<template>
  <div
    ref="wrapperRef"
    class="variable-text"
    :class="{
      'variable-text--disabled': disabled,
      'variable-text--multiline': multiline,
    }"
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
    <t-button
      v-if="editable"
      class="variable-text__insert"
      variant="text"
      shape="square"
      size="small"
      :title="trans('designer.variableText.insertVariable')"
      :aria-label="trans('designer.variableText.insertVariable')"
      @mousedown="keepEditorFocus"
      @click="openPicker"
    >
      <icon name="link" class="h-3.5 w-3.5" />
    </t-button>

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
      @close="pickerOpen = false"
    />
  </div>
</template>

<style scoped>
.variable-text {
  position: relative;
  width: 100%;
  min-width: 0;
}
.variable-text__editor {
  box-sizing: border-box;
  min-height: var(--td-comp-size-m);
  padding: 4px 28px 4px 8px;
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
  display: inline-block;
  max-width: 100%;
  margin: 0 1px;
  padding: 0 6px;
  border: 1px solid var(--color-accent);
  border-radius: 3px;
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-size: 11px;
  line-height: 18px;
  vertical-align: baseline;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: all;
  cursor: pointer;
}
.variable-text__editor :deep(.variable-text__chip--invalid) {
  border-color: var(--color-danger);
  background: transparent;
  color: var(--color-danger);
}
.variable-text__insert {
  position: absolute;
  top: 2px;
  right: 2px;
}
.variable-text__anchor {
  position: absolute;
  pointer-events: none;
}
</style>

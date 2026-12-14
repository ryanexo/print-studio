<script setup lang="ts">
import type { PopupInstanceFunctions } from 'tdesign-vue-next'
import type { CSSProperties } from 'vue'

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

import type { KeyboardShortcut } from '../../../composables/use-keyboard-shortcuts'
import type { BindingVariable } from '../../../core/binding-expression'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import {
  parseBindingVariable,
  serializeBindingVariable,
} from '../../../core/binding-expression'
import { i18n, trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { registerTextInput } from '../../services/text-input'
import BindingPicker from '../binding/binding-picker.vue'
import FormBlockAction from '../ui/form-block-action.vue'
import Icon from '../ui/icon.vue'
import { useVariableTextBindings } from './use-variable-text-bindings'
import { useVariableTextEditor } from './use-variable-text-editor'
import VariableFormatterEditor from './variable-formatter-editor.vue'

defineOptions({ inheritAttrs: false })

const bem = useClassPrefix()

const props = defineProps<{
  actionsStyle?: CSSProperties
  ariaLabel?: string
  /** 匹配单行表单控件高度；多行内容在输入区内滚动。 */
  compact?: boolean
  disabled?: boolean
  elementId?: string
  inline?: boolean
  /** 将插入变量按钮放在当前表单卡片标题栏。 */
  insertInHeading?: boolean
  multiline?: boolean
  placeholder?: string
  readonly?: boolean
  /** 相对模式：变量路径相对该数组路径解析（循环 / 表格行内字段） */
  relativeTo?: string
  /** 局部编辑器快捷键，优先于文本输入的默认键位。 */
  shortcuts?: KeyboardShortcut[]
  title?: string
}>()

const emit = defineEmits<{
  blur: [event: FocusEvent]
  commit: []
  focus: [event: FocusEvent]
  leave: []
}>()

const model = defineModel<string>()
const bindings = useVariableTextBindings(
  () => props.relativeTo,
  () => props.elementId,
)
const store = useEditorContext().store()
const editorRef = ref<HTMLElement>()
const wrapperRef = ref<HTMLElement>()
const formatterRef = ref<HTMLElement>()
const formatterPopupRef = ref<PopupInstanceFunctions>()
const pickerOpen = ref(false)
const editingChip = shallowRef<HTMLElement | null>(null)
const editingVariable = ref<BindingVariable | null>(null)
const anchorStyle = ref<Record<string, string>>({})
const formatterPopupOptions = {
  popperOptions: {
    modifiers: [
      { name: 'flip', options: { padding: 12 } },
      {
        name: 'preventOverflow',
        options: { altAxis: true, padding: 12, tether: false },
      },
    ],
  },
}
const { popupProps } = usePopupLayer(formatterPopupOptions, 'popup', () => {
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

function positionFormatterEditor(): void {
  const chip = editingChip.value
  const root = editorRef.value
  if (!chip || !root?.contains(chip)) {
    return
  }

  const relativeToEditor = chip.offsetParent === root
  const left = chip.offsetLeft + (relativeToEditor ? root.offsetLeft : 0)
  const top = chip.offsetTop + (relativeToEditor ? root.offsetTop : 0)
  anchorStyle.value = {
    height: `${chip.offsetHeight}px`,
    left: `${left - root.scrollLeft}px`,
    top: `${top - root.scrollTop}px`,
    width: `${chip.offsetWidth}px`,
  }
  void nextTick(() => {
    formatterPopupRef.value?.update?.()
  })
}

function syncEditorValue(): void {
  editor.syncFromValue()
  if (editingChip.value && !editorRef.value?.contains(editingChip.value)) {
    editingChip.value = null
    editingVariable.value = null
  }
}

function openFormatterEditor(chip: HTMLElement): void {
  if (!editable.value) {
    return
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
      ? target.closest<HTMLElement>('[data-expression]')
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

function onEditorFocus(event: FocusEvent): void {
  emit('focus', event)
}

function onWrapperPointerDown(event: PointerEvent): void {
  if (!props.inline || !editable.value || event.button !== 0) {
    return
  }

  event.preventDefault()
  editor.focus()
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

/** 插入按钮独立处理指针事件。 */
function stopInsertPointer(event: unknown): void {
  if (event instanceof Event) {
    event.stopPropagation()
  }
}

/** 阻止按钮抢走焦点，保留编辑器中的光标位置。 */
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
  () => [
    ...(props.shortcuts ?? []),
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
  ignore: [editorRef, '[data-td-popup]'],
})

onClickOutside(wrapperRef, onOutsideClick, {
  ignore: [formatterRef, '[data-td-popup]'],
})

defineExpose({
  focus: editor.focus,
  focusEnd: editor.focusEnd,
  select: editor.select,
})

watch(() => model.value, syncEditorValue)
watch(
  [editingChip, editingVariable, () => editingChip.value && store.view.zoom],
  positionFormatterEditor,
  { flush: 'post' },
)
watch(
  () => [
    store.dataSource.list,
    props.relativeTo,
    bindings.collection.value,
    i18n.global.locale.value,
  ],
  () => {
    editor.refreshChips()
    positionFormatterEditor()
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
    v-bind="$attrs"
    ref="wrapperRef"
    data-component="variable-text"
    :data-compact="compact"
    :data-disabled="disabled"
    :data-editable="editable"
    :data-inline="inline"
    :data-insert-in-heading="insertInHeading"
    :data-multiline="multiline"
    class="relative w-full min-w-0 rounded-[var(--td-radius-default)] [border:1px_solid_var(--td-border-level-2-color,_var(--color-edge))] [background:var(--td-bg-color-specialcomponent,_var(--color-app))] hover:[border-color:var(--color-accent)]"
    :class="[
      bem('variable-text'),
      {
        [bem('variable-text--disabled')]: disabled,
        [bem('variable-text--editable')]: editable,
        [bem('variable-text--inline')]: inline,
        [bem('variable-text--multiline')]: multiline,
      },
    ]"
    @focusout="checkFocusOutside"
    @pointerdown.self="onWrapperPointerDown"
  >
    <div
      ref="editorRef"
      data-component="variable-text__editor"
      class="box-border cursor-text overflow-hidden border-0 bg-transparent px-(--td-comp-paddingLR-m) text-xs text-ink outline-none min-h-[calc(var(--td-comp-size-m)-2px)]"
      :class="[
        bem('variable-text__editor'),
        multiline ? 'overflow-y-auto whitespace-pre-wrap' : 'whitespace-nowrap',
        multiline && !inline && 'wrap-anywhere',
      ]"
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
      @input="editor.onInput"
      @paste="editor.onPaste"
      @scroll.passive="positionFormatterEditor"
    ></div>
    <component
      :is="insertInHeading ? FormBlockAction : 'div'"
      v-if="editable"
      v-bind="
        insertInHeading
          ? {}
          : {
              'data-component': 'variable-text__actions',
              class: [
                bem('variable-text__actions'),
                'absolute flex items-center justify-center',
              ],
              style: actionsStyle,
            }
      "
    >
      <t-button
        data-test-part="variable-text__insert"
        :class="bem('variable-text__insert')"
        :variant="insertInHeading ? 'outline' : 'text'"
        theme="primary"
        :shape="insertInHeading ? 'rectangle' : 'square'"
        size="small"
        :title="trans('designer.variableText.insertVariable')"
        :aria-label="trans('designer.variableText.insertVariable')"
        @pointerdown="stopInsertPointer"
        @mousedown="keepEditorFocus"
        @click="openPicker"
      >
        <template #icon><icon name="link" class="h-3.5 w-3.5" /></template>
        <template v-if="insertInHeading" #default>
          {{ trans('designer.variableText.insertVariable') }}
        </template>
      </t-button>
    </component>

    <t-popup
      ref="formatterPopupRef"
      v-bind="popupProps"
      :visible="editingChip !== null"
      trigger="click"
      placement="bottom-left"
    >
      <span
        class="absolute pointer-events-none"
        :class="bem('variable-text__anchor')"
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
[data-component='variable-text'] {
  --variable-text-line-height: var(--td-comp-size-s);
  --variable-text-padding-block: var(--spacing);
  --variable-text-action-size: calc(
    var(--variable-text-line-height) + 2 * var(--variable-text-padding-block)
  );
}
[data-component='variable-text'][data-multiline='true']:not(
    [data-compact='true']
  ) {
  --variable-text-action-size: var(--td-comp-size-xl);
}
[data-component='variable-text'][data-compact='true']:not(
    [data-multiline='true']
  ) {
  --variable-text-line-height: calc(var(--td-comp-size-m) - 2px);
  --variable-text-padding-block: 0px;
}
[data-component='variable-text__editor'] {
  padding-block: var(--variable-text-padding-block);
  line-height: var(--variable-text-line-height);
}
[data-component='variable-text'][data-editable='true']:not(
    [data-inline='true'],
    [data-insert-in-heading='true']
  )
  [data-component='variable-text__editor'] {
  width: calc(100% - var(--variable-text-action-size));
}
[data-component='variable-text'][data-compact='true'][data-multiline='true']:not(
    [data-inline='true'],
    [data-insert-in-heading='true']
  ) {
  --variable-text-line-height: var(--td-line-height-body-medium);
  --variable-text-action-size: calc(var(--td-comp-size-m) - 2px);
  --variable-text-padding-block: max(
    0px,
    calc(
      (var(--variable-text-action-size) - var(--variable-text-line-height)) / 2
    )
  );
}
[data-component='variable-text'][data-compact='true'][data-multiline='true']:not(
    [data-inline='true'],
    [data-insert-in-heading='true']
  )
  [data-component='variable-text__editor'] {
  block-size: var(--variable-text-action-size);
}
[data-component='variable-text'][data-multiline='true']:not(
    [data-inline='true'],
    [data-compact='true']
  )
  [data-component='variable-text__editor'] {
  min-height: 72px;
  max-height: 200px;
}

[data-component='variable-text'][data-insert-in-heading='true'][data-multiline='true']
  [data-component='variable-text__editor'] {
  min-height: 44px;
  max-height: 120px;
}
[data-component='variable-text']:focus-within {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent-soft);
}
[data-component='variable-text__editor'][data-empty='true']::before {
  content: attr(data-placeholder);
  color: var(--color-ink-dim);
  pointer-events: none;
}
[data-component='variable-text'][data-disabled='true']
  [data-component='variable-text__editor'] {
  opacity: 0.6;
  cursor: not-allowed;
}
[data-component='variable-text__editor']
  :deep([data-component='variable-text__chip']) {
  user-select: all;
  cursor: pointer;
}

[data-component='variable-text__actions'] {
  inset-block-start: 0;
  inset-inline-end: 0;
  inline-size: var(--variable-text-action-size);
  block-size: var(--variable-text-action-size);
}
[data-component='variable-text']:not([data-inline='true'])
  [data-component='variable-text__actions'] {
  inset-block: 0;
  margin-block: auto;
}
[data-component='variable-text']:not(
    [data-multiline='true'],
    [data-inline='true']
  )
  [data-component='variable-text__actions']::after {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  border-inline-start: 1px solid
    var(--td-border-level-2-color, var(--color-edge));
  pointer-events: none;
  content: '';
}
[data-component='variable-text__actions'] > .t-button {
  width: 100%;
  height: 100%;
}
</style>

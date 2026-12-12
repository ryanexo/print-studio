<script setup lang="ts">
import { isEqual } from 'es-toolkit'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'

import type { SFormValues } from '../../../components/s-form'
import type {
  ElementNode,
  InspectorField,
  InspectorTextSelection,
} from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  expressionBinding,
  ignoresEmptyInspectorValue,
  readInspectorValue,
  usesVariableText,
} from '../../../core/inspector'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import BindingPicker from '../binding/binding-picker.vue'
import DesignerFieldGroup from '../forms/designer-field-group.vue'
import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'
import { createInspectorSchema } from '../forms/inspector-schema'
import { useInspectorValidation } from '../forms/use-inspector-validation'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'

const bem = useClassPrefix()

const props = defineProps<{
  compact?: boolean
  field: InspectorField
  hideStaticHelp?: boolean
  node: ElementNode
  nodes?: ElementNode[]
  stacked?: boolean
}>()

const emit = defineEmits<{
  commit: []
}>()

const inspectorFormProps = { labelWidth: 0 }
const ctx = useEditorContext()
const store = ctx.store()
const pickerOpen = ref(false)
const restoredBindingPath = ref<string>()
const textInput = shallowRef<HTMLInputElement | HTMLTextAreaElement>()
const textSelection = ref<InspectorTextSelection>()
const changeNotice = ref('')
const noticeRevision = ref(0)
const targetNodes = computed(() => props.nodes ?? [props.node])
const isBatch = computed(() => targetNodes.value.length > 1)
const validation = useInspectorValidation(
  () => props.field,
  () => targetNodes.value,
)
const mixed = computed(() => {
  const value = readInspectorValue(props.node, props.field)
  return targetNodes.value.some((node) => {
    return !isEqual(readInspectorValue(node, props.field), value)
  })
})
const feedback = computed(() => {
  return props.field.feedback?.(props.node)
})

const fieldVisible = computed(() => {
  return targetNodes.value.every((node) => {
    return props.field.showIf?.(node.props) ?? true
  })
})

const stacked = computed(() => {
  return (
    Boolean(props.field.presentation) ||
    props.stacked ||
    (props.field.stacked ?? props.field.type === 'textarea')
  )
})

const presentationProps = computed(() => {
  if (props.field.presentation) {
    return {
      variant:
        props.field.presentation === 'inset'
          ? ('inset' as const)
          : ('plain' as const),
    }
  }
  return { stacked: stacked.value }
})

const binding = computed(() => {
  if (isBatch.value || usesVariableText(props.field)) {
    return undefined
  }

  if (!props.field.binding && !props.field.bindable) {
    return undefined
  }
  return {
    appendable: false,
    ...expressionBinding,
    ...props.field.binding,
    readPaths: props.field.binding?.read
      ? props.field.binding.readPaths
      : (props.field.binding?.readPaths ?? expressionBinding.readPaths),
  }
})

const isBound = computed(() => {
  return binding.value?.isBound(props.node, props.field) ?? false
})

const currentBindingPath = computed(() => {
  return binding.value?.read(props.node, props.field) ?? ''
})

const bindingHint = computed(() => {
  const strategy = binding.value
  const paths = strategy?.readPaths?.(props.node, props.field) ?? [
    currentBindingPath.value,
  ]
  return paths
    .map((path) => {
      return strategy?.formatHint?.(path) ?? path
    })
    .join('、')
})

const boundValue = computed<unknown>({
  get() {
    return mixed.value ? undefined : readInspectorValue(props.node, props.field)
  },
  set(value) {
    if (isBatch.value && ignoresEmptyInspectorValue(props.field, value)) {
      return
    }
    const edits = validation.prepare(value)
    if (!edits) {
      return
    }
    for (const { node, patch } of edits) {
      if (props.field.value) {
        store.element.update(node.id, patch, { transient: true })
      } else if (patch.props) {
        store.element.updateProps(node.id, patch.props, { transient: true })
      }
    }
  },
})

const contentFieldValue = computed(() => {
  return typeof boundValue.value === 'string' ? boundValue.value : ''
})

const fieldValues = computed<SFormValues>({
  get() {
    return { value: boundValue.value }
  },
  set(values) {
    boundValue.value = values.value
  },
})

const schema = computed(() => {
  const field = props.field
  const control =
    props.compact && field.type === 'boolean'
      ? {
          ...field,
          controlProps: { ...field.controlProps, label: field.label },
        }
      : field
  return createInspectorSchema(control, commit, props.node, ctx.elements, {
    error: validation.error.value,
    mixed: mixed.value,
    nodes: targetNodes.value,
    onNumberInput: validation.readNumberInput,
    status: feedback.value?.error ? 'error' : undefined,
  })
})

function setPickerOpen(visible: boolean): void {
  if (visible && textInput.value) {
    captureTextSelection({ target: textInput.value })
  }
  pickerOpen.value = visible
}

function captureTextSelection(event: { target: EventTarget | null }): void {
  const target = event.target
  if (
    !(
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) ||
    target.selectionStart === null ||
    target.selectionEnd === null
  ) {
    return
  }
  textInput.value = target
  textSelection.value = {
    end: target.selectionEnd,
    start: target.selectionStart,
  }
}

function applyBinding(
  path: string,
  mode: 'append' | 'replace' = 'replace',
): void {
  const strategy = binding.value
  if (!strategy) {
    return
  }
  setPickerOpen(false)
  const bindingMode = strategy.appendable ? mode : 'replace'
  const previousLength = contentFieldValue.value.length
  const selection = textSelection.value
  store.element.update(
    props.node.id,
    strategy.write(props.node, props.field, path, bindingMode, selection),
    { transient: true },
  )
  commit()
  if (bindingMode === 'append' && textInput.value) {
    const position =
      (selection?.end ?? previousLength) +
      contentFieldValue.value.length -
      previousLength
    void nextTick(() => {
      textInput.value?.focus()
      textInput.value?.setSelectionRange(position, position)
      if (textInput.value) {
        captureTextSelection({ target: textInput.value })
      }
    })
  }
}

function commit(): void {
  validation.finish()
  emit('commit')
}

useRestoredUiState('binding', (state) => {
  const matches =
    state?.nodeId === props.node.id &&
    state.field === props.field.key &&
    store.ui.activeDialog.name === 'element'
  restoredBindingPath.value = matches ? state.path : undefined
  pickerOpen.value = matches
})

watch(
  () => {
    return { field: props.field, id: props.node.id, props: props.node.props }
  },
  (current, previous) => {
    if (current.id !== previous.id || current.field !== previous.field) {
      changeNotice.value = ''
      textInput.value = undefined
      textSelection.value = undefined
      return
    }
    const previousNode = {
      ...props.node,
      props: previous.props,
    }
    const changeFeedback = props.field.feedback?.(props.node, previousNode)
    if (changeFeedback?.info) {
      changeNotice.value = changeFeedback.info
      noticeRevision.value += 1
    } else if (
      changeFeedback?.error ||
      readInspectorValue(previousNode, props.field) !== boundValue.value
    ) {
      changeNotice.value = ''
    }
  },
)
</script>

<template>
  <component
    :is="field.presentation ? DesignerFieldGroup : DesignerField"
    v-if="fieldVisible"
    :data-inspector-key="field.key"
    :label="compact && field.type === 'boolean' ? undefined : field.label"
    :help="feedback?.help ?? (hideStaticHelp ? undefined : field.help)"
    v-bind="presentationProps"
  >
    <div
      v-if="binding && stacked"
      data-component="inspector-field__binding"
      class="flex flex-wrap items-center [gap:6px_12px] mb-2"
      :class="bem('inspector-field__binding')"
    >
      <t-button
        variant="outline"
        theme="primary"
        :title="trans('designer.inspectorField.bindFieldTitle')"
        @click="setPickerOpen(true)"
      >
        <template #icon>
          <icon name="link" class="h-3.5 w-3.5" />
        </template>
        {{ trans('designer.inspectorField.bindFieldTitle') }}
      </t-button>
    </div>
    <div
      data-component="inspector-field__input"
      class="relative"
      :class="bem('inspector-field__input')"
      @focusout="captureTextSelection"
      @select="captureTextSelection"
    >
      <designer-form
        :key="validation.revision.value"
        v-model="fieldValues"
        :schema="schema"
        :form-props="inspectorFormProps"
      />
      <span
        v-if="changeNotice"
        :key="noticeRevision"
        data-component="inspector-field__highlight"
        class="absolute pointer-events-none rounded-[var(--td-radius-default)] [inset:0]"
        :class="bem('inspector-field__highlight')"
        aria-hidden="true"
      ></span>
    </div>
    <template v-if="binding && !stacked" #actions>
      <t-button
        variant="text"
        shape="square"
        :theme="isBound ? 'primary' : 'default'"
        :aria-label="trans('designer.inspectorField.bindFieldTitle')"
        :title="
          isBound
            ? trans('designer.inspectorField.boundFieldTitle', {
                bindingPath: currentBindingPath,
              })
            : trans('designer.inspectorField.bindFieldTitle')
        "
        @click="setPickerOpen(true)"
      >
        <icon name="link" class="h-3.5 w-3.5" />
      </t-button>
    </template>
  </component>

  <div
    v-if="
      fieldVisible &&
      (changeNotice || feedback?.error || (isBound && currentBindingPath))
    "
    data-test-part="inspector-field__hints"
    class="flex flex-col gap-1 min-w-0 mb-2"
    :class="bem('inspector-field__hints')"
  >
    <hint-text
      v-if="changeNotice && !feedback?.error && !validation.error.value"
      role="status"
      variant="accent"
      :text="changeNotice"
    />
    <hint-text
      v-if="feedback?.error && !validation.error.value"
      role="alert"
      variant="danger"
      :text="feedback.error"
    />
    <hint-text
      v-if="isBound && currentBindingPath"
      variant="accent"
      :text="
        stacked
          ? bindingHint
          : trans('designer.inspectorField.bindingHint', {
              bindingPath: bindingHint,
            })
      "
    />
  </div>

  <binding-picker
    v-if="pickerOpen && binding"
    :sources="store.dataSource.list"
    :mode="binding.mode ?? 'field'"
    :initial-path="restoredBindingPath ?? currentBindingPath"
    :title="
      trans('designer.inspectorField.bindingPickerTitle', {
        fieldLabel: field.label,
      })
    "
    :appendable="binding.appendable"
    :current-content="contentFieldValue"
    @apply="applyBinding"
    @close="setPickerOpen(false)"
  />
</template>

<style scoped>
[data-component='inspector-field__input'] :deep(.t-form__item) {
  margin-bottom: 0;
}
[data-component='inspector-field__highlight'] {
  animation: inspector-field-highlight 700ms ease-out 1;
}
@keyframes inspector-field-highlight {
  0%,
  100% {
    box-shadow: 0 0 0 0 transparent;
    background: transparent;
  }
  35% {
    box-shadow: 0 0 0 2px var(--color-accent);
    background: var(--color-accent-soft);
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-component='inspector-field__highlight'] {
    animation: none;
  }
}

[data-component='inspector-field__binding'] > .t-button {
  flex-shrink: 0;
}
</style>

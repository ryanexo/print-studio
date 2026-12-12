<script setup lang="ts">
import { isEqual } from 'es-toolkit'
import { computed, onBeforeUnmount } from 'vue'

import type { SFormValues } from '../../../components/s-form'
import type { ElementNode, InspectorField } from '../../../core/types'

import PopupLayerTooltip from '../../../components/popup-layer/popup-layer-tooltip.vue'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  ignoresEmptyInspectorValue,
  readInspectorValue,
  writePropsPatch,
} from '../../../core/inspector'
import { useEditorContext } from '../../context/editor-context'
import { vControlAttributes } from '../forms/control-attributes'
import DesignerForm from '../forms/designer-form.vue'
import { createInspectorSchema } from '../forms/inspector-schema'
import { useInspectorValidation } from '../forms/use-inspector-validation'

const bem = useClassPrefix()
const props = defineProps<{
  defaults: boolean
  field: InspectorField
  node: ElementNode
  nodes: ElementNode[]
}>()
const ctx = useEditorContext()
const store = ctx.store()
const formProps = { labelWidth: 0 }
let hasPendingChanges = false
const validation = useInspectorValidation(
  () => props.field,
  () => (props.defaults ? [props.node] : props.nodes),
  () => {
    return props.defaults
      ? `defaults:${props.node.type}`
      : JSON.stringify(props.nodes.map(({ id }) => id))
  },
)
const disabled = computed(() => {
  return [props.node, ...props.nodes].some((node) => {
    return node.locked || props.field.disabledIf?.(node.props)
  })
})
const mixed = computed(() => {
  return props.nodes.some((node) => {
    return !isEqual(
      readInspectorValue(node, props.field),
      readInspectorValue(props.node, props.field),
    )
  })
})
const values = computed<SFormValues>({
  get() {
    return {
      value: mixed.value
        ? undefined
        : readInspectorValue(props.node, props.field),
    }
  },
  set(value) {
    if (
      disabled.value ||
      ignoresEmptyInspectorValue(props.field, value.value)
    ) {
      return
    }
    const edits = validation.prepare(value.value)
    if (!edits?.length) {
      return
    }
    if (props.defaults) {
      store.element.updateToolProps(
        props.node.type,
        edits[0].patch.props ??
          writePropsPatch(props.node.props, props.field.key, value.value),
      )
      return
    }
    hasPendingChanges = true
    for (const { node, patch } of edits) {
      if (props.field.value) {
        store.element.update(node.id, patch, { transient: true })
      } else if (patch.props) {
        store.element.updateProps(node.id, patch.props, { transient: true })
      }
    }
  },
})
const tooltipLabel = computed(() => {
  const field = props.field
  return (
    field.type === 'select' &&
    field.toolLabel === 'tooltip' &&
    Boolean(
      field.options?.some((option) => option.value === values.value.value),
    )
  )
})
const schema = computed(() => {
  const field =
    props.field.type === 'image'
      ? {
          ...props.field,
          controlProps: { ...props.field.controlProps, compact: true },
        }
      : props.field
  return createInspectorSchema(field, commit, props.node, ctx.elements, {
    error: validation.error.value,
    mixed: mixed.value,
    nodes: props.nodes,
    onNumberInput: validation.readNumberInput,
  }).map((item) => {
    return Object.assign({}, item, {
      props: {
        ...item.props,
        'aria-label':
          props.field.type === 'select' ? undefined : props.field.label,
        disabled:
          disabled.value ||
          (item.props && 'disabled' in item.props
            ? item.props.disabled
            : false),
      },
    })
  })
})

function commit(): void {
  validation.finish()
  if (hasPendingChanges) {
    store.history.commit()
    hasPendingChanges = false
  }
}

onBeforeUnmount(commit)
</script>

<template>
  <div
    data-component="tool-option-field"
    :data-type="field.type"
    :data-has-presets="Boolean(field.numberPresets?.length)"
    :data-disabled="disabled"
    class="flex shrink-0 items-center gap-2"
    :class="[
      bem('tool-option-field'),
      {
        [bem('tool-option-field--image')]: field.type === 'image',
        [bem('tool-option-field--disabled')]: disabled,
      },
    ]"
    :data-tool-option="field.key"
    :inert="disabled"
  >
    <span
      v-if="field.toolLabel !== 'hidden' && !tooltipLabel"
      class="text-compact text-ink-dim"
      :class="bem('tool-option-field__label')"
    >
      {{ field.label }}
    </span>
    <popup-layer-tooltip
      :content="field.label"
      :disabled="!tooltipLabel || disabled"
    >
      <designer-form
        :key="validation.revision.value"
        v-model="values"
        v-control-attributes="
          field.type === 'select' ? { 'aria-label': field.label } : {}
        "
        data-part="tool-option-field__control"
        :class="bem('tool-option-field__control')"
        :schema="schema"
        :form-props="formProps"
      />
    </popup-layer-tooltip>
  </div>
</template>

<style scoped>
[data-part='tool-option-field__control'] {
  width: 112px;
}
[data-has-presets='true'] [data-part='tool-option-field__control'] {
  width: var(--designer-control-width-compact-number);
}
[data-part='tool-option-field__control'] :deep(.t-form__item) {
  margin-bottom: 0;
}
[data-component='tool-option-field'][data-type='image']
  [data-part='tool-option-field__control'] {
  width: 320px;
}
[data-component='tool-option-field'][data-disabled='true'] {
  opacity: 0.5;
}
</style>

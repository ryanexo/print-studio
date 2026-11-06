<script setup lang="ts">
import { computed, ref } from 'vue'

import type { SFormValues } from '@/components/s-form'
import type { ElementNode, InspectorField } from '@/core/types'

import {
  expressionBinding,
  readInspectorValue,
  writePropsPatch,
} from '@/core/inspector'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import HintText from '../../ui/hint-text.vue'
import Icon from '../../ui/icon.vue'
import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'
import { createInspectorSchema } from '../forms/inspector-schema'

const props = defineProps<{
  field: InspectorField
  node: ElementNode
}>()

const emit = defineEmits<{
  commit: []
}>()

const inspectorFormProps = { labelWidth: 0 }
const store = useEditorContext().store()
const pickerOpen = ref(false)

const fieldVisible = computed(() => {
  return props.field.showIf?.(props.node.props) ?? true
})

const binding = computed(() => {
  if (!props.field.binding && !props.field.bindable) {
    return undefined
  }
  return { appendable: false, ...expressionBinding, ...props.field.binding }
})

const isBound = computed(() => {
  return binding.value?.isBound(props.node, props.field) ?? false
})

const currentBindingPath = computed(() => {
  return binding.value?.read(props.node, props.field) ?? ''
})

const bindingHint = computed(() => {
  return (
    binding.value?.formatHint?.(currentBindingPath.value) ??
    currentBindingPath.value
  )
})

const boundValue = computed<unknown>({
  get() {
    return readInspectorValue(props.node, props.field)
  },
  set(value) {
    if (props.field.value) {
      store.element.update(
        props.node.id,
        props.field.value.set(props.node, value),
        {
          transient: true,
        },
      )
      return
    }
    // 点路径 key（a.b）拆为首段根键补丁，updateProps 浅合并后写回嵌套层级
    store.element.updateProps(
      props.node.id,
      writePropsPatch(props.node.props, props.field.key, value),
      {
        transient: true,
      },
    )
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
  return createInspectorSchema(props.field, commit, props.node)
})

function setPickerOpen(visible: boolean): void {
  pickerOpen.value = visible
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
  store.element.update(
    props.node.id,
    strategy.write(props.node, props.field, path, bindingMode),
    { transient: true },
  )
  commit()
}

function commit(): void {
  emit('commit')
}
</script>

<template>
  <designer-field
    v-if="fieldVisible"
    :label="field.label"
    :help="field.help"
    :stacked="field.stacked"
  >
    <div v-if="binding && field.stacked" class="inspector-field__binding">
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
      <hint-text
        v-if="isBound && currentBindingPath"
        size="md"
        variant="accent"
        :text="bindingHint"
      />
    </div>
    <designer-form
      v-model="fieldValues"
      :schema="schema"
      :form-props="inspectorFormProps"
    />
    <hint-text
      v-if="!field.stacked && isBound && currentBindingPath"
      class="mt-1"
      size="md"
      variant="accent"
    >
      {{
        trans('designer.inspectorField.bindingHint', {
          bindingPath: bindingHint,
        })
      }}
    </hint-text>
    <template v-if="binding && !field.stacked" #actions>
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
  </designer-field>

  <binding-picker
    v-if="pickerOpen && binding"
    :sources="store.dataSource.list"
    :mode="binding.mode ?? 'field'"
    :initial-path="currentBindingPath"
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
.inspector-field__binding {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  margin-bottom: 8px;
}
.inspector-field__binding > .t-button {
  flex-shrink: 0;
}
.inspector-field__binding > .hint-text {
  min-width: 0;
}
</style>

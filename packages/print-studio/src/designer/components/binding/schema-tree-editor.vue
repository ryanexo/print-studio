<script setup lang="ts">
import { cloneDeep, isEqual } from 'es-toolkit'
import { computed } from 'vue'

import type { DataSourceField, SchemaFieldType } from '../../../core/types'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { hasSchemaFields } from '../../../core/data-source'
import { SCHEMA_FIELD_TYPES } from '../../../core/types'
import { trans } from '../../../locales/runtime'
import Icon from '../ui/icon.vue'

interface SchemaTreeNode {
  children?: SchemaTreeNode[]
  value: string
}

const bem = useClassPrefix()
const props = defineProps<{
  fields: DataSourceField[]
}>()

const emit = defineEmits<{
  change: []
  'update:fields': [value: DataSourceField[]]
}>()

const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const typeOptions = computed(() => {
  return SCHEMA_FIELD_TYPES.map((type) => {
    return {
      label: trans(`designer.schemaTreeEditor.${type}Type`),
      value: type,
    }
  })
})
const fieldsByPath = computed(() => {
  const fields = new Map<string, DataSourceField>()

  function collect(siblings: DataSourceField[], prefix = ''): void {
    siblings.forEach((field, index) => {
      const path = prefix ? `${prefix}.${index}` : String(index)
      fields.set(path, field)
      collect(field.children ?? [], path)
    })
  }

  collect(props.fields)
  return fields
})
const nodes = computed<SchemaTreeNode[]>((previous) => {
  const next = buildNodes(props.fields)
  // TDesign reloads tree items when data changes; text edits must retain them.
  return previous && isEqual(previous, next) ? previous : next
})

function buildNodes(fields: DataSourceField[], prefix = ''): SchemaTreeNode[] {
  return fields.map((field, index) => {
    const value = prefix ? `${prefix}.${index}` : String(index)
    return {
      children: field.children?.length
        ? buildNodes(field.children, value)
        : undefined,
      value,
    }
  })
}

function commit(fields: DataSourceField[]): void {
  emit('update:fields', fields)
  emit('change')
}

function editField(
  path: string,
  update: (
    field: DataSourceField,
    siblings: DataSourceField[],
    index: number,
  ) => void,
): void {
  const fields = cloneDeep(props.fields)
  const indices = path.split('.').map(Number)
  let siblings = fields
  for (const [depth, index] of indices.entries()) {
    const field = siblings[index]
    if (!field) {
      return
    }
    if (depth === indices.length - 1) {
      update(field, siblings, index)
    } else {
      siblings = field.children ?? []
    }
  }
  commit(fields)
}

function updateText(
  path: string,
  property: 'label' | 'name',
  value: string,
): void {
  editField(path, (field) => {
    field[property] = value
  })
}

function changeFieldType(path: string, type: SchemaFieldType): void {
  editField(path, (field) => {
    field.type = type
    if (hasSchemaFields(type)) {
      field.children ??= [{ name: 'name', type: 'string' }]
    } else {
      delete field.children
    }
  })
}

function appendField(fields: DataSourceField[]): void {
  let suffix = fields.length + 1
  while (fields.some((field) => field.name === `field${suffix}`)) {
    suffix += 1
  }
  fields.push({ name: `field${suffix}`, type: 'string' })
}

function addChildField(path: string): void {
  editField(path, (field) => {
    field.children ??= []
    appendField(field.children)
  })
}

function removeField(path: string): void {
  editField(path, (_field, siblings, index) => {
    siblings.splice(index, 1)
  })
}

function addNewField(): void {
  const fields = cloneDeep(props.fields)
  appendField(fields)
  commit(fields)
}
</script>

<template>
  <div
    data-component="schema-tree-editor"
    class="flex min-w-0 flex-col gap-2"
    :class="bem('schema-tree-editor')"
  >
    <div class="overflow-x-auto" :class="bem('schema-tree-editor__scroll')">
      <t-tree
        :data="nodes"
        :expand-on-click-node="false"
        :transition="false"
        expand-all
        line
      >
        <template #label="{ node }">
          <div
            class="grid items-center gap-2 py-2 [grid-template-columns:minmax(100px,_1fr)_minmax(90px,_1fr)_90px]"
            :class="bem('schema-tree-editor__node')"
            @click.stop
          >
            <t-input
              :model-value="fieldsByPath.get(String(node.value))?.name"
              :aria-label="
                trans('designer.schemaTreeEditor.fieldNamePlaceholder')
              "
              :placeholder="
                trans('designer.schemaTreeEditor.fieldNamePlaceholder')
              "
              :spellcheck="false"
              @change="
                (value: string) => updateText(String(node.value), 'name', value)
              "
            />
            <t-input
              :model-value="fieldsByPath.get(String(node.value))?.label"
              :aria-label="
                trans('designer.schemaTreeEditor.displayNamePlaceholder')
              "
              :placeholder="
                trans('designer.schemaTreeEditor.displayNamePlaceholder')
              "
              @change="
                (value: string) =>
                  updateText(String(node.value), 'label', value)
              "
            />
            <t-select
              :model-value="fieldsByPath.get(String(node.value))?.type"
              :aria-label="trans('designer.schemaTreeEditor.fieldTypeTitle')"
              :popup-props="popupProps"
              :options="typeOptions"
              @popup-visible-change="onVisibleChange"
              @change="
                (value: unknown) =>
                  changeFieldType(String(node.value), value as SchemaFieldType)
              "
            />
          </div>
        </template>
        <template #operations="{ node }">
          <div
            class="flex items-center justify-end w-16 ml-2"
            :class="bem('schema-tree-editor__actions')"
            @click.stop
          >
            <t-button
              v-if="
                fieldsByPath.get(String(node.value))?.type === 'object' ||
                fieldsByPath.get(String(node.value))?.type === 'array'
              "
              variant="text"
              shape="square"
              :title="
                trans(
                  fieldsByPath.get(String(node.value))?.type === 'array'
                    ? 'designer.schemaTreeEditor.addItemFieldTitle'
                    : 'designer.schemaTreeEditor.addChildFieldTitle',
                )
              "
              :aria-label="
                trans(
                  fieldsByPath.get(String(node.value))?.type === 'array'
                    ? 'designer.schemaTreeEditor.addItemFieldTitle'
                    : 'designer.schemaTreeEditor.addChildFieldTitle',
                )
              "
              @click="addChildField(String(node.value))"
            >
              <icon name="plus" class="h-3.5 w-3.5" />
            </t-button>
            <t-button
              variant="text"
              theme="danger"
              shape="square"
              :title="trans('designer.schemaTreeEditor.deleteFieldTitle')"
              :aria-label="trans('designer.schemaTreeEditor.deleteFieldTitle')"
              @click="removeField(String(node.value))"
            >
              <icon name="trash" class="h-3.5 w-3.5" />
            </t-button>
          </div>
        </template>
      </t-tree>
    </div>
    <t-button variant="outline" block @click="addNewField">
      <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
      {{ trans('designer.schemaTreeEditor.addFieldButton') }}
    </t-button>
  </div>
</template>

<style scoped>
[data-component='schema-tree-editor'] :deep(.t-tree__label) {
  flex: 1;
  min-width: 0;
}
[data-component='schema-tree-editor'] :deep(.t-tree__item) {
  height: auto;
  min-height: 36px;
}
</style>

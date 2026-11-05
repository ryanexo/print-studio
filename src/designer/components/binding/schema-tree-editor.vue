<script setup lang="ts">
import { cloneDeep } from 'es-toolkit'
import { computed } from 'vue'

import type { DataSourceField, SchemaFieldType } from '@/core/types'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import Icon from '@/designer/ui/icon.vue'
import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'

const props = defineProps<{
  depth?: number
  /** 只读输入，编辑副本经 update:fields 提交 */
  fields: DataSourceField[]
}>()

const emit = defineEmits<{
  change: []
  'update:fields': [value: DataSourceField[]]
}>()

const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const depth = props.depth ?? 0
const typeOptions = computed(function () {
  return ['string', 'number', 'boolean', 'date', 'object', 'array'].map(
    function (type) {
      return {
        label: trans(`designer.schemaTreeEditor.${type}Type`),
        value: type,
      }
    },
  )
})
const fields = computed(function () {
  return cloneDeep(props.fields)
})

function commit(): void {
  emit('update:fields', fields.value)
  emit('change')
}

function addField(): void {
  fields.value.push({ name: `field${fields.value.length + 1}`, type: 'string' })
}

function remove(index: number): void {
  fields.value.splice(index, 1)
}

function addChild(field: DataSourceField): void {
  if (!field.children) {
    field.children = []
  }
  field.children.push({
    name: `field${field.children.length + 1}`,
    type: 'string',
  })
}

/** 切为 object / array 时补 children；切走时清掉，避免残留非法结构 */
function onTypeChange(field: DataSourceField): void {
  const nested = field.type === 'object' || field.type === 'array'
  if (nested && !field.children) {
    field.children = [{ name: 'name', type: 'string' as SchemaFieldType }]
  }
  if (!nested && field.children) {
    delete field.children
  }
}

/** 多语句交互统一收敛为单语句处理器（内联多语句与 prettier 格式化不兼容） */
function changeFieldType(field: DataSourceField): void {
  onTypeChange(field)
  commit()
}

function addChildField(field: DataSourceField): void {
  addChild(field)
  commit()
}

function removeFieldAt(index: number): void {
  remove(index)
  commit()
}

function addNewField(): void {
  addField()
  commit()
}
</script>

<template>
  <div class="schema-tree-editor">
    <div
      v-for="(field, index) in fields"
      :key="index"
      class="schema-tree-editor__entry"
    >
      <designer-field
        :label="trans('designer.schemaTreeEditor.fieldNamePlaceholder')"
        :label-width="96"
      >
        <t-input v-model="field.name" :spellcheck="false" @blur="commit" />
        <template #actions>
          <t-button
            variant="text"
            theme="danger"
            shape="square"
            :title="trans('designer.schemaTreeEditor.deleteFieldTitle')"
            :aria-label="trans('designer.schemaTreeEditor.deleteFieldTitle')"
            @click="removeFieldAt(index)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </t-button>
        </template>
      </designer-field>
      <designer-field
        :label="trans('designer.schemaTreeEditor.displayNamePlaceholder')"
        :label-width="96"
      >
        <t-input v-model="field.label" @blur="commit" />
      </designer-field>
      <designer-field
        :label="trans('designer.schemaTreeEditor.fieldTypeTitle')"
        :label-width="96"
      >
        <t-select
          v-model="field.type"
          :popup-props="popupProps"
          :options="typeOptions"
          @popup-visible-change="onVisibleChange"
          @change="changeFieldType(field)"
        />
      </designer-field>
      <div
        v-if="field.type === 'object' || field.type === 'array'"
        class="schema-tree-editor__children"
      >
        <schema-tree-editor
          v-if="field.children?.length"
          v-model:fields="field.children"
          :depth="depth + 1"
          @change="commit"
        />
        <t-button variant="outline" @click="addChildField(field)">
          {{
            field.type === 'array'
              ? trans('designer.schemaTreeEditor.addItemFieldTitle')
              : trans('designer.schemaTreeEditor.addChildFieldTitle')
          }}
        </t-button>
      </div>
    </div>
    <t-button variant="outline" block @click="addNewField">
      {{ trans('designer.schemaTreeEditor.addFieldButton') }}
    </t-button>
  </div>
</template>

<style scoped>
.schema-tree-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.schema-tree-editor__entry {
  padding: 8px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
}
.schema-tree-editor__children {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-left: 2px solid var(--color-edge-2);
  padding-left: 8px;
}
</style>

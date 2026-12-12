<script setup lang="ts">
/** 工作区的紧凑变换表单，按坐标、尺寸与外观分行。 */
import { computed } from 'vue'

import type { ElementNode, InspectorField } from '../../../core/types'

import { findElement } from '../../../core/document-model'
import { getPageContentRect } from '../../../core/page-layout'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import InspectorFieldPanel from '../panels/inspector-field.vue'

const props = defineProps<{ fields: InspectorField[]; node: ElementNode }>()
const ctx = useEditorContext()
const store = ctx.store()
const content = computed(() => {
  const page = findElement(store.document.data, props.node.id)?.page
  return page ? getPageContentRect(page) : undefined
})
const fields = computed(() =>
  props.fields.map((field) => {
    return {
      ...field,
      stacked: true,
    }
  }),
)
const controlRows = computed(() => {
  const layout = [
    { fields: ['x', 'y'], key: 'position' },
    { fields: ['width', 'height'], key: 'size' },
    { fields: ['rotation', 'opacity'], key: 'appearance' },
  ]
  const known = new Set(layout.flatMap((row) => row.fields))
  return [
    ...layout.map((row) => {
      return {
        fields: row.fields.flatMap((key) =>
          fields.value.filter((field) => field.key === key),
        ),
        key: row.key,
      }
    }),
    ...fields.value
      .filter((field) => !known.has(field.key))
      .map((field) => {
        return { fields: [field], key: field.key }
      }),
  ]
})

function fitWidth(): void {
  if (!content.value) {
    return
  }
  const { width, x } = content.value
  store.element.update(props.node.id, { width, x })
}
</script>

<template>
  <div data-component="workspace-transform" class="flex flex-col gap-3 min-w-0">
    <div
      v-for="row in controlRows"
      :key="row.key"
      data-part="settings-field-row"
      :data-transform-row="row.key"
    >
      <div
        v-for="field in row.fields"
        :key="field.key"
        :data-field-width="field.type === 'opacity' ? 'long' : 'short'"
      >
        <inspector-field-panel
          :field="field"
          :node="node"
          @commit="store.history.commit()"
        />
      </div>
      <t-button
        v-if="row.key === 'size' && content"
        size="medium"
        variant="outline"
        :title="trans('designer.elementWorkspace.fitWidthHint')"
        @click="fitWidth"
      >
        {{
          trans('designer.elementWorkspace.fitWidth', {
            width: Number(content.width.toFixed(2)),
          })
        }}
      </t-button>
    </div>
  </div>
</template>

<style scoped>
[data-component='workspace-transform'] [data-part='settings-field-row'] {
  align-items: flex-start;
  margin-block-start: 0;
}
[data-component='workspace-transform'] [data-transform-row='size'] {
  align-items: flex-end;
}
[data-component='workspace-transform']
  :deep([data-component='designer-field']) {
  margin-block-end: 0;
}
</style>

<script setup lang="ts">
import { computed, nextTick } from 'vue'

import type { ElementNode } from '@/core/types'
import type { TableOverflow } from '@/elements/table/table-style'

import {
  cloneElement,
  createId,
  createPage,
  createTemplate,
} from '@/core/document-model'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const props = defineProps<{
  modelValue?: TableOverflow
  node: ElementNode
  onCommit?: () => void
}>()
const emit = defineEmits<{ 'update:modelValue': [value: TableOverflow] }>()
const ctx = useEditorContext()
const store = ctx.store()
const templates = computed(() =>
  store.template.list.filter((item) => !item.builtin),
)
const selected = computed(() =>
  templates.value.find((item) => item.id === props.modelValue?.templateId),
)
const templateOptions = computed(() =>
  templates.value.map((item) => {
    return { label: item.name, value: item.id }
  }),
)
const targetOptions = computed(() =>
  targets.value.map((item) => {
    return { label: item.name, value: item.id }
  }),
)
const targets = computed(
  () =>
    selected.value?.page.elements.filter(
      (item) => item.type === props.node.type,
    ) ?? [],
)

function changeTemplate(value: unknown): void {
  const template = templates.value.find((item) => item.id === value)
  update({
    elementId:
      template?.page.elements.find((item) => item.type === props.node.type)
        ?.id ?? '',
    templateId: String(value ?? ''),
  })
}

function update(patch: Partial<TableOverflow>): void {
  if (props.modelValue) {
    emit('update:modelValue', { ...props.modelValue, ...patch })
    void nextTick().then(() => {
      props.onCommit?.()
    })
  }
}

function createLayout(): void {
  const template = createTemplate(
    trans('designer.continuationLayout.defaultName'),
    {
      height: 297,
      margins: { bottom: 20, left: 15, right: 15, top: 25 },
      width: 210,
    },
  )
  const target = cloneElement(props.node)
  target.id = createId('el')
  target.x = 15
  target.y = 25
  target.width = 180
  target.rotation = 0
  target.props.heightMode = 'auto'
  target.props = {
    ...target.props,
    overflow: { ...props.modelValue, enabled: false },
    pagination: {
      crossPage: true,
      fillEmptyRows: false,
      positionMode: 'fixed',
      repeatHeader: true,
      rowsPerPage: 0,
    },
  }
  template.page = {
    ...createPage(210, 297, template.name, { margins: template.page.margins }),
    elements: [target],
    id: template.id,
  }
  ctx.commands.invoke('template.import', template)
  update({ elementId: target.id, templateId: template.id })
}

function editLayout(): void {
  if (selected.value) {
    ctx.commands.invoke('continuation.editLayout', selected.value.id)
  }
}
</script>

<template>
  <div class="continuation-layout">
    <div class="continuation-layout__fields">
      <div class="continuation-layout__field">
        <div class="continuation-layout__label-row">
          <span>{{ trans('designer.continuationLayout.layoutLabel') }}</span>
          <span v-if="selected" class="continuation-layout__size">
            {{
              trans('designer.continuationLayout.paperSize', {
                width: selected.page.width,
                height: selected.page.height,
              })
            }}
          </span>
        </div>
        <t-select
          :value="modelValue?.templateId"
          :options="templateOptions"
          :aria-label="trans('designer.continuationLayout.layoutLabel')"
          :placeholder="trans('designer.continuationLayout.selectLayout')"
          @change="changeTemplate"
        />
      </div>
      <div v-if="selected" class="continuation-layout__field">
        <span class="continuation-layout__label-row">
          {{ trans('designer.continuationLayout.targetLabel') }}
        </span>
        <t-select
          :value="modelValue?.elementId"
          :options="targetOptions"
          :aria-label="trans('designer.continuationLayout.targetLabel')"
          :placeholder="trans('designer.continuationLayout.selectTarget')"
          @change="update({ elementId: String($event) })"
        />
      </div>
    </div>
    <div class="continuation-layout__actions">
      <t-button size="small" variant="outline" @click="createLayout">
        {{ trans('designer.continuationLayout.create') }}
      </t-button>
      <t-button
        size="small"
        variant="outline"
        :disabled="!selected"
        @click="editLayout"
      >
        {{ trans('designer.continuationLayout.edit') }}
      </t-button>
    </div>
    <p class="continuation-layout__help">
      {{ trans('designer.continuationLayout.help') }}
    </p>
  </div>
</template>

<style scoped>
.continuation-layout {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel-2);
  color: var(--color-ink-dim);
  font-size: 12px;
  line-height: 1.5;
}
.continuation-layout__fields,
.continuation-layout__field {
  display: grid;
  min-width: 0;
  gap: 8px;
}
.continuation-layout__field {
  gap: 4px;
}
.continuation-layout__label-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
  color: var(--color-ink);
  font-weight: 500;
}
.continuation-layout__size {
  color: var(--color-ink-dim);
  font-size: 11px;
  font-weight: 400;
}
.continuation-layout__field :deep(.t-select) {
  width: 100%;
  min-width: 0;
}
.continuation-layout__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.continuation-layout__help {
  margin: 0;
  color: var(--color-ink-dim);
  font-size: 11px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
</style>

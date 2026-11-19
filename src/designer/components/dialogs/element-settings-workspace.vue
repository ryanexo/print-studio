<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ElementNode, InspectorSection } from '@/core/types'

import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import { iterateElementContainers } from '@/core/document-model'
import { PX_PER_MM } from '@/core/units'
import { useRestoredUiState } from '@/designer/composables/use-restored-ui-state'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import InspectorFieldPanel from '../panels/inspector-field.vue'
import FormBlock from '../ui/form-block.vue'

const BASIC_TAB = '__basic__'
const OVERVIEW_SECTION = '__overview__'

const props = defineProps<{
  basicTab?: string
  node: ElementNode
  sections: InspectorSection[]
}>()
const active = defineModel<string>({ required: true })
const ctx = useEditorContext()
const store = ctx.store()
const search = ref('')
const activeSection = ref('')
const zoom = ref(100)
const zoomOptions = [50, 80, 100, 125].map((value) => {
  return { label: `${value}%`, value }
})
const groups = computed(() => {
  const names = [
    ...new Set(props.sections.map((section) => section.tab ?? section.title)),
  ]
  return names.map((name) => {
    return {
      name,
      sections: props.sections.filter(
        (section) => (section.tab ?? section.title) === name,
      ),
    }
  })
})
const basicLabel = computed(() => {
  return props.basicTab ?? trans('designer.elementDialog.basicTab')
})
const activeGroup = computed(() => {
  const name = active.value === BASIC_TAB ? props.basicTab : active.value
  return groups.value.find((group) => group.name === name)
})
const currentSection = computed(() => {
  const sections = activeGroup.value?.sections ?? []
  if (
    active.value === BASIC_TAB &&
    (!activeSection.value || activeSection.value === OVERVIEW_SECTION)
  ) {
    return OVERVIEW_SECTION
  }
  return sections.some((section) => section.title === activeSection.value)
    ? activeSection.value
    : sections[0]?.title
})
const visibleSections = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  if (!query) {
    return (
      activeGroup.value?.sections.filter(
        (section) => section.title === currentSection.value,
      ) ?? []
    )
  }
  return props.sections.filter((section) => {
    return `${section.tab ?? ''} ${section.title} ${section.fields.map((field) => field.label).join(' ')}`
      .toLocaleLowerCase()
      .includes(query)
  })
})
const preview = computed(() => {
  const warnings = new WarningCollector()
  const node = resolveElementNode(
    props.node,
    {
      ...createDataContext(buildSampleInput(store.document.data)),
      elements: ctx.elements,
    },
    warnings,
  )
  const page = iterateElementContainers(store.document.data).find((container) =>
    container.elements.some((element) => element.id === node.id),
  )
  const definition = ctx.elements.get(node.type)
  const html =
    page && node.visible
      ? (definition?.toHtml({
          document: store.document.data,
          node,
          page,
          props: node.props,
        }) ?? '')
      : ''
  return {
    height: node.height,
    html,
    warnings: warnings.list(),
    width: node.width,
  }
})

function restoreHistory(direction: 'redo' | 'undo'): void {
  const id = props.node.id
  const templateId = store.template.editingTemplate?.id
  const pageId = store.scope.active?.id
  ctx.commands.invoke(`edit.${direction}`)
  if (templateId) {
    store.template.enterEdit(templateId)
  }
  if (pageId) {
    store.scope.activate(pageId)
  }
  if (store.element.find(id)) {
    store.selection.set([id])
  }
}

function selectGroup(name: string): void {
  search.value = ''
  active.value = name
  activeSection.value = ''
}

function selectSection(name: string): void {
  search.value = ''
  activeSection.value = name
}
useRestoredUiState('section', (section) => {
  activeSection.value = section ?? ''
})
</script>

<template>
  <div class="settings-workspace">
    <aside
      class="settings-workspace__navigation"
      :aria-label="trans('designer.elementDialog.defaultTitle')"
    >
      <button
        class="settings-workspace__navigation-button"
        :data-settings-group="basicLabel"
        :class="{
          'settings-workspace__navigation-button--active':
            active === BASIC_TAB && !search,
        }"
        @click="selectGroup(BASIC_TAB)"
      >
        {{ basicLabel }}
      </button>
      <button
        v-for="group in groups.filter(
          (group) => !props.basicTab || group.name !== basicLabel,
        )"
        :key="group.name"
        :data-settings-group="group.name"
        class="settings-workspace__navigation-button"
        :class="{
          'settings-workspace__navigation-button--active':
            active === group.name && !search,
        }"
        :aria-current="active === group.name ? 'page' : undefined"
        @click="selectGroup(group.name)"
      >
        {{ group.name }}
      </button>
    </aside>
    <nav
      class="settings-workspace__secondary"
      :aria-label="trans('designer.elementWorkspace.categories')"
    >
      <button
        v-if="active === BASIC_TAB"
        class="settings-workspace__navigation-button"
        :class="{
          'settings-workspace__navigation-button--active':
            currentSection === OVERVIEW_SECTION && !search,
        }"
        :aria-current="
          currentSection === OVERVIEW_SECTION && !search ? 'page' : undefined
        "
        @click="selectSection(OVERVIEW_SECTION)"
      >
        {{ trans('designer.elementDialog.basicTab') }}
      </button>
      <button
        v-for="section in activeGroup?.sections ?? []"
        :key="section.title"
        :data-settings-section="section.title"
        class="settings-workspace__navigation-button"
        :class="{
          'settings-workspace__navigation-button--active':
            currentSection === section.title && !search,
        }"
        :aria-current="
          currentSection === section.title && !search ? 'page' : undefined
        "
        @click="selectSection(section.title)"
      >
        {{ section.title }}
      </button>
    </nav>
    <main class="settings-workspace__editor">
      <div class="settings-workspace__toolbar">
        <t-input
          v-model="search"
          clearable
          :placeholder="trans('designer.elementWorkspace.search')"
          :aria-label="trans('designer.elementWorkspace.search')"
        />
      </div>
      <div class="settings-workspace__scroll flex-1 min-h-0 overflow-auto">
        <slot
          v-if="
            active === BASIC_TAB &&
            currentSection === OVERVIEW_SECTION &&
            !search
          "
        />
        <template v-else>
          <form-block
            v-for="section in visibleSections"
            :key="section.title"
            class="settings-workspace__section"
            :title="section.title"
            :hint="section.hint?.(node)"
          >
            <inspector-field-panel
              v-for="field in section.fields"
              :key="field.key"
              :field="field"
              :node="node"
              @commit="store.history.commit()"
            />
          </form-block>
          <p
            v-if="!visibleSections.length"
            class="settings-workspace__empty p-6 text-ink-dim"
          >
            {{ trans('designer.elementWorkspace.empty') }}
          </p>
        </template>
      </div>
      <div class="settings-workspace__feedback" role="status">
        <span>{{ trans('designer.elementWorkspace.applied') }}</span>
        <t-button
          size="small"
          variant="text"
          :disabled="!store.history.canUndo"
          @click="restoreHistory('undo')"
        >
          {{ trans('designer.elementWorkspace.undo') }}
        </t-button>
        <t-button
          size="small"
          variant="text"
          :disabled="!store.history.canRedo"
          @click="restoreHistory('redo')"
        >
          {{ trans('designer.elementWorkspace.redo') }}
        </t-button>
      </div>
    </main>
    <aside class="settings-workspace__preview">
      <div class="settings-workspace__toolbar">
        <strong>{{ trans('designer.elementWorkspace.preview') }}</strong>
        <t-select
          v-model="zoom"
          :options="zoomOptions"
          :aria-label="trans('designer.elementWorkspace.preview')"
        />
      </div>
      <p class="settings-workspace__hint text-ink-dim text-compact">
        {{ trans('designer.elementWorkspace.previewHint') }}
      </p>
      <div class="settings-workspace__canvas flex-1 min-h-0 overflow-auto p-6">
        <!-- HTML is produced by the registered element renderer, shared with print output. -->
        <!-- eslint-disable vue/no-v-html -->
        <div
          class="settings-workspace__paper"
          :style="{
            width: `${preview.width * PX_PER_MM}px`,
            minHeight: `${preview.height * PX_PER_MM}px`,
            zoom: zoom / 100,
          }"
          v-html="preview.html"
        ></div>
        <!-- eslint-enable vue/no-v-html -->
      </div>
      <ul
        v-if="preview.warnings.length"
        class="settings-workspace__warnings max-h-35 overflow-auto text-compact"
        role="status"
      >
        <li v-for="warning in preview.warnings" :key="warning">
          {{ warning }}
        </li>
      </ul>
    </aside>
  </div>
</template>

<style scoped>
.settings-workspace {
  display: grid;
  grid-template-columns: 140px 150px minmax(320px, 1fr) minmax(200px, 0.57fr);
  flex: 1;
  min-height: 0;
}
.settings-workspace__navigation,
.settings-workspace__secondary {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 18px 10px;
  border-right: 1px solid var(--color-edge);
  overflow-y: auto;
}
.settings-workspace__secondary {
  background: var(--td-bg-color-secondarycontainer);
}
.settings-workspace__navigation-button {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px;
  border-radius: 6px;
  text-align: left;
  cursor: pointer;
  color: var(--color-ink-dim);
}
.settings-workspace__navigation-button:hover,
.settings-workspace__navigation-button:focus-visible {
  background: var(--td-brand-color-1);
}
.settings-workspace__navigation-button--active {
  background: var(--td-brand-color-1);
  color: var(--td-brand-color);
  font-weight: 600;
}
.settings-workspace__navigation span {
  font-size: 10px;
  opacity: 0.6;
}
.settings-workspace__editor,
.settings-workspace__preview {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.settings-workspace__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-edge);
}
.settings-workspace__toolbar :deep(.t-select__wrap) {
  width: 84px;
}
.settings-workspace__scroll {
  padding: 6px 12px 24px;
}
.settings-workspace__section {
  margin-bottom: 12px;
}
.settings-workspace__feedback {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-top: 1px solid var(--color-edge);
  color: var(--color-ink-dim);
  font-size: 11px;
}
.settings-workspace__feedback span {
  margin-right: auto;
}
.settings-workspace__preview {
  border-left: 1px solid var(--color-edge);
}
.settings-workspace__hint {
  padding: 12px 16px;
  line-height: 1.7;
}
.settings-workspace__canvas {
  background: var(--td-bg-color-secondarycontainer);
}
.settings-workspace__paper {
  background: white;
  color: black;
  box-shadow: 0 2px 12px #00000012;
}
.settings-workspace__warnings {
  padding: 12px 20px;
  color: var(--td-warning-color);
}
@media (max-width: 1100px) {
  .settings-workspace {
    grid-template-columns: 120px 130px minmax(280px, 1fr) minmax(160px, 0.43fr);
  }
}
@media (max-width: 800px) {
  .settings-workspace {
    grid-template-columns: 100px 120px minmax(0, 1fr);
  }
  .settings-workspace__preview {
    display: none;
  }
}
</style>

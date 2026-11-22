<script setup lang="ts">
/** 元素设置工作区：提供分组导航、字段搜索与实时预览。 */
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
import { useElementDefinition } from '@/designer/context/use-element-definition'
import { trans } from '@/locales/runtime'

import InspectorFieldPanel from '../panels/inspector-field.vue'
import FormBlock from '../ui/form-block.vue'
import {
  BASIC_TAB_VALUE,
  groupInspectorSections,
  inspectorSectionGroupName,
} from './element-settings'

const OVERVIEW_SECTION = '__overview__'
const navigationButtonClass =
  'flex items-center justify-between rounded-md p-3 text-left text-ink-dim'

const props = defineProps<{
  basicTab?: string
  node: ElementNode
  sections: InspectorSection[]
}>()
const active = defineModel<string>({ required: true })
const ctx = useEditorContext()
const store = ctx.store()
const definition = useElementDefinition(() => props.node.type)
const search = ref('')
const activeSection = ref('')
const zoom = ref(100)
const zoomOptions = [50, 80, 100, 125].map((value) => {
  return { label: `${value}%`, value }
})
const groups = computed(() => groupInspectorSections(props.sections))
const basicLabel = computed(() => {
  return props.basicTab ?? trans('designer.elementDialog.basicTab')
})
const activeGroup = computed(() => {
  const name = active.value === BASIC_TAB_VALUE ? props.basicTab : active.value
  return groups.value.find((group) => group.name === name)
})
const currentSection = computed(() => {
  const sections = activeGroup.value?.sections ?? []
  if (
    active.value === BASIC_TAB_VALUE &&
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
  let html = ''
  if (page && node.visible && definition.value) {
    html = definition.value.toHtml({
      document: store.document.data,
      node,
      onWarning: (message) => warnings.add(message),
      page,
      props: node.props,
    })
  }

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
  <div
    class="settings-workspace grid flex-1 min-h-0 [grid-template-columns:140px_150px_minmax(320px,_1fr)_minmax(200px,_0.57fr)]"
  >
    <aside
      class="settings-workspace__navigation flex flex-col gap-2 border-r border-edge overflow-y-auto"
      :aria-label="trans('designer.elementDialog.defaultTitle')"
    >
      <button
        class="settings-workspace__navigation-button"
        :data-settings-group="basicLabel"
        :class="[
          navigationButtonClass,
          {
            'settings-workspace__navigation-button--active':
              active === BASIC_TAB_VALUE && !search,
          },
        ]"
        :aria-current="
          active === BASIC_TAB_VALUE && !search ? 'page' : undefined
        "
        type="button"
        @click="selectGroup(BASIC_TAB_VALUE)"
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
        :class="[
          navigationButtonClass,
          {
            'settings-workspace__navigation-button--active':
              active === group.name && !search,
          },
        ]"
        :aria-current="active === group.name && !search ? 'page' : undefined"
        type="button"
        @click="selectGroup(group.name)"
      >
        {{ group.name }}
      </button>
    </aside>
    <nav
      class="settings-workspace__secondary bg-(--td-bg-color-secondarycontainer) flex flex-col gap-2 border-r border-edge overflow-y-auto"
      :aria-label="trans('designer.elementWorkspace.categories')"
    >
      <button
        v-if="active === BASIC_TAB_VALUE"
        class="settings-workspace__navigation-button"
        :class="[
          navigationButtonClass,
          {
            'settings-workspace__navigation-button--active':
              currentSection === OVERVIEW_SECTION && !search,
          },
        ]"
        :aria-current="
          currentSection === OVERVIEW_SECTION && !search ? 'page' : undefined
        "
        type="button"
        @click="selectSection(OVERVIEW_SECTION)"
      >
        {{ trans('designer.elementDialog.basicTab') }}
      </button>
      <button
        v-for="section in activeGroup?.sections ?? []"
        :key="section.title"
        :data-settings-section="section.title"
        class="settings-workspace__navigation-button"
        :class="[
          navigationButtonClass,
          {
            'settings-workspace__navigation-button--active':
              currentSection === section.title && !search,
          },
        ]"
        :aria-current="
          currentSection === section.title && !search ? 'page' : undefined
        "
        type="button"
        @click="selectSection(section.title)"
      >
        {{ section.title }}
      </button>
    </nav>
    <main class="settings-workspace__editor flex flex-col min-w-0 min-h-0">
      <div
        class="settings-workspace__toolbar flex items-center justify-between gap-2 border-b border-edge min-h-14 [padding:10px_16px]"
      >
        <t-input
          v-model="search"
          clearable
          :placeholder="trans('designer.elementWorkspace.search')"
          :aria-label="trans('designer.elementWorkspace.search')"
        />
      </div>
      <div
        class="settings-workspace__scroll flex-1 min-h-0 overflow-auto [padding:6px_12px_24px]"
      >
        <slot
          v-if="
            active === BASIC_TAB_VALUE &&
            currentSection === OVERVIEW_SECTION &&
            !search
          "
        />
        <template v-else>
          <form-block
            v-for="section in visibleSections"
            :key="
              JSON.stringify([
                inspectorSectionGroupName(section),
                section.title,
              ])
            "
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
      <div
        class="settings-workspace__feedback flex items-center gap-2 border-t border-edge text-ink-dim text-compact [padding:10px_16px]"
        role="status"
      >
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
    <aside
      class="settings-workspace__preview border-l border-edge flex flex-col min-w-0 min-h-0"
    >
      <div
        class="settings-workspace__toolbar flex items-center justify-between gap-2 border-b border-edge min-h-14 [padding:10px_16px]"
      >
        <strong>{{ trans('designer.elementWorkspace.preview') }}</strong>
        <t-select
          v-model="zoom"
          :options="zoomOptions"
          :aria-label="trans('designer.elementWorkspace.preview')"
        />
      </div>
      <p
        class="settings-workspace__hint text-ink-dim text-compact [padding:12px_16px] [line-height:1.7]"
      >
        {{ trans('designer.elementWorkspace.previewHint') }}
      </p>
      <div
        class="settings-workspace__canvas flex-1 min-h-0 overflow-auto p-6 bg-(--td-bg-color-secondarycontainer)"
      >
        <!-- HTML 由注册的元素渲染器生成，与打印输出共用。 -->
        <!-- eslint-disable vue/no-v-html -->
        <div
          class="settings-workspace__paper bg-paper text-paper-ink [box-shadow:0_2px_12px_var(--color-shadow-soft)]"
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
        class="settings-workspace__warnings max-h-35 overflow-auto text-compact [padding:12px_20px] [color:var(--td-warning-color)]"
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
.settings-workspace__navigation,
.settings-workspace__secondary {
  padding: 18px 10px;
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
.settings-workspace__toolbar :deep(.t-select__wrap) {
  width: 84px;
}

.settings-workspace__section {
  margin-bottom: 12px;
}

.settings-workspace__feedback span {
  margin-right: auto;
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

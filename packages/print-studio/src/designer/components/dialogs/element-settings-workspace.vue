<script setup lang="ts">
/** 元素设置工作区：提供分组导航、字段搜索与实时预览。 */
import { computed, nextTick, ref } from 'vue'

import type { ElementNode, InspectorSection } from '../../../core/types'

import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '../../../core/data-context'
import { buildSampleInput } from '../../../core/data-source'
import { iterateElementContainers } from '../../../core/document-model'
import { PX_PER_MM } from '../../../core/units'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import { useElementDefinition } from '../../context/use-element-definition'
import InspectorFieldPanel from '../panels/inspector-field.vue'
import FormBlock from '../ui/form-block.vue'
import {
  BASIC_TAB_VALUE,
  groupInspectorSections,
  inspectorSectionGroupName,
} from './element-settings'
import { previewWheelScale, previewZoomOffset } from './preview-zoom'

const bem = useClassPrefix()
const OVERVIEW_SECTION = '__overview__'
const navigationButtonClass =
  'flex items-center justify-between rounded-[var(--td-radius-default)] p-3 text-left text-ink-dim'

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
const previewPaper = ref<HTMLElement>()
const zoomOptions = computed(() => {
  const values = [50, 80, 100, 125]
  if (!values.includes(zoom.value)) {
    values.push(zoom.value)
    values.sort((first, second) => first - second)
  }
  return values.map((value) => {
    return { label: `${Math.round(value)}%`, value }
  })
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

async function zoomPreview(event: WheelEvent): Promise<void> {
  const scale = previewWheelScale(event, zoom.value / 100)
  const viewport = event.currentTarget
  const paper = previewPaper.value
  if (scale === undefined || !(viewport instanceof HTMLElement) || !paper) {
    return
  }
  event.preventDefault()
  const nextZoom = Math.round(scale * 10000) / 100
  if (nextZoom === zoom.value) {
    return
  }
  const previousScale = Number(paper.style.zoom)
  const pointer = { x: event.clientX, y: event.clientY }
  const previousRect = paper.getBoundingClientRect()
  zoom.value = nextZoom
  await nextTick()
  if (
    paper !== previewPaper.value ||
    zoom.value !== nextZoom ||
    !previousScale
  ) {
    return
  }
  const offset = previewZoomOffset(
    pointer,
    previousRect,
    paper.getBoundingClientRect(),
    zoom.value / 100 / previousScale,
  )
  viewport.scrollBy(offset.x, offset.y)
}

useRestoredUiState('section', (section) => {
  activeSection.value = section ?? ''
})
</script>

<template>
  <div
    data-component="settings-workspace"
    class="grid flex-1 min-h-0 [grid-template-columns:140px_150px_minmax(320px,_1fr)_minmax(200px,_0.57fr)]"
    :class="bem('settings-workspace')"
  >
    <aside
      data-component="settings-workspace__navigation"
      class="flex flex-col gap-2 border-r border-edge overflow-y-auto"
      :class="bem('settings-workspace__navigation')"
      :aria-label="trans('designer.elementDialog.defaultTitle')"
    >
      <button
        data-component="settings-workspace__navigation-button"
        :data-active="active === BASIC_TAB_VALUE && !search"
        :data-settings-group="basicLabel"
        :class="[
          bem('settings-workspace__navigation-button'),
          [
            navigationButtonClass,
            {
              [bem('settings-workspace__navigation-button--active')]:
                active === BASIC_TAB_VALUE && !search,
            },
          ],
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
        data-component="settings-workspace__navigation-button"
        :data-active="active === group.name && !search"
        :data-settings-group="group.name"
        :class="[
          bem('settings-workspace__navigation-button'),
          [
            navigationButtonClass,
            {
              [bem('settings-workspace__navigation-button--active')]:
                active === group.name && !search,
            },
          ],
        ]"
        :aria-current="active === group.name && !search ? 'page' : undefined"
        type="button"
        @click="selectGroup(group.name)"
      >
        {{ group.name }}
      </button>
    </aside>
    <nav
      data-component="settings-workspace__secondary"
      class="bg-(--td-bg-color-secondarycontainer) flex flex-col gap-2 border-r border-edge overflow-y-auto"
      :class="bem('settings-workspace__secondary')"
      :aria-label="trans('designer.elementWorkspace.categories')"
    >
      <button
        v-if="active === BASIC_TAB_VALUE"
        data-component="settings-workspace__navigation-button"
        :data-active="currentSection === OVERVIEW_SECTION && !search"
        :class="[
          bem('settings-workspace__navigation-button'),
          [
            navigationButtonClass,
            {
              [bem('settings-workspace__navigation-button--active')]:
                currentSection === OVERVIEW_SECTION && !search,
            },
          ],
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
        data-component="settings-workspace__navigation-button"
        :data-active="currentSection === section.title && !search"
        :data-settings-section="section.title"
        :class="[
          bem('settings-workspace__navigation-button'),
          [
            navigationButtonClass,
            {
              [bem('settings-workspace__navigation-button--active')]:
                currentSection === section.title && !search,
            },
          ],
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
    <main
      class="flex flex-col min-w-0 min-h-0"
      :class="bem('settings-workspace__editor')"
    >
      <div
        data-component="settings-workspace__toolbar"
        class="flex items-center justify-between gap-2 border-b border-edge min-h-14 [padding:10px_16px]"
        :class="bem('settings-workspace__toolbar')"
      >
        <t-input
          v-model="search"
          clearable
          :placeholder="trans('designer.elementWorkspace.search')"
          :aria-label="trans('designer.elementWorkspace.search')"
        />
      </div>
      <div
        data-part="settings-workspace__scroll"
        data-test-part="settings-workspace__scroll"
        class="flex-1 min-h-0 overflow-auto [padding:6px_12px_24px] [scrollbar-gutter:stable]"
        :class="bem('settings-workspace__scroll')"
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
            data-part="settings-workspace__section"
            :class="bem('settings-workspace__section')"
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
            class="p-6 text-ink-dim"
            :class="bem('settings-workspace__empty')"
          >
            {{ trans('designer.elementWorkspace.empty') }}
          </p>
        </template>
      </div>
      <div
        data-component="settings-workspace__feedback"
        class="flex items-center gap-2 border-t border-edge text-ink-dim text-compact [padding:10px_16px]"
        :class="bem('settings-workspace__feedback')"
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
      data-component="settings-workspace__preview"
      class="border-l border-edge flex flex-col min-w-0 min-h-0"
      :class="bem('settings-workspace__preview')"
    >
      <div
        data-component="settings-workspace__toolbar"
        class="flex items-center justify-between gap-2 border-b border-edge min-h-14 [padding:10px_16px]"
        :class="bem('settings-workspace__toolbar')"
      >
        <strong>{{ trans('designer.elementWorkspace.preview') }}</strong>
        <popup-layer-select
          v-model="zoom"
          :options="zoomOptions"
          :aria-label="trans('designer.elementWorkspace.preview')"
        />
      </div>
      <p
        class="text-ink-dim text-compact [padding:12px_16px] [line-height:1.7]"
        :class="bem('settings-workspace__hint')"
      >
        {{ trans('designer.elementWorkspace.previewHint') }}
      </p>
      <div
        data-component="settings-workspace__canvas"
        class="flex-1 min-h-0 overflow-auto p-6 bg-(--td-bg-color-secondarycontainer)"
        :class="bem('settings-workspace__canvas')"
        @wheel="zoomPreview"
      >
        <!-- HTML 由注册的元素渲染器生成，与打印输出共用。 -->
        <!-- eslint-disable vue/no-v-html -->
        <div
          ref="previewPaper"
          data-test-part="settings-workspace__paper"
          class="bg-paper text-paper-ink [box-shadow:0_2px_12px_var(--color-shadow-soft)]"
          :class="bem('settings-workspace__paper')"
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
        data-test-part="settings-workspace__warnings"
        class="max-h-35 overflow-auto text-compact [padding:12px_20px] [color:var(--td-warning-color)]"
        :class="bem('settings-workspace__warnings')"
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
[data-component='settings-workspace__navigation'],
[data-component='settings-workspace__secondary'] {
  padding: 18px 10px;
}

:global(
  :root[theme-mode='light'] [data-component='settings-workspace__secondary']
) {
  --color-selected: var(--light-bg-hover);
  --color-selected-hover: var(--light-bg-active);
  --color-selected-active: var(--light-bg-control-active);
  --color-on-selected: var(--color-ink);
  background: var(--color-panel);
}

:global(
  :root[theme-mode='light'] [data-component='settings-workspace__navigation']
) {
  background: var(--color-navigation-surface);
}

:global(:root[theme-mode='light'] [data-part='settings-workspace__scroll']) {
  background: var(--color-panel);
}

:global(
  :root[theme-mode='light']
    [data-part='settings-workspace__scroll']
    [data-component='form-block']
) {
  background: var(--color-panel);
}

:global(:root[theme-mode='light'] [data-part='settings-workspace__section']) {
  border: 1px solid var(--color-edge);
  border-radius: var(--studio-control-radius-lg);
  box-shadow: var(--td-shadow-1);
}

:global(
  :root[theme-mode='light']
    [data-part='settings-workspace__section']
    > [data-component='form-block__header']
) {
  border-top: 0;
  background: var(--color-panel);
}

:global(
  :root[theme-mode='light'] [data-component='settings-workspace__canvas']
) {
  background: var(--color-preview-canvas);
}

:global(
  :root[theme-mode='light']
    [data-component='settings-workspace__secondary']
    [data-active='true']
) {
  box-shadow: inset 3px 0 var(--color-accent);
}

[data-component='settings-workspace__navigation-button']:hover,
[data-component='settings-workspace__navigation-button']:focus-visible {
  background: var(--color-navigation-hover);
  color: var(--color-navigation-hover-ink);
}
[data-component='settings-workspace__navigation-button'][data-active='true'] {
  background: var(--color-selected);
  color: var(--color-on-selected);
  font-weight: 600;
}
[data-component='settings-workspace__navigation-button'][data-active='true']:hover {
  background: var(--color-selected-hover);
}
[data-component='settings-workspace__navigation-button'][data-active='true']:active {
  background: var(--color-selected-active);
}
:global(
  :root:not([theme-mode='light'])
    [data-component='settings-workspace__navigation']
    [data-component='settings-workspace__navigation-button'][data-active='true']
) {
  background: var(--color-panel-2);
  color: var(--color-ink);
  box-shadow: none;
}
:global(
  :root:not([theme-mode='light'])
    [data-component='settings-workspace__navigation']
    [data-component='settings-workspace__navigation-button'][data-active='true']:is(
      :hover,
      :active
    )
) {
  background: var(--color-navigation-hover);
  color: var(--color-navigation-hover-ink);
}
[data-component='settings-workspace__navigation-button']:focus-visible {
  outline: 1px solid var(--color-focus-border);
  outline-offset: -2px;
}
[data-component='settings-workspace__toolbar'] :deep(.t-select__wrap) {
  width: 84px;
}

[data-part='settings-workspace__section'] {
  margin-bottom: 12px;
}

[data-component='settings-workspace__feedback'] span {
  margin-right: auto;
}

@media (min-width: 1101px) {
  [data-component='settings-workspace']:has([data-workspace-content='wide']) {
    grid-template-columns: 140px 150px minmax(320px, 1fr) minmax(200px, 0.35fr);
  }
}

@media (max-width: 1100px) {
  [data-component='settings-workspace'] {
    grid-template-columns: 120px 130px minmax(280px, 1fr) minmax(160px, 0.43fr);
  }
}
@media (max-width: 800px) {
  [data-component='settings-workspace'] {
    grid-template-columns: 100px 120px minmax(0, 1fr);
  }
  [data-component='settings-workspace__preview'] {
    display: none;
  }
}
</style>

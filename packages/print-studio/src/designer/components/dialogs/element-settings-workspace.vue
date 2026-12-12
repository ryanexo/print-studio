<script setup lang="ts">
/** 元素设置工作区：提供分组导航、字段搜索与实时预览。 */
import { computed, nextTick, ref, watch } from 'vue'

import type { ElementNode, InspectorSection } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import { useElementDefinition } from '../../context/use-element-definition'
import InspectorFieldPanel from '../panels/inspector-field.vue'
import FormBlock from '../ui/form-block.vue'
import Icon from '../ui/icon.vue'
import {
  BASIC_TAB_VALUE,
  groupInspectorSections,
  inspectorSectionGroupName,
} from './element-settings'
import ElementSettingsPreviewPane from './element-settings-preview-pane.vue'
import { findSettingsDestinations } from './settings-destinations'
import './settings-workspace-presentation.css'
import { provideWorkspacePages } from './workspace-pages'

const bem = useClassPrefix()
const OVERVIEW_SECTION = '__overview__'
const navigationButtonClass =
  'flex items-center justify-between rounded-[var(--td-radius-default)] p-3 text-left text-ink-dim'

const props = defineProps<{
  basicTab?: string
  node: ElementNode
  sections: InspectorSection[]
  toolbarTarget?: HTMLElement
}>()
const active = defineModel<string>({ required: true })
const ctx = useEditorContext()
const store = ctx.store()
const definition = useElementDefinition(() => props.node.type)
const scroll = ref<HTMLElement>()
const pages = provideWorkspacePages(scroll, openCard)
const { direction, frames } = pages
const search = ref('')
const cardGroups = computed(
  () => definition.value?.settingsDialog?.groups ?? [],
)
const cardsLayout = computed(() => !!cardGroups.value.length)
const cardSections = computed(() => {
  const sections = [...props.sections]
  const first = cardGroups.value[0]
  if (first) {
    let info = sections.findIndex((section) => section.workspace?.id === 'info')
    if (info < 0) {
      sections.unshift({
        fields: [],
        title: trans('designer.elementWorkspace.info'),
        workspace: { group: first.id, id: 'info' },
      })
      info = 0
    }
    sections.splice(info + 1, 0, {
      fields: [],
      title: trans('designer.elementWorkspace.transform'),
      workspace: {
        group: first.id,
        id: 'transform',
        keywords: [trans('designer.elementWorkspace.transformKeywords')],
        region: sections[info].workspace?.region,
      },
    })
  }
  return sections
})
const selectedCardGroup = computed(() => {
  const selected = cardGroups.value.find(
    (group) => group.id === active.value || group.label === active.value,
  )
  if (selected) {
    return selected.id
  }
  return (
    props.sections.find((section) => section.tab === active.value)?.workspace
      ?.group ?? cardGroups.value[0]?.id
  )
})
const hovered = ref<string>()
const focused = ref<string>()
const highlight = computed(() =>
  frames.value.length ? undefined : (hovered.value ?? focused.value),
)
const searchResults = computed(() =>
  search.value.trim()
    ? findSettingsDestinations(
        props.sections,
        props.node,
        ctx.elements,
        search.value.trim(),
      )
    : undefined,
)
const matches = computed(() => searchResults.value?.entries ?? [])
const activeSection = ref('')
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
  if (cardsLayout.value) {
    if (!query) {
      return cardSections.value.filter(
        (section) => section.workspace?.group === selectedCardGroup.value,
      )
    }
    const terms = query.split(/\s+/)
    return cardSections.value.filter((section) => {
      const group = cardGroups.value.find(
        (entry) => entry.id === section.workspace?.group,
      )
      const text = [
        group?.label,
        section.tab,
        section.title,
        ...(section.workspace?.keywords ?? []),
        ...section.fields.map((field) => field.label),
      ]
        .join(' ')
        .toLocaleLowerCase()
      return terms.every((term) => text.includes(term))
    })
  }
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
function clearCardFocus(event: FocusEvent): void {
  if (
    event.currentTarget instanceof HTMLElement &&
    event.relatedTarget instanceof Node &&
    event.currentTarget.contains(event.relatedTarget)
  ) {
    return
  }
  focused.value = undefined
}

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
  pages.reset()
  search.value = ''
  active.value = name
  activeSection.value = ''
  if (cardsLayout.value && scroll.value) {
    scroll.value.scrollTop = 0
  }
}

function selectSection(name: string): void {
  pages.reset()
  search.value = ''
  activeSection.value = name
}

function revealSection(section: InspectorSection): void {
  if (cardsLayout.value && section.workspace) {
    selectGroup(section.workspace.group)
    return
  }
  const group = inspectorSectionGroupName(section)
  selectGroup(group === props.basicTab ? BASIC_TAB_VALUE : group)
  selectSection(section.title)
}

/** 在当前草稿中切换分组，并定位到指定卡片。 */
async function openCard(id: string): Promise<void> {
  const section = cardSections.value.find((entry) => entry.workspace?.id === id)
  if (!section || !cardsLayout.value) {
    return
  }
  revealSection(section)
  await nextTick()
  const card = Array.from(
    scroll.value?.querySelectorAll<HTMLElement>('[data-card]') ?? [],
  ).find((entry) => entry.dataset.card === id)
  card?.focus({ preventScroll: true })
  card?.scrollIntoView({ block: 'start', inline: 'nearest' })
}

async function openMatch(match: (typeof matches.value)[number]): Promise<void> {
  revealSection(match.section)
  await nextTick()
  pages.destination.value = match.destination
}

watch([selectedCardGroup, search, () => frames.value.length], () => {
  hovered.value = undefined
  focused.value = undefined
})
watch(
  () => props.node.id,
  () => {
    pages.selection.value = undefined
    pages.reset()
  },
)
watch(search, (value) => {
  if (value) {
    pages.reset()
  }
})

useRestoredUiState('section', (section) => {
  pages.reset()
  activeSection.value = section ?? ''
})
</script>

<template>
  <div
    data-component="settings-workspace"
    class="grid flex-1 min-h-0 [grid-template-columns:140px_150px_minmax(320px,_1fr)_minmax(200px,_0.35fr)]"
    :class="bem('settings-workspace')"
    :data-layout="cardsLayout ? 'cards' : undefined"
  >
    <teleport
      v-if="cardsLayout"
      :to="toolbarTarget ?? 'body'"
      :disabled="!toolbarTarget"
    >
      <div
        data-component="settings-workspace__actions"
        class="flex items-center gap-3 min-w-0"
      >
        <div
          class="flex flex-1 min-w-0 items-center gap-2 px-3 h-(--td-comp-size-xl) border border-edge bg-panel-2 rounded-(--td-radius-default) focus-within:border-(--color-focus-border)"
        >
          <icon name="search" class="h-4 w-4 text-ink-muted shrink-0" />
          <input
            v-model="search"
            type="search"
            class="flex-1 min-w-0 outline-none placeholder:text-ink-placeholder"
            :placeholder="trans('designer.elementWorkspace.search')"
            :aria-label="trans('designer.elementWorkspace.search')"
          />
        </div>
        <div
          class="flex h-(--td-comp-size-xl) shrink-0 items-center gap-1 border border-edge rounded-(--td-radius-default) bg-panel-2 px-1"
        >
          <t-button
            v-for="action in ['undo', 'redo'] as const"
            :key="action"
            size="medium"
            variant="text"
            :aria-label="trans(`designer.elementWorkspace.${action}`)"
            :title="trans(`designer.elementWorkspace.${action}`)"
            :disabled="
              action === 'undo'
                ? !store.history.canUndo
                : !store.history.canRedo
            "
            @click="restoreHistory(action)"
          >
            <template #icon><icon :name="action" /></template>
          </t-button>
        </div>
      </div>
    </teleport>
    <aside
      data-component="settings-workspace__navigation"
      class="flex flex-col gap-2 border-r border-edge overflow-y-auto"
      :class="bem('settings-workspace__navigation')"
      :aria-label="trans('designer.elementDialog.defaultTitle')"
    >
      <template v-if="cardsLayout">
        <button
          v-for="group in cardGroups"
          :key="group.id"
          type="button"
          data-component="settings-workspace__navigation-button"
          :data-settings-group="group.label"
          :data-active="selectedCardGroup === group.id && !search.trim()"
          :aria-current="
            selectedCardGroup === group.id && !search.trim()
              ? 'page'
              : undefined
          "
          :class="[
            navigationButtonClass,
            bem('settings-workspace__navigation-button'),
          ]"
          @click="selectGroup(group.id)"
        >
          <icon :name="group.icon" class="w-4 h-4 shrink-0" />
          {{ group.label }}
        </button>
        <p
          class="mt-auto grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 border-t border-edge p-3 text-ink-dim [font:var(--td-font-body-medium)]"
          data-part="settings-workspace__tip"
        >
          <span
            data-part="settings-workspace__tip-icon"
            class="flex h-(--td-line-height-body-medium) items-center text-brand-ink"
          >
            <icon name="info" class="size-4" />
          </span>
          <span>{{ trans('designer.elementWorkspace.highlightHint') }}</span>
        </p>
      </template>
      <template v-else>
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
      </template>
    </aside>
    <nav
      v-if="!cardsLayout"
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
        v-if="!cardsLayout"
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
        ref="scroll"
        data-part="settings-workspace__scroll"
        data-test-part="settings-workspace__scroll"
        class="flex-1 min-h-0 overflow-auto px-(--settings-scroll-inline) pt-(--settings-scroll-top) pb-6 [scrollbar-gutter:stable]"
        :class="bem('settings-workspace__scroll')"
      >
        <nav
          v-if="!search && !cardsLayout && !frames.length"
          data-component="settings-breadcrumb"
          class="flex flex-wrap items-center gap-2 border-b border-edge py-2 mb-2 text-xs text-ink-dim"
          :aria-label="trans('designer.elementWorkspace.path')"
        >
          <button
            type="button"
            :aria-label="trans('designer.elementWorkspace.home')"
            @click="selectGroup(BASIC_TAB_VALUE)"
          >
            {{
              trans('designer.elementWorkspace.root', {
                name: definition?.label ?? basicLabel,
              })
            }}
          </button>
          <span aria-hidden="true">›</span>
          <button
            v-if="
              currentSection &&
              currentSection !== OVERVIEW_SECTION &&
              currentSection !== activeGroup?.name
            "
            type="button"
            :aria-label="
              trans('designer.elementWorkspace.returnTo', {
                name: activeGroup?.name ?? basicLabel,
              })
            "
            @click="selectGroup(active)"
          >
            {{ activeGroup?.name ?? basicLabel }}
          </button>
          <span
            v-if="
              currentSection &&
              currentSection !== OVERVIEW_SECTION &&
              currentSection !== activeGroup?.name
            "
            aria-hidden="true"
          >
            ›
          </span>
          <span aria-current="page">
            {{
              currentSection === OVERVIEW_SECTION ? basicLabel : currentSection
            }}
          </span>
        </nav>
        <nav
          v-if="frames.length"
          data-component="settings-subpage__header"
          class="sticky z-(--z-index-panel-heading) mb-3 flex items-center gap-3 border-b border-edge bg-panel-2 py-2"
          :class="bem('settings-subpage__header')"
          :aria-label="trans('designer.elementWorkspace.path')"
        >
          <t-button
            data-part="subpage-back"
            shape="square"
            :size="cardsLayout ? 'medium' : 'small'"
            variant="outline"
            :aria-label="trans('designer.elementWorkspace.back')"
            :title="trans('designer.elementWorkspace.back')"
            @click="pages.back()"
          >
            <icon name="arrow-right" class="h-4 w-4 rotate-180" />
          </t-button>
          <strong class="min-w-0 truncate text-sm font-semibold text-ink">
            {{ frames.at(-1)?.label() }}
          </strong>
        </nav>
        <div
          v-show="!frames.length"
          :data-page-transition="
            !frames.length && direction === 'back' ? 'back' : undefined
          "
        >
          <div
            v-if="matches.length"
            class="flex flex-col items-start gap-1 mb-2"
          >
            <button
              v-for="match in matches"
              :key="`${match.destination.fieldKey}:${JSON.stringify(match.destination.path)}`"
              type="button"
              class="p-2 text-accent text-left"
              @click="openMatch(match)"
            >
              {{ match.label }} ›
            </button>
          </div>
          <slot
            v-if="
              !cardsLayout &&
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
              :variant="cardsLayout ? 'card' : 'section'"
              :data-card="section.workspace?.id"
              :tabindex="section.workspace?.id ? -1 : undefined"
              :data-preview-region="section.workspace?.region"
              :data-settings-section="section.title"
              :hint="section.hint?.(node)"
              @pointerenter="hovered = section.workspace?.region"
              @pointerleave="hovered = undefined"
              @focusin="focused = section.workspace?.region"
              @focusout="clearCardFocus"
            >
              <template v-if="section.workspace?.headerFields" #actions>
                <div data-part="settings-workspace__header-fields">
                  <inspector-field-panel
                    v-for="field in section.fields.filter((field) =>
                      section.workspace?.headerFields?.includes(field.key),
                    )"
                    :key="field.key"
                    :field="field"
                    :node="node"
                    compact
                    @commit="store.history.commit()"
                  />
                </div>
              </template>
              <slot v-if="section.workspace?.id === 'info'" name="info" />
              <slot
                v-if="section.workspace?.id === 'transform'"
                name="transform"
              />
              <t-button
                v-if="searchResults?.delegated.has(section)"
                variant="text"
                @click="revealSection(section)"
              >
                {{
                  trans('designer.elementWorkspace.openSection', {
                    name: section.title,
                  })
                }}
              </t-button>
              <template v-else>
                <div
                  v-if="section.workspace?.choices"
                  data-part="settings-workspace__choices"
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <t-button
                      v-for="option in section.workspace.choices.options"
                      :key="option.value"
                      size="medium"
                      variant="outline"
                      :aria-pressed="
                        node.props[section.workspace.choices.key] ===
                        option.value
                      "
                      :theme="
                        node.props[section.workspace.choices.key] ===
                        option.value
                          ? 'primary'
                          : 'default'
                      "
                      @click="
                        store.element.updateProps(node.id, {
                          [section.workspace.choices.key]: option.value,
                        })
                      "
                    >
                      {{ option.label }}
                    </t-button>
                  </div>
                  <inspector-field-panel
                    v-for="field in section.fields"
                    :key="field.key"
                    :field="field"
                    :node="node"
                    @commit="store.history.commit()"
                  />
                </div>
                <inspector-field-panel
                  v-for="field in section.fields.filter(
                    (field) =>
                      !section.workspace?.headerFields?.includes(field.key),
                  )"
                  v-else
                  :key="field.key"
                  :field="field"
                  :node="node"
                  @commit="store.history.commit()"
                />
              </template>
            </form-block>
            <p
              v-if="!visibleSections.length && !matches.length"
              class="p-6 text-ink-dim"
              :class="bem('settings-workspace__empty')"
            >
              {{ trans('designer.elementWorkspace.empty') }}
            </p>
          </template>
        </div>
        <div
          v-for="(frame, index) in frames"
          v-show="index === frames.length - 1"
          :key="frame.key"
          :data-page-transition="direction"
          data-component="settings-subpage"
          class="isolate"
        >
          <component :is="frame.render" />
        </div>
      </div>
      <div
        v-if="!cardsLayout"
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
    <element-settings-preview-pane
      :node="node"
      :cards-layout="cardsLayout"
      :highlight="highlight"
    />
  </div>
</template>

<style scoped>
[data-component='settings-breadcrumb'] button:hover {
  text-decoration: underline;
  color: var(--color-accent);
}
[data-component='settings-breadcrumb'] [aria-current='page'] {
  color: var(--color-ink);
}

[data-component='settings-subpage'] {
  container: settings-page / inline-size;
}
@container settings-page (max-width:280px) {
  [data-component='settings-subpage']
    :deep([data-component='designer-field'] > .t-form__label) {
    float: none;
    width: 100% !important;
    justify-content: flex-start;
    text-align: left;
  }
  [data-component='settings-subpage']
    :deep([data-component='designer-field'] > .t-form__controls) {
    margin-left: 0 !important;
  }
}

@media (prefers-reduced-motion: no-preference) {
  [data-page-transition='forward'] {
    animation: settings-forward 0.16s ease-out;
  }
  [data-page-transition='back'] {
    animation: settings-back 0.16s ease-out;
  }
  @keyframes settings-forward {
    from {
      transform: translateX(10px);
      opacity: 0.55;
    }
  }
  @keyframes settings-back {
    from {
      transform: translateX(-10px);
      opacity: 0.55;
    }
  }
}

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
[data-part='settings-workspace__section'] {
  margin-bottom: 12px;
}

[data-component='settings-workspace__feedback'] span {
  margin-right: auto;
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
[data-layout='cards'] {
  grid-template-columns: minmax(132px, 0.26fr) minmax(0, 1fr) minmax(
      280px,
      0.68fr
    );
  background: var(--color-panel-2);
}
[data-layout='cards'] [data-component='settings-workspace__navigation-button'] {
  justify-content: flex-start;
  gap: calc(var(--spacing) * 2);
}
[data-layout='cards'] [data-component='settings-workspace__navigation'] {
  padding: calc(var(--spacing) * 3);
  background: var(--color-panel);
}
[data-part='settings-workspace__scroll'] {
  --settings-scroll-inline: calc(var(--spacing) * 3);
  --settings-scroll-top: calc(var(--spacing) * 1.5);
}
[data-layout='cards'] [data-part='settings-workspace__scroll'] {
  --settings-scroll-inline: calc(var(--spacing) * 4);
  --settings-scroll-top: calc(var(--spacing) * 4);
  padding-block-end: calc(var(--spacing) * 4);
  background: var(--color-panel-2);
}
[data-layout='cards'] [data-part='settings-workspace__section'] {
  margin-bottom: calc(var(--spacing) * 3);
}
[data-layout='cards'] > [data-component='settings-workspace__actions'] {
  grid-column: 1 / -1;
  padding: calc(var(--spacing) * 2) calc(var(--spacing) * 4);
  border-bottom: 1px solid var(--color-edge);
}
@container settings-dialog (max-width: 960px) {
  [data-layout='cards'] {
    grid-template-columns: minmax(0, 1fr) minmax(245px, 0.65fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  [data-layout='cards'] [data-component='settings-workspace__navigation'] {
    grid-column: 1 / -1;
    flex-flow: row wrap;
    border-right: 0;
    border-bottom: 1px solid var(--color-edge);
    padding: calc(var(--spacing) * 2);
  }
  [data-layout='cards'] [data-part='settings-workspace__tip'] {
    display: none;
  }
  [data-layout='cards'] [data-component='settings-workspace__preview'] {
    display: flex;
  }
}
@container settings-dialog (max-width: 660px) {
  [data-layout='cards'] {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) minmax(0, 0.65fr);
  }
  [data-layout='cards'] [data-component='settings-workspace__preview'] {
    border-left: 0;
    border-top: 1px solid var(--color-edge);
  }
}
</style>

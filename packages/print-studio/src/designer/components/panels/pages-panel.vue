<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'

import type { PagesPanelView } from '../../stores/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { useEditorContext } from '../../context/editor-context'
import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'
import InspectorButton from './inspector-button.vue'
import { resolveMenuAnchor } from './menu-anchor'

const bem = useClassPrefix()

const ctx = useEditorContext()
const store = ctx.store()

const tabsId = useId()
const tabsRoot = ref<HTMLElement | null>(null)
const tabs = [
  { icon: 'file', id: 'pages', label: 'designer.pagesPanel.panelTitle' },
  {
    icon: 'grid',
    id: 'templates',
    label: 'designer.pagesPanel.templatesSection',
  },
] as const
useKeyboardShortcuts(
  [{ run: navigateTabs, shortcut: ['ArrowLeft', 'ArrowRight', 'Home', 'End'] }],
  { target: tabsRoot },
)

const pendingRemoval = computed(() => {
  const id = pendingRemovalId.value
  return id ? store.template.list.find((template) => template.id === id) : null
})
const pendingRemovalId = ref<null | string>(null)

const templateRows = computed(() => {
  return store.template.list.map((template) => {
    return {
      builtin: template.builtin === true,
      editing: store.template.editingId === template.id,
      id: template.id,
      name: template.name,
      usage: store.template.usageCount(template.id),
    }
  })
})

const pageRows = computed(() => {
  return store.page.list.map((page, index) => {
    const template = store.template.resolveFor(page)
    return {
      active: store.page.activeId === page.id,
      id: page.id,
      index,
      name: page.name,
      summary: trans('designer.controlPanel.pageSummary', {
        height: round(page.height),
        pageName: page.name,
        width: round(page.width),
      }),
      templateName: template
        ? template.name
        : trans('designer.templateBanner.noTemplateLabel'),
      /** 应用的是非空白模板（徽标高亮，覆盖确认的判断口径一致） */
      usesCustomTemplate: store.template.effectiveTemplate(page) !== undefined,
    }
  })
})

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

async function activateAndLocatePage(pageId: string): Promise<void> {
  await ctx.commands.dispatch('page.activate', pageId)
  await nextTick()
  await ctx.commands.dispatch('view.centerPages', pageId)
}

function navigateTabs(event: KeyboardEvent): void {
  let next: PagesPanelView
  if (event.key === 'Home') {
    next = 'pages'
  } else if (event.key === 'End') {
    next = 'templates'
  } else {
    next = store.panel.pagesView === 'pages' ? 'templates' : 'pages'
  }

  store.panel.setPagesView(next)
  tabsRoot.value
    ?.querySelector<HTMLElement>(`[data-pages-tab="${next}"]`)
    ?.focus()
}

function requestRemoveTemplate(id: string): void {
  pendingRemovalId.value = id
}

function removeTemplate(): void {
  if (!pendingRemovalId.value) {
    return
  }
  ctx.commands.invoke('template.remove', pendingRemovalId.value)
  pendingRemovalId.value = null
}

function onPageContextMenu(event: MouseEvent, pageId: string): void {
  const items = commandMenuItems(
    ctx.commands,
    [
      'file.pageSetup',
      'page.applyTemplate',
      'page.copy',
      'page.detachTemplate',
      'page.remove',
    ].map((id) => {
      return { args: [pageId], id }
    }),
    execute,
  )
  const position = resolveMenuAnchor(event)
  store.ui.openContextMenu(position.x, position.y, items)
}

function onTemplateContextMenu(event: MouseEvent, templateId: string): void {
  const template = store.template.list.find((item) => item.id === templateId)
  if (!template) {
    return
  }

  const commandIds = ['template.enterEdit', 'template.applyRange']
  if (!template.builtin) {
    commandIds.push('template.remove')
  }

  const items = commandMenuItems(
    ctx.commands,
    commandIds.map((id) => {
      return { args: [templateId], id }
    }),
    (id, ...args) => {
      if (id === 'template.remove') {
        requestRemoveTemplate(templateId)
        return
      }

      execute(id, ...args)
    },
  )
  const position = resolveMenuAnchor(event)
  store.ui.openContextMenu(position.x, position.y, items)
}
</script>

<template>
  <panel-frame
    panel-id="pages"
    :title="trans('designer.pagesPanel.panelTitle')"
  >
    <div
      ref="tabsRoot"
      class="mx-2.5 mt-2 flex shrink-0 gap-0.5 rounded-md border border-edge bg-panel-2 p-0.5"
      role="tablist"
      :aria-label="trans('designer.pagesPanel.panelTitle')"
    >
      <button
        v-for="tab in tabs"
        :id="`${tabsId}-tab-${tab.id}`"
        :key="tab.id"
        data-component="pages-panel__tab"
        type="button"
        role="tab"
        :data-pages-tab="tab.id"
        :aria-selected="store.panel.pagesView === tab.id"
        :aria-controls="`${tabsId}-panel-${tab.id}`"
        :tabindex="store.panel.pagesView === tab.id ? 0 : -1"
        class="flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded border border-transparent px-2 text-xs font-medium"
        :class="[
          bem('pages-panel__tab'),
          store.panel.pagesView === tab.id
            ? 'bg-tab-selected font-semibold text-on-tab-selected hover:bg-tab-selected-hover active:bg-tab-selected-pressed'
            : 'text-ink-dim hover:bg-panel-3 hover:text-navigation-hover-ink active:bg-tab-selected-pressed active:text-on-tab-selected',
        ]"
        @click="store.panel.setPagesView(tab.id)"
      >
        <icon :name="tab.icon" class="size-4" />
        {{ trans(tab.label) }}
      </button>
    </div>
    <section
      v-show="store.panel.pagesView === 'pages'"
      :id="`${tabsId}-panel-pages`"
      class="shrink-0 px-2.5 pb-2.5"
      role="tabpanel"
      :aria-labelledby="`${tabsId}-tab-pages`"
    >
      <div class="flex h-9 items-center justify-between gap-2">
        <h3 class="text-xs font-semibold">
          {{ trans('designer.pagesPanel.pagesSection') }}
        </h3>
        <inspector-button
          icon="plus"
          :label="trans('designer.builtins.addPageTitle')"
          @click="execute('page.add')"
        />
      </div>
      <div class="overflow-hidden rounded-md border border-edge bg-panel-2">
        <div
          v-for="row in pageRows"
          :key="row.id"
          :data-page-row="row.id"
          :data-active="row.active"
          class="group flex h-9 items-center gap-1.5 border-b border-edge px-1.5 text-xs last:border-b-0"
          :class="[
            bem('pages-panel__row'),
            row.active
              ? 'bg-page-selected text-on-page-selected'
              : 'hover:bg-panel-3',
          ]"
          @click="activateAndLocatePage(row.id)"
          @dblclick="execute('file.pageSetup', row.id)"
          @contextmenu.stop.prevent="onPageContextMenu($event, row.id)"
        >
          <button
            data-component="pages-panel__primary"
            type="button"
            class="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm text-left"
            :class="bem('pages-panel__primary')"
            :aria-current="row.active ? 'page' : undefined"
            :title="row.summary"
          >
            <span class="w-5 shrink-0 text-center text-caption opacity-75">
              {{ row.index + 1 }}
            </span>
            <span class="truncate font-medium">{{ row.name }}</span>
          </button>
          <span
            class="max-w-[32%] truncate rounded-sm px-1.5 py-0.5 text-caption"
            :class="{
              'bg-page-selected-overlay': row.active,
              'bg-accent-soft text-ink': !row.active && row.usesCustomTemplate,
              'bg-(--td-bg-color-specialcomponent) text-ink-dim':
                !row.active && !row.usesCustomTemplate,
            }"
            :title="
              trans('designer.pagesPanel.appliedTemplateTitle', {
                templateName: row.templateName,
              })
            "
          >
            {{ row.templateName }}
          </span>
          <inspector-button
            icon="dots"
            class="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 [&>svg]:rotate-90"
            :class="{
              'text-on-page-selected hover:bg-page-selected-overlay hover:text-on-page-selected':
                row.active,
            }"
            :label="trans('designer.pagesPanel.moreActionsTitle')"
            aria-haspopup="menu"
            stop-propagation
            @click="onPageContextMenu($event, row.id)"
          />
        </div>
      </div>
    </section>
    <section
      v-show="store.panel.pagesView === 'templates'"
      :id="`${tabsId}-panel-templates`"
      class="shrink-0 px-2.5 pb-2.5"
      role="tabpanel"
      :aria-labelledby="`${tabsId}-tab-templates`"
    >
      <div class="flex h-9 items-center justify-between gap-2">
        <h3 class="text-xs font-semibold">
          {{ trans('designer.pagesPanel.templatesSection') }}
        </h3>
        <div class="flex items-center gap-0.5">
          <inspector-button
            icon="plus"
            :label="trans('designer.pagesPanel.addTemplateTitle')"
            data-tutorial="new-template"
            @click="execute('template.create')"
          />
          <inspector-button
            icon="template"
            :label="trans('designer.pagesPanel.addTemplateFromPageTitle')"
            @click="execute('template.createFromPage')"
          />
        </div>
      </div>
      <div class="overflow-hidden rounded-md border border-edge bg-panel-2">
        <div
          v-for="row in templateRows"
          :key="row.id"
          :data-template-id="row.id"
          class="group flex h-9 items-center gap-1.5 border-b border-edge px-1.5 text-xs last:border-b-0"
          :class="[
            bem('pages-panel__row'),
            row.editing ? 'bg-accent-soft' : 'hover:bg-panel-3',
          ]"
          @contextmenu.stop.prevent="onTemplateContextMenu($event, row.id)"
        >
          <button
            data-component="pages-panel__primary"
            type="button"
            class="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm px-1.5 text-left"
            :class="bem('pages-panel__primary')"
            :aria-current="row.editing ? 'true' : undefined"
            :title="row.name"
            @click="execute('template.enterEdit', row.id)"
          >
            <icon name="template" class="size-4 shrink-0 text-ink-dim" />
            <span class="truncate font-medium">{{ row.name }}</span>
          </button>
          <span
            class="shrink-0 rounded-sm bg-(--td-bg-color-specialcomponent) px-1.5 py-0.5 text-caption text-ink-dim"
          >
            {{
              row.builtin
                ? trans('designer.pagesPanel.builtinBadge')
                : trans('designer.pagesPanel.usageCount', { count: row.usage })
            }}
          </span>
          <inspector-button
            icon="dots"
            class="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 [&>svg]:rotate-90"
            :label="trans('designer.pagesPanel.moreActionsTitle')"
            aria-haspopup="menu"
            stop-propagation
            @click="onTemplateContextMenu($event, row.id)"
          />
        </div>
      </div>
    </section>
  </panel-frame>
  <base-dialog
    v-if="pendingRemoval"
    :visible="true"
    :title="trans('designer.pagesPanel.removeConfirmTitle')"
    :width="380"
    :confirm-btn="{
      content: trans('designer.pagesPanel.confirmRemoveLabel'),
      theme: 'danger',
    }"
    @confirm="removeTemplate"
    @close="pendingRemovalId = null"
    @cancel="pendingRemovalId = null"
  >
    {{
      trans('designer.pagesPanel.removeConfirmMessage', {
        templateName: pendingRemoval.name,
      })
    }}
  </base-dialog>
</template>

<style scoped>
[data-component='pages-panel__tab'][aria-selected='true'] {
  border-color: var(--color-tab-selected-border);
}

[data-component='pages-panel__tab']:focus-visible,
[data-component='pages-panel__primary']:focus-visible {
  outline: 1px solid var(--color-focus-border);
  outline-offset: -2px;
}
</style>

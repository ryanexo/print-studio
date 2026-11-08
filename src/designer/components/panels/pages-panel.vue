<script setup lang="ts">
/**
 * 页面面板：上半区管理页面模板（主页，作用同 InDesign 主页），
 * 下半区展示页面列表并标注所应用模板。行内操作：
 * 模板行 = 编辑 / 应用范围 / 删除；页面行 = 应用模板 / 复制 / 删除。
 */
import { computed, ref } from 'vue'

import { commandMenuItems } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import FormBlock from '../ui/form-block.vue'
import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'

const ctx = useEditorContext()
const store = ctx.store()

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
      sizeText: `${round(page.width)} × ${round(page.height)}`,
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

function activatePage(pageId: string): void {
  execute('page.activate', pageId)
}

function newTemplate(): void {
  execute('template.create')
}

function newTemplateFromPage(): void {
  execute('template.createFromPage')
}

function editTemplate(id: string): void {
  execute('template.enterEdit', id)
}

/** 应用范围：打开批量应用对话框并预设该模板（范围默认全页） */
function applyTemplateRange(id: string): void {
  execute('template.applyRange', id)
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

function applyTemplateToPage(pageId: string): void {
  execute('page.applyTemplate', pageId)
}

function removePage(pageId: string): void {
  execute('page.remove', pageId)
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
  store.ui.openContextMenu(event.clientX, event.clientY, items)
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
  store.ui.openContextMenu(event.clientX, event.clientY, items)
}
</script>

<template>
  <panel-frame
    panel-id="pages"
    :title="trans('designer.pagesPanel.panelTitle')"
  >
    <div class="flex shrink-0 flex-col pb-2">
      <form-block :title="trans('designer.pagesPanel.templatesSection')">
        <template #actions>
          <button
            type="button"
            class="flex h-5 w-5 items-center justify-center rounded-sm text-ink-dim hover:bg-panel-3 hover:text-ink"
            :title="trans('designer.pagesPanel.addTemplateFromPageTitle')"
            :aria-label="trans('designer.pagesPanel.addTemplateFromPageTitle')"
            @click="newTemplateFromPage"
          >
            <icon name="template" class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class="flex h-5 w-5 items-center justify-center rounded-sm text-ink-dim hover:bg-panel-3 hover:text-ink"
            :title="trans('designer.pagesPanel.addTemplateTitle')"
            :aria-label="trans('designer.pagesPanel.addTemplateTitle')"
            data-tutorial="new-template"
            @click="newTemplate"
          >
            <icon name="plus" class="h-3.5 w-3.5" />
          </button>
        </template>

        <div
          v-for="row in templateRows"
          :key="row.id"
          :data-template-id="row.id"
          class="group flex items-center gap-1.5 border-b border-edge/40 px-2 py-1 text-[11px] hover:bg-panel-2"
          :class="{ 'bg-accent-soft': row.editing }"
          @contextmenu.stop.prevent="onTemplateContextMenu($event, row.id)"
        >
          <icon
            name="template"
            class="h-3.5 w-3.5 shrink-0"
            :class="row.editing ? 'text-accent' : 'text-ink-dim'"
          />
          <span
            class="min-w-0 flex-1 cursor-default truncate"
            :class="{ 'text-accent': row.editing }"
            :title="row.name"
          >
            {{ row.name }}
          </span>
          <span
            v-if="row.builtin"
            class="shrink-0 rounded-sm bg-panel-3 px-1 py-px text-[9px] text-ink-dim"
          >
            {{ trans('designer.pagesPanel.builtinBadge') }}
          </span>
          <span class="shrink-0 text-[10px] text-ink-dim/80">
            {{ trans('designer.pagesPanel.usageCount', { count: row.usage }) }}
          </span>
          <button
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-ink group-hover:opacity-100"
            :title="trans('designer.pagesPanel.editTemplateTitle')"
            :aria-label="trans('designer.pagesPanel.editTemplateTitle')"
            @click="editTemplate(row.id)"
          >
            <icon name="rename" class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-ink group-hover:opacity-100"
            :title="trans('designer.pagesPanel.applyRangeTitle')"
            :aria-label="trans('designer.pagesPanel.applyRangeTitle')"
            @click="applyTemplateRange(row.id)"
          >
            <icon name="apply-template" class="h-3.5 w-3.5" />
          </button>
          <button
            v-if="!row.builtin"
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-danger group-hover:opacity-100"
            :title="trans('designer.pagesPanel.removeTemplateTitle')"
            :aria-label="trans('designer.pagesPanel.removeTemplateTitle')"
            @click="requestRemoveTemplate(row.id)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </button>
        </div>
      </form-block>

      <form-block :title="trans('designer.pagesPanel.pagesSection')">
        <template #actions>
          <button
            type="button"
            class="flex h-5 w-5 items-center justify-center rounded-sm text-ink-dim hover:bg-panel-3 hover:text-ink"
            :title="trans('designer.builtins.addPageTitle')"
            :aria-label="trans('designer.builtins.addPageTitle')"
            @click="execute('page.add')"
          >
            <icon name="plus" class="h-3.5 w-3.5" />
          </button>
        </template>

        <div
          v-for="row in pageRows"
          :key="row.id"
          :data-page-row="row.id"
          class="group flex cursor-pointer items-center gap-1.5 border-b border-edge/40 px-2 py-1 text-[11px]"
          :class="row.active ? 'bg-accent-soft' : 'hover:bg-panel-2'"
          @click="activatePage(row.id)"
          @dblclick="execute('file.pageSetup', row.id)"
          @contextmenu.stop.prevent="onPageContextMenu($event, row.id)"
        >
          <span class="w-4 shrink-0 text-right text-[10px] text-ink-dim/70">
            {{ row.index + 1 }}
          </span>
          <span
            class="min-w-0 flex-1 truncate"
            :class="{ 'text-accent': row.active }"
            :title="row.name"
          >
            {{ row.name }}
          </span>
          <span class="shrink-0 text-[10px] text-ink-dim/60">
            {{ row.sizeText }}
          </span>
          <span
            class="max-w-[86px] shrink-0 truncate rounded-sm px-1 py-px text-[9px]"
            :class="
              row.usesCustomTemplate
                ? 'bg-accent-soft text-accent'
                : 'bg-panel-3 text-ink-dim'
            "
            :title="
              trans('designer.pagesPanel.appliedTemplateTitle', {
                templateName: row.templateName,
              })
            "
          >
            {{ row.templateName }}
          </span>
          <button
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-ink group-hover:opacity-100"
            :title="trans('designer.pagesPanel.applyTemplateTitle')"
            :aria-label="trans('designer.pagesPanel.applyTemplateTitle')"
            @click.stop="applyTemplateToPage(row.id)"
          >
            <icon name="apply-template" class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-ink group-hover:opacity-100"
            :title="trans('designer.builtins.duplicatePageTitle')"
            :aria-label="trans('designer.builtins.duplicatePageTitle')"
            @click.stop="execute('page.copy', row.id)"
          >
            <icon name="copy" class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-ink group-hover:opacity-100"
            :title="trans('designer.templateBanner.detachTitle')"
            :aria-label="trans('designer.templateBanner.detachTitle')"
            @click.stop="execute('page.detachTemplate', row.id)"
          >
            <icon name="copy" class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim opacity-0 hover:bg-panel-3 hover:text-danger group-hover:opacity-100"
            :title="trans('designer.builtins.deletePageTitle')"
            :aria-label="trans('designer.builtins.deletePageTitle')"
            :disabled="store.page.list.length <= 1"
            @click.stop="removePage(row.id)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </button>
        </div>
      </form-block>
    </div>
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

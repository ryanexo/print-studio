import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { PageNode, PageTemplate } from '@/core/types'

import {
  BLANK_TEMPLATE_ID,
  cloneElement,
  createId,
  createTemplate,
  resolveDocumentTemplate,
} from '@/core/document-model'
import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createPageStore } from './page-store'
import type { createUiStore } from './ui-store'

/**
 * 页面模板（作用同 InDesign 主页）：页面实时引用模板的元素 / 参考线 / 背景，
 * 编辑模板即统一所有应用页。模板内容容器复用 PageNode（约定 page.id === 模板 id），
 * 画布编辑模式下与文档页面共用同一套元素编辑能力。
 */
export function createTemplateStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  page: Pick<ReturnType<typeof createPageStore>, 'active'>
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-template', () => {
    const { data: document } = toRefs(deps.document)
    const pushHistory = deps.history.commit
    const toast = deps.ui.toast

    /** 画布编辑模式中的模板 id（null = 未在编辑模板） */
    const editingId = ref<null | string>(null)

    const list = computed(() => document.value.templates ?? [])

    const editingTemplate = computed(() => {
      return editingId.value
        ? list.value.find((template) => template.id === editingId.value)
        : undefined
    })

    /** 模板编辑画布容器（与文档页面同构，元素 / 参考线编辑全能力复用） */
    const editingPage = computed<null | PageNode>(() => {
      return editingTemplate.value?.page ?? null
    })

    function getTemplate(id: string): PageTemplate | undefined {
      return list.value.find((template) => template.id === id)
    }

    /** 解析页面应用的模板：缺省解析到内置空白模板，悬空引用为 undefined */
    function resolveFor(
      page: Pick<PageNode, 'templateId'>,
    ): PageTemplate | undefined {
      return resolveDocumentTemplate(document.value, page)
    }

    /** 页面实际生效的非空白模板（徽标展示 / 覆盖确认的判断依据） */
    function effectiveTemplate(
      page: Pick<PageNode, 'templateId'>,
    ): PageTemplate | undefined {
      const template = resolveFor(page)
      return template?.builtin ? undefined : template
    }

    /** 页面有效背景：模板指定背景时实时生效，否则沿用页面自身背景 */
    function effectiveBackground(page: PageNode): string {
      return resolveFor(page)?.background ?? page.background
    }

    function usageCount(id: string): number {
      return document.value.pages.filter((page) => {
        return (page.templateId ?? BLANK_TEMPLATE_ID) === id
      }).length
    }

    function isContainer(containerId: string): boolean {
      return list.value.some((template) => template.id === containerId)
    }

    function pushTemplate(template: PageTemplate): void {
      if (!document.value.templates) {
        document.value.templates = []
      }
      document.value.templates.push(template)
      pushHistory()
    }

    function createTemplateAction(): PageTemplate {
      const reference = deps.page.active
      const template = createTemplate(
        trans('designer.templateStore.newTemplateName', {
          templateNumber: list.value.length,
        }),
        reference
          ? { height: reference.height, width: reference.width }
          : undefined,
      )
      pushTemplate(template)
      return template
    }

    /** 以当前活动页内容为初始内容新建模板（元素 / 参考线拷贝，重新编号） */
    function createFromPage(): null | PageTemplate {
      const source = deps.page.active
      if (!source) {
        return null
      }
      const template = createTemplate(
        trans('designer.templateStore.fromPageTemplateName', {
          pageName: source.name,
        }),
        { height: source.height, width: source.width },
      )
      template.background = source.background
      template.page.elements = source.elements.map((node) => {
        const clone = cloneElement(node)
        clone.id = createId('el')
        return clone
      })
      template.page.guides = source.guides.map((guide) => {
        return { ...guide, id: createId('guide') }
      })
      pushTemplate(template)
      toast(trans('designer.templateStore.createdFromPageMessage'))
      return template
    }

    function renameTemplate(id: string, name: string): void {
      const template = getTemplate(id)
      if (!template || !name.trim()) {
        return
      }
      template.name = name.trim()
      template.page.name = template.name
      pushHistory()
    }

    function updateTemplate(
      id: string,
      patch: Partial<Pick<PageTemplate, 'background' | 'name'>>,
    ): void {
      const template = getTemplate(id)
      if (!template) {
        return
      }
      if (patch.background !== undefined) {
        template.background = patch.background
      }
      if (patch.name !== undefined) {
        template.name = patch.name
        template.page.name = patch.name
      }
      pushHistory()
    }

    function removeTemplate(id: string): void {
      const template = getTemplate(id)
      if (!template) {
        return
      }
      if (template.builtin) {
        throw new DesignerException(
          trans('designer.templateStore.builtinRemoveDenied'),
          { code: 'template.builtin-remove' },
        )
      }
      // 引用页重置回空白模板语义；编辑态指向被删模板时一并退出
      for (const page of document.value.pages) {
        if (page.templateId === id) {
          page.templateId = undefined
        }
      }
      if (editingId.value === id) {
        editingId.value = null
      }
      document.value.templates = (document.value.templates ?? []).filter(
        (item) => item.id !== id,
      )
      pushHistory()
    }

    /** 批量应用模板：只写 templateId，元素 / 参考线 / 背景均实时引用生效 */
    function applyToPages(pageIds: string[], templateId: string): void {
      const template = getTemplate(templateId)
      if (!template || pageIds.length === 0) {
        return
      }
      const idSet = new Set(pageIds)
      for (const page of document.value.pages) {
        if (idSet.has(page.id)) {
          page.templateId = templateId
        }
      }
      pushHistory()
    }

    function enterEdit(id: string): void {
      if (!getTemplate(id)) {
        return
      }
      editingId.value = id
    }

    function exitEdit(): void {
      editingId.value = null
    }

    return {
      applyToPages,
      create: createTemplateAction,
      createFromPage,
      editingId,
      editingPage,
      editingTemplate,
      effectiveBackground: computed(() => effectiveBackground),
      effectiveTemplate: computed(() => effectiveTemplate),
      enterEdit,
      exitEdit,
      get: computed(() => getTemplate),
      isContainer,
      list,
      remove: removeTemplate,
      rename: renameTemplate,
      resolveFor: computed(() => resolveFor),
      update: updateTemplate,
      usageCount: computed(() => usageCount),
    }
  })()
}

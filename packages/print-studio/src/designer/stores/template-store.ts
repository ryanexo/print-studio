import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'
import type { PageLayout } from '../../core/page-layout'
import type { PageNode, PageTemplate, PrintDocument } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createPageStore } from './page-store'
import type { EditingPagePatch, MutationOptions } from './types'
import type { createUiStore } from './ui-store'

import {
  BLANK_TEMPLATE_ID,
  cloneElement,
  createId,
  createPage,
  createTemplate,
  findElementContainer,
  getTemplatePages,
  NO_TEMPLATE_ID,
  resolveDocumentTemplate,
  resolveTemplateBackground,
  resolveTemplateInheritance,
} from '../../core/document-model'
import { pruneElementGroups } from '../../core/element-group'
import { elementRegistry } from '../../core/element-registry'
import { DesignerException } from '../../core/errors'
import {
  copyPageExtensions,
  prunePageExtensions,
  validateTemplateDependencies,
} from '../../core/page-extensions'
import { resolvePageLayout } from '../../core/page-layout'
import { trans } from '../../locales/runtime'

/**
 * 页面模板 store（作用同 InDesign 主页）：页面实时引用模板的元素 / 背景，编辑模板即统一所有应用页。
 *
 * 模板内容容器复用 PageNode（约定 page.id === 模板 id），画布编辑模式下与文档页面共用同一套元素编辑能力。
 *
 * 职责：
 * - 模板管理：`create` / `import` / `rename` / `update` / `remove`，及批量应用 `applyToPages` 与脱离 `detach`；
 * - 编辑态：`enterEdit(id)` 进入模板画布编辑（`editingId` / `editingPages` / `editingPage`），`exitEdit()` 退出；
 * - 解析：`resolveFor` 页面生效模板（沿继承链解析）、`effectiveTemplate` 非空白生效模板、
 *   `effectiveBackground` 页面有效背景、`getByPage` / `isContainer` 模板容器判断；
 * - 尺寸同步：模板或页面顺序变化时把模板尺寸同步到引用页面（`syncPageDimensions`）。
 *
 * 经聚合入口装配依赖，通过 `store.template.*` 命名空间访问。
 *
 * @example
 * ```ts
 * store.template.applyToPages([pageId], templateId)
 * store.template.enterEdit(templateId)
 * // 编辑结束后：
 * store.template.exitEdit()
 * ```
 */
export function createTemplateStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  page: Pick<ReturnType<typeof createPageStore>, 'active' | 'get'>
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-template', () => {
    const { data: document } = toRefs(deps.document)
    const pushHistory = deps.history.commit
    const toast = deps.ui.toast

    /** 画布编辑模式中的模板 id（null = 未在编辑模板） */
    const editingId = ref<null | string>(null)
    const editingPageId = ref<null | string>(null)

    const all = computed(() => document.value.templates ?? [])
    /** 可用模板列表（不含内部资源模板）。 */
    const list = computed(() => all.value.filter((template) => !template.owner))

    const editingTemplate = computed(() => {
      return editingId.value
        ? all.value.find((template) => template.id === editingId.value)
        : undefined
    })

    /** 模板编辑画布容器（与文档页面同构，元素 / 参考线编辑全能力复用） */
    const editingPages = computed(() => {
      return editingTemplate.value
        ? getTemplatePages(editingTemplate.value)
        : []
    })
    /** 模板编辑画布的当前页面；缺省为模板主页。 */
    const editingPage = computed<null | PageNode>(() => {
      return (
        editingPages.value.find((page) => page.id === editingPageId.value) ??
        editingTemplate.value?.page ??
        null
      )
    })

    /** 解析编辑态下模板页（按奇 / 偶页）继承基准模板后的完整模板定义。 */
    function resolveEditingPage(pageId: string): PageTemplate | undefined {
      const template = editingTemplate.value
      if (!template) {
        return undefined
      }

      const pageNumber = pageId === template.evenPage?.id ? 2 : 1
      return resolveTemplateInheritance(document.value, template, pageNumber)
    }

    function getTemplate(id: string): PageTemplate | undefined {
      return all.value.find((template) => template.id === id)
    }

    /** 解析页面应用的模板：缺省解析到内置空白模板，悬空引用为 undefined */
    function resolveFor(
      page: Partial<Pick<PageNode, 'id'>> & Pick<PageNode, 'templateId'>,
      pageNumber?: number,
    ): PageTemplate | undefined {
      return resolveDocumentTemplate(document.value, page, pageNumber)
    }

    /** 页面实际生效的非空白模板（徽标展示 / 覆盖确认的判断依据） */
    function effectiveTemplate(
      page: Partial<Pick<PageNode, 'id'>> & Pick<PageNode, 'templateId'>,
    ): PageTemplate | undefined {
      const template = resolveFor(page)
      return template?.builtin ? undefined : template
    }

    /** 页面有效背景：优先使用模板背景，否则使用模板页面背景 */
    function effectiveBackground(page: PageNode): string {
      const template = resolveFor(page)
      return template ? resolveTemplateBackground(template) : page.background
    }

    /** 统计应用了指定模板的页面数量。 */
    function usageCount(id: string): number {
      return document.value.pages.filter((page) => {
        return (page.templateId ?? BLANK_TEMPLATE_ID) === id
      }).length
    }

    function isContainer(containerId: string): boolean {
      return getByPage(containerId) !== undefined
    }

    function getByPage(pageId: string): PageTemplate | undefined {
      return all.value.find((template) =>
        getTemplatePages(template).some((page) => page.id === pageId),
      )
    }

    function pushTemplate(template: PageTemplate): void {
      if (!document.value.templates) {
        document.value.templates = []
      }
      document.value.templates.push(template)
      pushHistory()
    }

    /** 导入模板；已存在同 id 模板时直接返回既有模板。 */
    function importTemplate(source: PageTemplate): PageTemplate {
      const existing = getTemplate(source.id)
      if (existing) {
        return existing
      }
      const template = cloneDeep(source)
      validateTemplateDependencies(template)
      resolveTemplateInheritance(
        { ...document.value, templates: [...all.value, template] },
        template,
      )
      pushTemplate(template)
      return template
    }

    /** 新建模板：以当前活动页尺寸为基准；指定 id 已被模板或元素容器占用时抛错。 */
    function createTemplateAction(
      options: Partial<Pick<PageTemplate, 'id' | 'name'>> = {},
    ): PageTemplate {
      if (
        options.id &&
        (getTemplate(options.id) ||
          findElementContainer(document.value, options.id))
      ) {
        throw new Error(`Template already exists: ${options.id}`)
      }
      const reference = deps.page.active
      const template = createTemplate(
        options.name ??
          trans('designer.templateStore.newTemplateName', {
            templateNumber: list.value.length,
          }),
        reference
          ? { height: reference.height, width: reference.width }
          : undefined,
      )
      if (options.id !== undefined) {
        template.id = options.id
        template.page.id = options.id
      }
      pushTemplate(template)
      return template
    }

    /** 以当前活动页内容为初始内容新建模板（元素 / 参考线拷贝，重新编号） */
    function createFromPage(pageId?: string): null | PageTemplate {
      const source =
        pageId === undefined ? deps.page.active : deps.page.get(pageId)
      if (!source) {
        return null
      }
      const template = createTemplate(
        trans('designer.templateStore.fromPageTemplateName', {
          pageName: source.name,
        }),
        source,
      )
      template.background = effectiveBackground(source)
      template.page.elements = source.elements.map((node) => {
        const clone = cloneElement(node)
        clone.id = createId('el')
        copyPageExtensions(
          document.value,
          node,
          clone,
          deps.elements ?? elementRegistry,
        )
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
      setTemplateName(template, name.trim())
      pushHistory()
    }

    function updateTemplate(
      id: string,
      patch: Partial<
        Pick<
          PageTemplate,
          | 'background'
          | 'baseTemplateId'
          | 'evenPages'
          | 'facingPages'
          | 'name'
          | 'oddPages'
        >
      >,
      options: MutationOptions = {},
    ): void {
      const template = getTemplate(id)
      if (!template) {
        return
      }
      if (patch.baseTemplateId && getTemplate(patch.baseTemplateId)?.owner) {
        throw new DesignerException(
          trans('core.pageExtensions.internalTemplate'),
          { code: 'template.internal-resource' },
        )
      }
      if (template.owner && patch.facingPages) {
        throw new DesignerException(
          trans('core.pageExtensions.internalTemplate'),
          { code: 'template.internal-resource' },
        )
      }
      if (patch.baseTemplateId !== undefined) {
        const candidate = {
          ...template,
          baseTemplateId: patch.baseTemplateId || undefined,
        }
        resolveTemplateInheritance(document.value, candidate)
        template.baseTemplateId = candidate.baseTemplateId
      }
      if (patch.background !== undefined) {
        template.background = patch.background || undefined
      }
      if (patch.facingPages !== undefined) {
        template.facingPages = patch.facingPages
        template.oddPages = true
        template.evenPages = true
        if (patch.facingPages && !template.evenPage) {
          template.evenPage = createPage(
            template.page.width,
            template.page.height,
            template.name,
            { margins: template.page.margins },
          )
          template.evenPage.id = `${template.id}-even`
        }
      }
      if (patch.oddPages !== undefined) {
        template.oddPages = patch.oddPages
      }
      if (patch.evenPages !== undefined) {
        template.evenPages = patch.evenPages
      }
      if (patch.name !== undefined) {
        setTemplateName(template, patch.name)
      }
      if (
        patch.facingPages !== undefined ||
        patch.oddPages !== undefined ||
        patch.evenPages !== undefined
      ) {
        syncAppliedPageDimensions(template.id)
      }
      if (!options.transient) {
        pushHistory()
      }
    }

    function setTemplateName(template: PageTemplate, name: string): void {
      template.name = name
      template.page.name = name
      if (template.evenPage) {
        template.evenPage.name = name
      }
    }

    /** 删除模板：引用页重置为空白模板语义，子模板解除基准引用；内置与内部资源模板抛领域异常。 */
    function removeTemplate(id: string): void {
      const template = getTemplate(id)
      if (!template) {
        return
      }
      if (template.owner) {
        throw new DesignerException(
          trans('core.pageExtensions.internalTemplate'),
          { code: 'template.internal-resource' },
        )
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
        editingPageId.value = null
      }
      document.value.templates = (document.value.templates ?? []).filter(
        (item) => item.id !== id,
      )
      for (const item of all.value) {
        if (item.baseTemplateId === id) {
          item.baseTemplateId = undefined
        }
      }
      prunePageExtensions(document.value)
      pruneElementGroups(document.value)
      syncAppliedPageDimensions(BLANK_TEMPLATE_ID)
      pushHistory()
    }

    /** 将模板实际页面尺寸同步到所有引用页面，保证画布与模板外观一致。 */
    function syncAppliedPageDimensions(
      templateId?: string,
      pageIds?: Set<string>,
    ): void {
      const updates = resolveAppliedPageDimensions(
        document.value,
        templateId,
        pageIds,
      )
      for (const { dimensions, page } of updates) {
        Object.assign(page, dimensions)
      }
    }

    function resolveAppliedPageDimensions(
      source: PrintDocument,
      templateId?: string,
      pageIds?: Set<string>,
    ): {
      dimensions: PageLayout
      page: PageNode
    }[] {
      const updates: {
        dimensions: PageLayout
        page: PageNode
      }[] = []
      for (const page of source.pages) {
        if (pageIds && !pageIds.has(page.id)) {
          continue
        }
        if (
          templateId &&
          (page.templateId ?? BLANK_TEMPLATE_ID) !== templateId
        ) {
          continue
        }
        const resolved = resolveDocumentTemplate(source, page)
        if (!resolved) {
          continue
        }
        const dimensions = resolvePageLayout(resolved.page)
        updates.push({ dimensions, page })
      }
      return updates
    }

    /** 页面顺序变化后同步对页模板（facingPages）页面的尺寸，奇偶页尺寸可能不同。 */
    function syncPageDimensions(pageIds: string[]): void {
      const facingPageIds = pageIds.filter((id) => {
        const page = document.value.pages.find((page) => page.id === id)
        return (
          page && getTemplate(page.templateId ?? BLANK_TEMPLATE_ID)?.facingPages
        )
      })
      syncAppliedPageDimensions(undefined, new Set(facingPageIds))
    }

    /** 批量应用模板：元素、背景与页面尺寸均实时同步。 */
    function applyToPages(pageIds: string[], templateId: string): void {
      const template = getTemplate(templateId)
      if (
        (!template && templateId !== NO_TEMPLATE_ID) ||
        pageIds.length === 0
      ) {
        return
      }
      if (template?.owner) {
        throw new DesignerException(
          trans('core.pageExtensions.internalTemplate'),
          { code: 'template.internal-resource' },
        )
      }
      const idSet = new Set(pageIds)
      const candidate = {
        ...document.value,
        pages: document.value.pages.map((page) => {
          return idSet.has(page.id) ? { ...page, templateId } : page
        }),
      }
      resolveAppliedPageDimensions(candidate, undefined, idSet)
      for (const page of document.value.pages) {
        if (idSet.has(page.id)) {
          page.templateId = templateId
          const resolved = resolveDocumentTemplate(document.value, page)
          if (resolved) {
            Object.assign(page, resolvePageLayout(resolved.page))
          }
        }
      }
      pushHistory()
    }

    function enterEdit(id: string): void {
      if (!getTemplate(id)) {
        return
      }
      editingId.value = id
      editingPageId.value = getTemplate(id)?.page.id ?? null
    }

    function activatePage(pageId: string): void {
      if (editingPages.value.some((page) => page.id === pageId)) {
        editingPageId.value = pageId
      }
    }

    /** 修改模板页设置，并把模板实际页面尺寸同步到引用页面。 */
    function updatePage(pageId: string, patch: EditingPagePatch): void {
      const template = getByPage(pageId)
      const page = template
        ? getTemplatePages(template).find((item) => item.id === pageId)
        : undefined
      if (!page) {
        return
      }
      const layout = resolvePageLayout({ ...page, ...patch })
      if (template) {
        const candidate = {
          ...document.value,
          templates: all.value.map((item) => {
            if (item.id !== template.id) {
              return item
            }
            return {
              ...item,
              evenPage:
                item.evenPage?.id === pageId
                  ? { ...item.evenPage, ...patch }
                  : item.evenPage,
              page:
                item.page.id === pageId
                  ? { ...item.page, ...patch }
                  : item.page,
            }
          }),
        }
        resolveAppliedPageDimensions(candidate, template.id)
      }
      Object.assign(page, patch, layout)
      if (template) {
        syncAppliedPageDimensions(template.id)
      }
      if (template && patch.name !== undefined) {
        setTemplateName(template, patch.name)
      }
      pushHistory()
    }

    function exitEdit(): void {
      editingId.value = null
      editingPageId.value = null
    }

    /** 把页面与模板脱离：模板元素与背景拷贝进页面，改用空白模板语义。 */
    function detach(pageId: string): void {
      const page = document.value.pages.find((item) => item.id === pageId)
      if (!page) {
        return
      }
      const template = resolveFor(page)
      if (!template) {
        return
      }
      const inherited = template.page.elements.map((node) => {
        const copy = cloneElement(node)
        copy.id = createId('el')
        copyPageExtensions(
          document.value,
          node,
          copy,
          deps.elements ?? elementRegistry,
        )
        return copy
      })
      page.elements.unshift(...inherited)
      page.background = resolveTemplateBackground(template)
      page.templateId = NO_TEMPLATE_ID
      pushHistory()
    }

    return {
      activatePage,
      applyToPages,
      create: createTemplateAction,
      createFromPage,
      detach,
      editingId,
      editingPage,
      editingPages,
      editingTemplate,
      effectiveBackground: computed(() => effectiveBackground),
      effectiveTemplate: computed(() => effectiveTemplate),
      enterEdit,
      exitEdit,
      get: computed(() => getTemplate),
      getByPage: computed(() => getByPage),
      import: importTemplate,
      isContainer: computed(() => isContainer),
      list,
      remove: removeTemplate,
      rename: renameTemplate,
      resolveEditingPage: computed(() => resolveEditingPage),
      resolveFor: computed(() => resolveFor),
      syncPageDimensions,
      update: updateTemplate,
      updatePage,
      usageCount: computed(() => usageCount),
    }
  })()
}

import { computed, nextTick, ref, watch } from 'vue'

import type { PrintDocument } from '../../../core/types'
import type { RenderExecutionOptions } from '../../../parser'
import type { EditorContext } from '../../context/editor-context'
import type { TemplateLibraryEntry } from '../../template-library/types'

import { buildSampleInput } from '../../../core/data-source'
import { usePreviewRenderer } from './use-preview-renderer'
import { usePreviewViewport } from './use-preview-viewport'

/**
 * 模板库预览：选中条目后按需加载文档并渲染示例数据预览。
 * 文档按条目缓存（WeakMap），同一来源刷新后自然失效；
 * 复用预览渲染器（竞态守卫 / 中止 / 错误上报）与预览视口（fit 缩放、页面提取）。
 */
export function useTemplatePreview(ctx: EditorContext) {
  const frameRef = ref<HTMLIFrameElement | null>(null)
  const selectedEntry = ref<TemplateLibraryEntry>()
  const loadedDocument = ref<PrintDocument>()
  const documents = new WeakMap<TemplateLibraryEntry, PrintDocument>()

  const renderer = usePreviewRenderer({
    capture(error) {
      return ctx.errors.capture(error, { source: 'templateLibrary.preview' })
    },
    frame: frameRef,
    render: renderSelected,
  })
  const viewport = usePreviewViewport(frameRef)

  async function ensureDocument(
    entry: TemplateLibraryEntry,
  ): Promise<PrintDocument> {
    const cached = documents.get(entry)
    if (cached) {
      return cached
    }

    const document = await entry.load()
    documents.set(entry, document)
    return document
  }

  /** 渲染回调：加载条目文档后以示例数据渲染；过期选择直接放弃 */
  async function renderSelected(
    _input: Record<string, unknown>,
    execution?: RenderExecutionOptions,
  ): Promise<{ html: string; warnings: string[] }> {
    const entry = selectedEntry.value
    if (!entry) {
      return { html: '', warnings: [] }
    }

    const document = await ensureDocument(entry)
    if (execution?.signal?.aborted || selectedEntry.value !== entry) {
      return { html: '', warnings: [] }
    }

    loadedDocument.value = document
    return ctx
      .store()
      .rendering.html(
        document,
        buildSampleInput(document),
        undefined,
        execution,
      )
  }

  function renderActive(): void {
    renderer.invalidate()
    viewport.reset()
    void renderer.renderPreview({})
  }

  function select(entry: TemplateLibraryEntry): void {
    if (selectedEntry.value === entry) {
      return
    }

    selectedEntry.value = entry
    loadedDocument.value = undefined
    renderActive()
  }

  /** 重新渲染当前选中条目（预览失败后的重试入口） */
  function retry(): void {
    if (!selectedEntry.value) {
      return
    }
    renderActive()
  }

  function reset(): void {
    selectedEntry.value = undefined
    loadedDocument.value = undefined
    renderer.invalidate()
    viewport.reset()
  }

  // 渲染完成后从 iframe 提取页面并应用 fit 缩放（同预览对话框的手动同步模式）
  watch(renderer.loading, async (value) => {
    if (value) {
      viewport.ready.value = false
      return
    }
    if (renderer.renderError.value || !selectedEntry.value) {
      return
    }

    try {
      await nextTick()
      if (!renderer.loading.value && selectedEntry.value) {
        viewport.onFrameLoad()
      }
    } catch (error) {
      await ctx.errors.capture(error, { source: 'templateLibrary.preview' })
    }
  })

  return {
    currentPage: viewport.currentPage,
    fitMode: viewport.fitMode,
    frameRef,
    loadedDocument,
    loading: renderer.loading,
    pageCount: computed(() => viewport.pages.value.length),
    ready: viewport.ready,
    renderError: renderer.renderError,
    reset,
    retry,
    select,
    selectedEntry,
    selectPage: viewport.selectPage,
    setFitMode: viewport.setFitMode,
    setZoom: viewport.setZoom,
    zoom: viewport.zoom,
  }
}

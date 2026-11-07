import type { EditorContext } from '@/designer/context/editor-context'
import type { RenderExecutionOptions } from '@/parser'
/**
 * 文档级动作：新建 / 打开 / 保存 JSON，导出 HTML / PDF，打印与预览。
 * 所有输出动作都通过解析器完成，设计器本身不产生任何输出格式。
 * 打印链路统一走 renderPrintTemplate：先按打印输入（默认示例数据）展开
 * 数据绑定与循环区块，再交给 HTML / PDF 解析器。
 */

import { buildSampleInput } from '@/core/data-source'
import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import { downloadBlob, downloadText, printHtml } from './file-service'

export function useDocumentActions(ctx: EditorContext) {
  const store = ctx.store()

  /** 打印输入：调用方未提供时回退到数据源示例数据（无示例则按 schema 生成占位值） */
  function resolveInput(
    input?: Record<string, unknown>,
  ): Record<string, unknown> {
    return input ?? buildSampleInput(store.document.data)
  }

  /** 绑定取值失败等告警统一提示（不打断流程） */
  function warnOnce(warnings: string[], action: string): void {
    if (warnings.length > 0) {
      store.ui.toast(
        trans('designer.documentActions.bindingWarningsMessage', {
          actionName: action,
          count: warnings.length,
        }),
      )
      console.warn(
        trans('designer.documentActions.bindingWarningsDetail', {
          actionName: action,
          warnings: warnings.join('\n'),
        }),
      )
    }
  }

  async function saveJson(): Promise<void> {
    if (store.document.hasSaveHandler) {
      await store.document.save()
      return
    }
    const json = JSON.stringify(store.document.data, null, 2)
    downloadText(
      `${store.document.data.name || trans('designer.documentActions.defaultFilename')}.json`,
      json,
    )
    store.ui.toast(
      trans('designer.documentActions.documentSavedMessage'),
      'success',
    )
  }

  /**
   * 打开本地 JSON 文档：解析 / 校验失败直接上抛（loadDocumentJson →
   * deserializeDocument 抛 DesignerException）。FileReader 回调中的异常
   * 显式汇入当前上下文的错误运行时。
   */
  function openJson(): void {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) {
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        try {
          store.document.loadJson(String(reader.result))
        } catch (error) {
          void ctx.errors.capture(error, { source: 'file.read' })
        }
      }
      reader.onerror = () => {
        const error = new DesignerException(
          trans('designer.documentActions.fileReadFailed', {
            fileName: file.name,
          }),
          {
            code: 'file.read-failed',
          },
        )
        void ctx.errors.capture(error, { source: 'file.read' })
      }
      reader.readAsText(file)
    }
    input.click()
  }

  async function exportHtml(input?: Record<string, unknown>): Promise<void> {
    const { html, warnings } = await store.rendering.html(
      store.document.data,
      resolveInput(input),
    )
    downloadText(
      `${store.document.data.name || trans('designer.documentActions.defaultFilename')}.html`,
      html,
      'text/html',
    )
    warnOnce(warnings, trans('designer.documentActions.exportHtmlAction'))
    store.ui.toast(
      trans('designer.documentActions.htmlExportedMessage'),
      'success',
    )
  }

  async function exportPdf(input?: Record<string, unknown>): Promise<void> {
    store.ui.toast(trans('designer.documentActions.generatingPdfMessage'))
    const { blob, warnings } = await store.rendering.pdf(
      store.document.data,
      resolveInput(input),
    )
    downloadBlob(
      `${store.document.data.name || trans('designer.documentActions.defaultFilename')}.pdf`,
      blob,
    )
    warnOnce(warnings, trans('designer.documentActions.exportPdfAction'))
    store.ui.toast(
      trans('designer.documentActions.pdfExportedMessage'),
      'success',
    )
  }

  async function printDocument(input?: Record<string, unknown>): Promise<void> {
    const { html, warnings } = await store.rendering.html(
      store.document.data,
      resolveInput(input),
    )
    warnOnce(warnings, trans('designer.documentActions.printAction'))
    if (ctx.output) {
      await ctx.output.print(html)
    } else {
      await printHtml(html)
    }
  }

  /** 预览渲染：返回 HTML 与展开告警，供预览对话框展示 */
  async function renderPreviewHtml(
    input?: Record<string, unknown>,
    execution?: RenderExecutionOptions,
  ): Promise<{ html: string; warnings: string[] }> {
    return store.rendering.html(
      store.document.data,
      resolveInput(input),
      undefined,
      execution,
    )
  }

  function clearActivePage(): void {
    const page = store.page.active
    if (!page || page.elements.length === 0) {
      return
    }
    store.element.removeIds(page.elements.map((node) => node.id))
  }

  return {
    clearActivePage,
    exportHtml,
    exportPdf,
    openJson,
    printDocument,
    renderPreviewHtml,
    saveJson,
  }
}

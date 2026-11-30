import { promiseTimeout } from '@vueuse/core'
import { nextTick } from 'vue'
/**
 * 文档级动作：新建 / 打开 / 保存 JSON，导出 HTML / PDF，打印与预览。
 * 所有输出动作都通过解析器完成，设计器本身不产生任何输出格式。
 * 打印链路统一走 renderPrintTemplate：先按打印输入（默认示例数据）展开
 * 数据绑定与循环区块，再交给 HTML / PDF 解析器。
 */

import type { RenderExecutionOptions } from '../../parser'
import type { EditorContext } from '../context/editor-context'

import { buildSampleInput } from '../../core/data-source'
import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'
import { pickFile, readFile } from './file-reader'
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
    const document = store.document.getDocument()
    const json = JSON.stringify(document, null, 2)
    downloadText(
      `${document.name || trans('designer.documentActions.defaultFilename')}.json`,
      json,
    )
    store.ui.toast(
      trans('designer.documentActions.documentSavedMessage'),
      'success',
    )
  }

  async function openJson(): Promise<void> {
    const file = await pickFile('.json,application/json')
    if (!file) {
      return
    }
    let json: string
    try {
      json = await readFile(file, 'text')
    } catch (cause) {
      throw new DesignerException(
        trans('designer.documentActions.fileReadFailed', {
          fileName: file.name,
        }),
        { cause, code: 'file.read-failed' },
      )
    }
    store.document.loadJson(json)
  }

  async function showExportCompletion(): Promise<void> {
    store.ui.completeExportDialog()
    await nextTick()
    await promiseTimeout(1000)
  }

  async function runExport<Result extends { warnings: string[] }>(
    format: 'html' | 'pdf',
    render: () => Promise<Result>,
    download: (result: Result, filename: string) => void,
  ): Promise<void> {
    if (store.rendering.active || store.ui.exportDialog) {
      return
    }

    const filename =
      store.document.data.name ||
      trans('designer.documentActions.defaultFilename')
    store.ui.openExportDialog(format)

    try {
      const result = await render()
      await showExportCompletion()
      download(result, filename + '.' + format)
      const actionKey =
        format === 'html' ? 'exportHtmlAction' : 'exportPdfAction'
      const messageKey =
        format === 'html' ? 'htmlExportedMessage' : 'pdfExportedMessage'
      warnOnce(result.warnings, trans('designer.documentActions.' + actionKey))
      store.ui.toast(trans('designer.documentActions.' + messageKey), 'success')
    } finally {
      store.ui.finishExportDialog()
    }
  }

  async function exportHtml(input?: Record<string, unknown>): Promise<void> {
    await runExport(
      'html',
      () => store.rendering.html(store.document.data, resolveInput(input)),
      (result, filename) => downloadText(filename, result.html, 'text/html'),
    )
  }

  function cancelExport(): void {
    store.rendering.cancel()
  }

  function pauseExport(): void {
    store.rendering.pause()
  }

  function resumeExport(): void {
    store.rendering.resume()
  }

  async function exportPdf(input?: Record<string, unknown>): Promise<void> {
    await runExport(
      'pdf',
      () => store.rendering.pdf(store.document.data, resolveInput(input)),
      (result, filename) => downloadBlob(filename, result.blob),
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
      await printHtml(html, store.config.data.rendering.imageLoadTimeoutMs)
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
    cancelExport,
    clearActivePage,
    exportHtml,
    exportPdf,
    openJson,
    pauseExport,
    printDocument,
    renderPreviewHtml,
    resumeExport,
    saveJson,
  }
}

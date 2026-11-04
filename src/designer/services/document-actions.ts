/**
 * 文档级动作：新建 / 打开 / 保存 JSON，导出 HTML / PDF，打印与预览。
 * 所有输出动作都通过解析器完成，设计器本身不产生任何输出格式。
 * 打印链路统一走 renderPrintTemplate：先按打印输入（默认示例数据）展开
 * 数据绑定与循环区块，再交给 HTML / PDF 解析器。
 */

import { buildSampleInput } from '@/core/data-source'
import { useEditorStore } from '@/designer/stores/editor-store'
import { renderPrintTemplate, renderPrintTemplatePdf } from '@/parser'

import { downloadBlob, downloadText, printHtml } from './file-service'

export function useDocumentActions() {
  const store = useEditorStore()

  /** 打印输入：调用方未提供时回退到数据源示例数据（无示例则按 schema 生成占位值） */
  function resolveInput(
    input?: Record<string, unknown>,
  ): Record<string, unknown> {
    return input ?? buildSampleInput(store.document)
  }

  /** 绑定取值失败等告警统一提示（不打断流程） */
  function warnOnce(warnings: string[], action: string): void {
    if (warnings.length > 0) {
      store.toast(
        `${action}完成，但有 ${warnings.length} 条绑定警告（详见控制台）`,
      )
      console.warn(`[${action}] 绑定告警:\n${warnings.join('\n')}`)
    }
  }

  function saveJson(): void {
    const json = JSON.stringify(store.document, null, 2)
    downloadText(`${store.document.name || '未命名模板'}.json`, json)
    store.toast('已保存 JSON 文档', 'success')
  }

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
          store.loadDocumentJson(String(reader.result))
        } catch (error) {
          store.toast(
            `打开失败：${error instanceof Error ? error.message : '不是有效的文档'}`,
            'error',
          )
        }
      }
      reader.readAsText(file)
    }
    input.click()
  }

  async function exportHtml(input?: Record<string, unknown>): Promise<void> {
    try {
      const { html, warnings } = await renderPrintTemplate(
        store.document,
        resolveInput(input),
      )
      downloadText(
        `${store.document.name || '未命名模板'}.html`,
        html,
        'text/html',
      )
      warnOnce(warnings, '导出 HTML')
      store.toast('已导出 HTML（可直接浏览器打开打印）', 'success')
    } catch (error) {
      store.toast(
        `导出 HTML 失败：${error instanceof Error ? error.message : '未知错误'}`,
        'error',
      )
    }
  }

  async function exportPdf(input?: Record<string, unknown>): Promise<void> {
    try {
      store.toast('正在生成 PDF…')
      const { blob, warnings } = await renderPrintTemplatePdf(
        store.document,
        resolveInput(input),
      )
      downloadBlob(`${store.document.name || '未命名模板'}.pdf`, blob)
      warnOnce(warnings, '导出 PDF')
      store.toast('已导出 PDF', 'success')
    } catch (error) {
      store.toast(
        `导出 PDF 失败：${error instanceof Error ? error.message : '未知错误'}`,
        'error',
      )
    }
  }

  async function printDocument(input?: Record<string, unknown>): Promise<void> {
    try {
      const { html, warnings } = await renderPrintTemplate(
        store.document,
        resolveInput(input),
      )
      warnOnce(warnings, '打印')
      printHtml(html)
    } catch (error) {
      store.toast(
        `打印失败：${error instanceof Error ? error.message : '未知错误'}`,
        'error',
      )
    }
  }

  /** 预览渲染：返回 HTML 与展开告警，供预览对话框展示 */
  async function renderPreviewHtml(
    input?: Record<string, unknown>,
  ): Promise<{ html: string; warnings: string[] }> {
    return renderPrintTemplate(store.document, resolveInput(input))
  }

  function clearActivePage(): void {
    const page = store.activePage
    if (!page || page.elements.length === 0) {
      return
    }
    store.removeIds(page.elements.map((node) => node.id))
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

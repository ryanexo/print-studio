import type { RenderExecutionOptions } from '../render-runtime'
import type {
  RenderWorkerRequest,
  RenderWorkerResponse,
} from './worker-protocol'

import { createBuiltinElementRegistry } from '../../elements'
import { i18n } from '../../locales/runtime'
import { HtmlParser } from '../html/html-parser'
import { prepareDocument } from '../prepare-document'
import { serializeRenderError } from './worker-protocol'

const elements = createBuiltinElementRegistry()
const parser = new HtmlParser(elements)

/**
 * worker 端渲染请求处理入口：注入请求携带的翻译资源后，按任务类型返回
 * 准备后的文档（`prepare`）或完整 HTML（`html`）。
 *
 * 渲染过程中的告警随成功输出返回；任何异常都序列化为失败响应，
 * 保证 worker 以可结构化克隆的消息回传。
 *
 * @param request - 主线程发来的渲染请求。
 * @param execution - 渲染执行选项：进度回调与暂停等待钩子。
 */
export async function handleRenderWorkerRequest(
  request: RenderWorkerRequest,
  execution: RenderExecutionOptions = {},
): Promise<RenderWorkerResponse> {
  try {
    i18n.global.setLocaleMessage(
      request.locale.fallback,
      request.locale.fallbackMessages,
    )
    i18n.global.setLocaleMessage(request.locale.name, request.locale.messages)
    i18n.global.locale.value = request.locale.name
    await execution.waitIfPaused?.()
    const result = prepareDocument(
      request.task.document,
      request.task.input,
      elements,
    )
    await execution.waitIfPaused?.()
    if (request.task.kind === 'prepare') {
      return {
        id: request.id,
        ok: true,
        output: { ...result, kind: 'prepare' },
      }
    }
    const html = await parser.parse(result.document, {
      ...request.task.options,
      onProgress: execution.onProgress,
      onWarning(message) {
        result.warnings.push(message)
      },
      waitIfPaused: execution.waitIfPaused,
    })
    await execution.waitIfPaused?.()
    return {
      id: request.id,
      ok: true,
      output: { html, kind: 'html', warnings: result.warnings },
    }
  } catch (error) {
    return { error: serializeRenderError(error), id: request.id, ok: false }
  }
}

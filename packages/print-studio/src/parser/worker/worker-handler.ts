import { createBuiltinElementRegistry } from '@/elements'
import { i18n } from '@/locales/runtime'

import type { RenderExecutionOptions } from '../render-runtime'
import type {
  RenderWorkerRequest,
  RenderWorkerResponse,
} from './worker-protocol'

import { HtmlParser } from '../html/html-parser'
import { prepareDocument } from '../prepare-document'
import { serializeRenderError } from './worker-protocol'

const elements = createBuiltinElementRegistry()
const parser = new HtmlParser(elements)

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

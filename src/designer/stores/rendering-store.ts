import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { onScopeDispose, ref, watch } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { PrintDocument } from '@/core/types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'
import type { RenderExecution } from '@/parser/render-runtime'
import type { ParserRegistry } from '@/parser/types'

import { createRenderRuntime } from '@/parser'

import type { createConfigStore } from './config-store'

export function createRenderingStore(deps: {
  config: Pick<ReturnType<typeof createConfigStore>, 'data'>
  elements?: ElementRegistry
  parsers?: ParserRegistry
}) {
  return defineStore('editor-rendering', () => {
    const lastExecution = ref<null | RenderExecution>(null)
    const runtime = createRenderRuntime({
      config: () => deps.config.data.rendering,
      elements: deps.elements,
      parsers: deps.parsers,
      snapshot: cloneDeep,
    })

    async function html(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: HtmlParseOptions,
      execution?: RenderExecutionOptions,
    ) {
      const result = await runtime.html(
        cloneDeep(document),
        input === undefined ? undefined : cloneDeep(input),
        options,
        execution,
      )
      lastExecution.value = result.execution
      return result
    }

    async function pdf(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: PdfParseOptions,
      execution?: RenderExecutionOptions,
    ) {
      const result = await runtime.pdf(
        cloneDeep(document),
        input === undefined ? undefined : cloneDeep(input),
        options,
        execution,
      )
      lastExecution.value = result.execution
      return result
    }

    watch(
      () => deps.config.data.rendering.worker,
      (enabled) => {
        if (!enabled) {
          runtime.dispose()
        }
      },
      { flush: 'sync' },
    )
    onScopeDispose(runtime.dispose)

    return { html, lastExecution, pdf }
  })()
}

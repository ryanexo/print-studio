import { cloneDeep } from 'es-toolkit'

import type { ErrorRuntime } from '@/components/error-fallback/core'
import type { RuntimeConfigOptions } from '@/core/runtime-config'
import type { PrintDocument } from '@/core/types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'

import { createErrorRuntime } from '@/components/error-fallback/core'
import { createRuntimeConfig } from '@/core/runtime-config'
import { builtinElements } from '@/elements'
import { createRenderRuntime } from '@/parser'

import type { BrowserOutputOptions } from './browser-output'
import type { RegistryOptions } from './registries'

import { createBrowserOutput } from './browser-output'
import { createDocumentOutput } from './document-output'
import { createRegistries } from './registries'

export interface PrinterOptions extends RegistryOptions, RuntimeConfigOptions {
  errors?: ErrorRuntime
}

export function createPrinter(options: PrinterOptions = {}) {
  const config = createRuntimeConfig(options)
  const errors = options.errors ?? createErrorRuntime()
  const { elements, parsers, releaseResourceLocales } = createRegistries({
    ...options,
    builtinElements: options.elements ? [] : builtinElements,
  })
  const runtime = createRenderRuntime({
    config: () => config.rendering,
    elements,
    parsers,
    snapshot: cloneDeep,
  })
  const browser = createBrowserOutput(() => config.rendering.imageLoadTimeoutMs)
  let disposed = false
  const output = createDocumentOutput(runtime, browser, () => {
    if (disposed) {
      throw new Error('Print renderer has been disposed')
    }
  })

  async function execute<Result>(
    source: string,
    operation: () => Promise<Result>,
  ): Promise<Result> {
    if (disposed) {
      throw new Error('Print renderer has been disposed')
    }
    try {
      return await operation()
    } catch (error) {
      await errors.capture(error, { source })
      throw error
    }
  }

  function toHTML(
    template: PrintDocument,
    data: Record<string, unknown>,
    parseOptions?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return execute('runtime.html', () =>
      output.toHTML(
        cloneDeep(template),
        cloneDeep(data),
        parseOptions,
        execution,
      ),
    )
  }

  function toPDF(
    template: PrintDocument,
    data: Record<string, unknown>,
    parseOptions?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return execute('runtime.pdf', () =>
      output.toPDF(
        cloneDeep(template),
        cloneDeep(data),
        parseOptions,
        execution,
      ),
    )
  }

  function preview(
    template: PrintDocument,
    data: Record<string, unknown>,
    outputOptions?: BrowserOutputOptions,
  ) {
    return execute('runtime.preview', () =>
      output.preview(cloneDeep(template), cloneDeep(data), outputOptions),
    )
  }

  function print(
    template: PrintDocument,
    data: Record<string, unknown>,
    outputOptions?: BrowserOutputOptions,
  ) {
    return execute('runtime.print', () =>
      output.print(cloneDeep(template), cloneDeep(data), outputOptions),
    )
  }

  function dispose(): void {
    if (disposed) {
      return
    }
    disposed = true
    runtime.dispose()
    browser.dispose()
    releaseResourceLocales()
  }

  return { dispose, elements, errors, parsers, preview, print, toHTML, toPDF }
}

export type Printer = ReturnType<typeof createPrinter>

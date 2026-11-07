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
import { createRenderRuntime } from '@/parser'

import type { BrowserOutputOptions } from './browser-output'
import type { RegistryOptions } from './registries'

import { createBrowserOutput } from './browser-output'
import { createRegistries } from './registries'

export interface PrintStudioOptions
  extends RegistryOptions, RuntimeConfigOptions {
  errors?: ErrorRuntime
}

export function createPrintStudio(options: PrintStudioOptions = {}) {
  const config = createRuntimeConfig(options)
  const errors = options.errors ?? createErrorRuntime()
  const registries = createRegistries(options)
  const runtime = createRenderRuntime({
    ...registries,
    config: () => config.rendering,
    snapshot: cloneDeep,
  })
  const browser = createBrowserOutput()
  let disposed = false

  async function execute<Result>(
    source: string,
    operation: () => Promise<Result>,
  ): Promise<Result> {
    if (disposed) {
      throw new Error('Print studio has been disposed')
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
      runtime.html(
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
      runtime.pdf(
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
    return execute('runtime.preview', async () => {
      const result = await runtime.html(
        cloneDeep(template),
        cloneDeep(data),
        undefined,
        { signal: outputOptions?.signal },
      )
      const handle = await browser.preview(result.html, outputOptions)
      return { ...handle, warnings: [...result.warnings, ...handle.warnings] }
    })
  }

  function print(
    template: PrintDocument,
    data: Record<string, unknown>,
    outputOptions?: BrowserOutputOptions,
  ) {
    return execute('runtime.print', async () => {
      const result = await runtime.html(
        cloneDeep(template),
        cloneDeep(data),
        undefined,
        { signal: outputOptions?.signal },
      )
      const warnings = await browser.print(result.html, outputOptions)
      return { warnings: [...result.warnings, ...warnings] }
    })
  }

  function dispose(): void {
    if (disposed) {
      return
    }
    disposed = true
    runtime.dispose()
    browser.dispose()
  }

  return { dispose, errors, ...registries, preview, print, toHTML, toPDF }
}

export type PrintStudio = ReturnType<typeof createPrintStudio>

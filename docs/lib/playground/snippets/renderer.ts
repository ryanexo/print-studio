import { createErrorRuntime } from '@printstack/print-studio'
import type { PrintFont } from '@printstack/print-studio'
import { deserializeDocument } from '@printstack/print-studio/core'
import { builtinElements, createPrinter } from '@printstack/print-studio/printer'
import type { PrintRenderer, PrintRendererOptions } from '@printstack/print-studio/printer'

export async function renderTemplate(
  source: unknown,
  input: Record<string, unknown>,
  fonts: PrintFont[] = [],
) {
  const options: PrintRendererOptions = {
    builtinElements,
    errors: createErrorRuntime({
      report(event) {
        console.error('输出失败', event.context.source, event.error)
      },
    }),
    rendering: { fonts, worker: false, workerTimeoutMs: 60000 },
  }
  const renderer: PrintRenderer = createPrinter(options)

  try {
    const { document: template, skippedTypes } = deserializeDocument(
      source,
      renderer.elements,
    )
    const html = await renderer.toHTML(template, input, { title: '订单打印' })
    const pdf = await renderer.toPDF(template, input, {
      rasterPxPerMm: 300 / 25.4,
    })
    return { html, pdf, skippedTypes }
  } finally {
    renderer.dispose()
  }
}

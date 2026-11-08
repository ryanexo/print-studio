import { createErrorRuntime } from 'print-studio'
import { deserializeDocument } from 'print-studio/core'
import { createPrintRenderer } from 'print-studio/runtime'
import type { PrintRenderer, PrintRendererOptions } from 'print-studio/runtime'

export async function renderTemplate(
  source: unknown,
  input: Record<string, unknown>,
) {
  const options: PrintRendererOptions = {
    errors: createErrorRuntime({
      report(event) {
        console.error('输出失败', event.context.source, event.error)
      },
    }),
    rendering: { worker: false, workerTimeoutMs: 60000 },
  }
  const renderer: PrintRenderer = createPrintRenderer(options)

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

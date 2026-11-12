import type { PrintDocument } from '../src/core/types'

import { buildSampleInput } from '../src/core/data-source'
import { createPrintRenderer } from '../src/runtime/print-renderer'

async function render(
  format: 'html' | 'pdf',
  document: PrintDocument,
  input?: Record<string, unknown>,
) {
  const renderer = createPrintRenderer()
  try {
    const data = input ?? buildSampleInput(document)
    if (format === 'html') {
      const result = await renderer.toHTML(document, data)
      return { content: result.html, warnings: result.warnings }
    }
    const result = await renderer.toPDF(document, data)
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
    }
    return { content: btoa(binary), warnings: result.warnings }
  } finally {
    renderer.dispose()
  }
}

Object.assign(window, { renderServerDocument: render })

import { createPrinter } from '@printstack/print-studio/printer'
import { deserializeDocument } from '@printstack/print-studio/core'

export interface PdfFile {
  blob: Blob
  name: string
}

declare global {
  interface Window {
    __pgOutput?: {
      pdf?: () => Promise<Blob | PdfFile[]>
      print?: () => Promise<void>
    }
  }
}

export function showPrintPreview(html: string) {
  const preview = document.createElement('iframe')
  preview.title = '打印成品'
  preview.style.cssText = 'display:block;width:100%;height:100dvh;border:0'
  preview.srcdoc = html
  document.body.replaceChildren(preview)
}

export async function renderTemplate(
  template: unknown,
  input: Record<string, unknown>,
  batch?: { input: Record<string, unknown>; name: string }[],
) {
  const printer = createPrinter()
  window.addEventListener('pagehide', () => printer.dispose(), { once: true })
  const { document: printDocument, skippedTypes } = deserializeDocument(
    template,
    printer.elements,
  )
  if (skippedTypes.length) console.warn('未注册的元素：', skippedTypes)

  const { html, warnings } = await printer.toHTML(printDocument, input)
  showPrintPreview(html)
  for (const warning of warnings) console.warn(warning)

  window.__pgOutput = {
    print: async () => {
      await printer.print(printDocument, input)
    },
    pdf: async () => {
      if (!batch) return (await printer.toPDF(printDocument, input)).blob
      const files: PdfFile[] = []
      for (const job of batch) {
        const { blob, warnings } = await printer.toPDF(printDocument, job.input)
        for (const warning of warnings) console.warn(job.name, warning)
        files.push({ blob, name: job.name })
      }
      return files
    },
  }
}

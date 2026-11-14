import type { DesignStudio, PreviewHandle } from '@printstack/print-studio'

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportFiles(
  studio: DesignStudio,
  input: Record<string, unknown>,
) {
  downloadBlob(
    new Blob([studio.export.json()], { type: 'application/json' }),
    'template.json',
  )
  const html = await studio.toHTML(input, { title: '订单打印' })
  downloadBlob(
    new Blob([html.html], { type: 'text/html;charset=utf-8' }),
    'order.html',
  )
  const pdf = await studio.toPDF(input, { rasterPxPerMm: 300 / 25.4 })
  downloadBlob(pdf.blob, 'order.pdf')
  return [...html.warnings, ...pdf.warnings]
}

export async function importFile(
  studio: DesignStudio,
  file: File,
): Promise<void> {
  let json: string
  try {
    json = await file.text()
  } catch (error) {
    await studio.errors.capture(error, { source: 'business.readTemplateFile' })
    throw error
  }
  studio.document.loadJson(json)
}

export function createPreviewController(
  studio: DesignStudio,
  container?: HTMLElement,
) {
  let current: PreviewHandle | undefined
  let pending: AbortController | undefined
  let generation = 0

  async function show(
    input: Record<string, unknown>,
    mode: 'iframe' | 'designer' = 'iframe',
    target: HTMLElement | undefined = container,
  ) {
    generation += 1
    const request = generation
    pending?.abort()
    current?.close()
    current = undefined
    const controller = new AbortController()
    pending = controller
    try {
      const handle = await studio.preview(input, {
        mode,
        container: target,
        signal: controller.signal,
        timeoutMs: 30000,
      })
      if (request !== generation) {
        handle.close()
        return undefined
      }
      current = handle
      return handle.warnings
    } finally {
      if (request === generation) {
        pending = undefined
      }
    }
  }

  function close() {
    generation += 1
    pending?.abort()
    pending = undefined
    current?.close()
    current = undefined
  }

  return { show, close }
}

export async function exportBatch(
  studio: DesignStudio,
  orders: Record<string, unknown>[],
) {
  const results: { blob: Blob; warnings: string[] }[] = []
  for (const input of orders) {
    const result = await studio.export.pdf(input)
    results.push({ blob: result.blob, warnings: result.warnings })
  }
  return results
}

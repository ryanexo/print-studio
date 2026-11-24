import { deserializeDocument } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'

/** 在隔离的浏览器窗口中把模板和数据转换为打印 HTML。 */
async function renderPrintDocument(
  raw: unknown,
  input: Record<string, unknown>,
) {
  const printer = createPrinter()
  try {
    const { document, skippedTypes } = deserializeDocument(
      raw,
      printer.elements,
    )
    if (skippedTypes.length > 0) {
      throw new Error(`Unsupported element types: ${skippedTypes.join(', ')}`)
    }
    const result = await printer.toHTML(document, input)
    const parsed = new DOMParser().parseFromString(result.html, 'text/html')
    await Promise.all(
      Array.from(parsed.images).map(async (image) => {
        if (image.src.startsWith('data:')) {
          return
        }
        const response = await fetch(image.src)
        if (!response.ok) {
          throw new Error('Image resource could not be loaded')
        }
        const blob = await response.blob()
        if (blob.size > 5 * 1024 * 1024 || !blob.type.startsWith('image/')) {
          throw new Error('Invalid image resource')
        }
        image.src = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onerror = () =>
            reject(new Error('Image resource could not be read'))
          reader.onload = () => resolve(String(reader.result))
          reader.readAsDataURL(blob)
        })
      }),
    )
    return {
      content: `<!doctype html>${parsed.documentElement.outerHTML}`,
      warnings: result.warnings,
    }
  } finally {
    printer.dispose()
  }
}

Object.assign(window, { renderPrintDocument })

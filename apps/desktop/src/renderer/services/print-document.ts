import type { PrintSettings } from '@printstack/bridge'

import { DEFAULT_PRINT_LIMITS } from '@printstack/bridge'
import { createPrinter } from '@printstack/print-studio'

import {
  composePrintHtml,
  PrintHtmlPageLimitError,
  PrintHtmlPageSelectionError,
} from './print-html-layout'

/** 将图片转为内联资源，供后续的隔离打印窗口使用。 */
async function inlineImage(image: HTMLImageElement): Promise<void> {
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
    reader.onerror = () => reject(new Error('Image resource could not be read'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(blob)
  })
}

/** 将模板与数据转换为内联图片的打印 HTML。 */
export async function renderPrintDocument(
  raw: unknown,
  input: Record<string, unknown>,
  settings: PrintSettings = {},
  maxPages = DEFAULT_PRINT_LIMITS.maxPages,
) {
  const printer = createPrinter()
  try {
    const { document, skippedTypes } = printer.document.normalize(raw)
    if (skippedTypes.length > 0) {
      throw new Error(`Unsupported element types: ${skippedTypes.join(', ')}`)
    }
    const result = await printer.toHTML(document, input)
    const parsed = new DOMParser().parseFromString(result.html, 'text/html')
    await Promise.all(Array.from(parsed.images, inlineImage))
    try {
      return {
        ...composePrintHtml(parsed, settings, maxPages),
        warnings: result.warnings,
      }
    } catch (error) {
      if (error instanceof PrintHtmlPageLimitError) {
        return {
          error: 'page-limit' as const,
          maxPages: error.maxPages,
          pages: error.pages,
        }
      }
      if (error instanceof PrintHtmlPageSelectionError) {
        return { error: 'pages' as const }
      }
      throw error
    }
  } finally {
    printer.dispose()
  }
}

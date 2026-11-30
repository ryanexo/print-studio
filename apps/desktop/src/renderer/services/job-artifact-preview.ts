import type { HtmlPrintArtifact } from '../../shared/contracts'

import { openPreviewPdf } from './preview-pdf'
import {
  readPrintPreviewHtml,
  serializePrintPreview,
} from './print-preview-html'

const millimetersPerPoint = 25.4 / 72
const pagePixelBudget = 20_000_000
const screenStyles = `@media screen {
  html, body { background: transparent !important; margin: 0 !important; }
  html { background: var(--color-preview-canvas) !important; }
  body { padding: 32px !important; }
  body[data-preview-thumbnail] { padding: 0 !important; }
}`

/** 为版面标记实际纸张尺寸，供 Studio 分页和缩放。 */
function markPage(page: HTMLElement, width: number, height: number): void {
  if (!page.hasAttribute('data-print-sheet')) {
    page.dataset.printSheet = ''
  }
  page.style.width = `${width * millimetersPerPoint}mm`
  page.style.height = `${height * millimetersPerPoint}mm`
  page.style.background = 'white'
}

/** 给保存的版面加资源限制，并将排版后的纸张作为 Studio 预览页。 */
export function prepareHtmlArtifact(artifact: HtmlPrintArtifact): string {
  const document = readPrintPreviewHtml(artifact.html)
  const sheets = document.body.querySelectorAll<HTMLElement>(
    ':scope > [data-print-sheet]',
  )
  if (!sheets.length) {
    throw new Error('Missing print sheets')
  }
  for (const sheet of sheets) {
    markPage(sheet, artifact.sheet.width, artifact.sheet.height)
    if (artifact.grayscale) {
      sheet.style.filter = 'grayscale(1)'
    }
  }
  return serializePrintPreview(document, screenStyles)
}

/** 转换已排版的 PDF 页供 Studio 查看，限制总位图开销。 */
export async function preparePdfArtifact(
  data: Uint8Array,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted()
  const pdf = openPreviewPdf(data)
  const document = new DOMParser().parseFromString('', 'text/html')
  const canvas = document.createElement('canvas')
  let close: Promise<void> | undefined
  /** 取消渲染和正常退出共用同一次 PDF 释放。 */
  function closePdf(): Promise<void> {
    return (close ??= pdf.close())
  }
  const abort = () =>
    void closePdf().catch((error: unknown) =>
      console.error('Failed to release print preview', error),
    )
  signal.addEventListener('abort', abort, { once: true })
  try {
    const source = await pdf.document
    for (let index = 1; index <= source.numPages; index++) {
      signal.throwIfAborted()
      const view = await source.getPage(index)
      signal.throwIfAborted()
      const { height, width } = view.getViewport({ scale: 1 })
      if (
        !Number.isFinite(height) ||
        !Number.isFinite(width) ||
        height <= 0 ||
        width <= 0
      ) {
        throw new Error('Invalid PDF print sheet dimensions')
      }
      const scale = Math.min(
        2,
        1600 / Math.max(width, height),
        Math.sqrt(pagePixelBudget / (source.numPages * width * height)),
      )
      const viewport = view.getViewport({ scale })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const rendering = view.render({ canvas, intent: 'print', viewport })
      const cancel = () => rendering.cancel()
      signal.addEventListener('abort', cancel, { once: true })
      try {
        await rendering.promise
        signal.throwIfAborted()
      } finally {
        signal.removeEventListener('abort', cancel)
      }
      const sheet = document.createElement('section')
      markPage(sheet, width, height)
      const image = document.createElement('img')
      image.src = canvas.toDataURL('image/jpeg', 0.92)
      image.alt = ''
      image.style.cssText = 'display:block;width:100%;height:100%'
      sheet.append(image)
      document.body.append(sheet)
      view.cleanup()
    }
    return serializePrintPreview(document, screenStyles)
  } finally {
    canvas.width = 0
    canvas.height = 0
    signal.removeEventListener('abort', abort)
    await closePdf()
  }
}

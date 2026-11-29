import { getDocument, PDFWorker } from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'

/** 使用独立 worker 加载已排版的 PDF。调用方负责释放。 */
export function openPreviewPdf(data: Uint8Array) {
  const worker = new PdfWorker()
  const pdfWorker = PDFWorker.create({ port: worker })
  const loading = getDocument({ data, useWasm: false, worker: pdfWorker })
  return {
    async close() {
      try {
        await loading.destroy()
      } finally {
        pdfWorker.destroy()
        worker.terminate()
      }
    },
    document: loading.promise,
  }
}

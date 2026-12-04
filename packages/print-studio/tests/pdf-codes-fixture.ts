import type { ReadableBarcodeFormat } from 'zxing-wasm/reader'

import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

import { createElement, createPage } from '/@sdk/core/document-model'
import { createPrinter } from '/@sdk/printer'

const samples = [
  {
    format: 'Code128',
    height: 14,
    rotation: 0,
    value: 'PS-20261204',
    width: 48,
  },
  { format: 'Code39', height: 14, rotation: 0, value: 'BIN-42', width: 48 },
  {
    format: 'EAN13',
    height: 18,
    rotation: 0,
    value: '5901234123457',
    width: 44,
  },
  { format: 'ITF', height: 12, rotation: 0, value: '1234567890', width: 42 },
  { format: 'QRCode', height: 15, rotation: 0, value: '短码 A-42', width: 15 },
  {
    format: 'QRCode',
    height: 24,
    rotation: 25,
    value: 'https://example.com/labels/PS-20261204',
    width: 24,
  },
] as const satisfies readonly {
  format: ReadableBarcodeFormat
  height: number
  rotation: number
  value: string
  width: number
}[]

/** 从真实导出 PDF 的页面像素读取条码与二维码，并保留 PDF 供实机打样。 */
export async function scanPdfCodes() {
  const printer = createPrinter()
  let rendered
  try {
    const pages = samples.map((sample) => {
      const page = createPage(60, 40)
      const { format, height, rotation, value, width } = sample
      const isQrCode = format === 'QRCode'
      page.elements.push(
        createElement(
          isQrCode ? 'qrcode' : 'barcode',
          {
            height,
            props: isQrCode
              ? { value }
              : { format: format.toUpperCase(), value },
            rotation,
            width,
            x: (page.width - width) / 2,
            y: (page.height - height) / 2,
          },
          printer.elements,
        ),
      )
      return page
    })
    rendered = await printer.toPDF(
      { name: 'PDF code print samples', pages, version: '1.0' },
      {},
    )
  } finally {
    printer.dispose()
  }

  GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  prepareZXingModule({ overrides: { locateFile: () => zxingWasmUrl } })
  const bytes = new Uint8Array(await rendered.blob.arrayBuffer())
  const loading = getDocument({ data: bytes.slice(), useWasm: false })
  const readings = []
  try {
    const pdf = await loading.promise
    for (const [index, sample] of samples.entries()) {
      const page = await pdf.getPage(index + 1)
      for (const dpi of [203, 300]) {
        const viewport = page.getViewport({ scale: dpi / 72 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) {
          throw new Error('Missing PDF rasterization context')
        }
        await page.render({ canvas, viewport }).promise
        const decoded = await readBarcodes(
          context.getImageData(0, 0, canvas.width, canvas.height),
          {
            formats: [sample.format],
            textMode: 'Plain',
          },
        )
        readings.push({
          dpi,
          expected: { format: sample.format, text: sample.value },
          page: index + 1,
          results: decoded.map(({ format, text }) => {
            return { format, text }
          }),
        })
      }
    }
  } finally {
    await loading.destroy()
  }
  return { bytes: Array.from(bytes), readings, warnings: rendered.warnings }
}

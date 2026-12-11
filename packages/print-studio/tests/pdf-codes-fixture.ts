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
export async function scanPdfCodes(inTable = false) {
  const printer = createPrinter()
  let rendered
  try {
    const pages = samples.map((sample, index) => {
      const page = createPage(60, 40)
      const { format, height, rotation, value, width } = sample
      const isQrCode = format === 'QRCode'
      if (inTable) {
        const display = isQrCode
          ? {
              borderColor: '#64748b',
              borderWidth: 0.1,
              color: '#152339',
              heightMm: index % 2 === 0 ? height : 160,
              level: 'H',
              logo: document.createElement('canvas').toDataURL(),
              logoSize: 10,
              margin: 3,
              type: 'qrcode',
              version: 6,
            }
          : {
              background: '#ffffff',
              color: '#152339',
              fontSize: 8,
              format: format.toUpperCase(),
              heightMm: index % 2 === 0 ? height : 160,
              margin: format === 'ITF' ? 5 : 2,
              type: 'barcode',
            }
        page.elements.push(
          createElement(
            'table',
            {
              bindings: { rows: `items${index}` },
              height: 32,
              props: {
                columns: [{ bind: 'value', display, title: 'Code', width: 1 }],
                headerVisible: false,
                merges: [{ col: 0, colspan: 1, row: 0, rowspan: 3 }],
                pagination: { fixedRows: true, rowsPerPage: 1 },
              },
              width: 56,
              x: 2,
              y: 2,
            },
            printer.elements,
          ),
        )
        return page
      }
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
      Object.fromEntries(
        samples.map((sample, index) => [
          `items${index}`,
          [
            { value: sample.value },
            { value: 'covered-1' },
            { value: 'covered-2' },
          ],
        ]),
      ),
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
    const expected = samples.flatMap((sample) =>
      Array.from({ length: inTable ? 3 : 1 }, () => sample),
    )
    if (pdf.numPages !== expected.length) {
      throw new Error(`Unexpected PDF page count: ${pdf.numPages}`)
    }
    for (const [index, sample] of expected.entries()) {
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

/** 在真实 PDF 页面上量取纯红色测试图片的边界，单位 mm，同时验证 cover 裁剪。 */
export async function measureRedImages(blob: Blob) {
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const loading = getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    useWasm: false,
  })
  try {
    const pdf = await loading.promise
    const boxes = []
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index)
      const viewport = page.getViewport({ scale: (4 * 25.4) / 72 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new Error('Missing canvas context')
      }
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      let bottom = -1,
        left = canvas.width,
        right = -1,
        top = canvas.height
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const i = (y * canvas.width + x) * 4
          if (data[i] > 200 && data[i + 1] < 50 && data[i + 2] < 50) {
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
          }
        }
      }
      boxes.push({
        height: (bottom - top + 1) / 4,
        width: (right - left + 1) / 4,
        x: left / 4,
        y: top / 4,
      })
    }
    return boxes
  } finally {
    await loading.destroy()
  }
}

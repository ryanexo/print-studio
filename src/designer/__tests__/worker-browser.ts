import { cloneDeep } from 'es-toolkit'
import { createPinia, disposePinia } from 'pinia'
import { createApp } from 'vue'

import type { PrintDocument } from '@/core/types'
import type { EditorContext } from '@/designer/context/editor-context'

import { createElement, createPage } from '@/core/document-model'
import { installDesigner } from '@/designer/context/editor-context'
import { createRenderRuntime, renderPrintTemplate } from '@/parser'

const output = document.getElementById('results')
const preview = document.getElementById('preview') as HTMLIFrameElement
const lines: string[] = []
const app = createApp({ render: () => null })
const pinia = createPinia()
app.use(pinia)
const ctx = installDesigner(app, { rendering: { worker: true } })
const designerWindow = window as unknown as { __designer: EditorContext }
const off = designerWindow.__designer.events.on('*', console.log)
const store = ctx.store()
let workerCount = 0
const runtime = createRenderRuntime({
  config: () => store.config.data.rendering,
  createWorker: () => {
    workerCount += 1
    return new Worker(
      new URL('../../parser/worker/render.worker.ts', import.meta.url),
      {
        type: 'module',
      },
    )
  },
  snapshot: cloneDeep,
})

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
  lines.push(`PASS ${message}`)
}

function fixture(): PrintDocument {
  const page = createPage()
  page.elements = [
    createElement('text', {
      props: { content: { format: 'plain', value: '{{ amount }}' } },
    }),
    createElement('table'),
  ]
  return { name: 'Browser worker test', pages: [page], version: '1.0' }
}

async function run(): Promise<void> {
  try {
    const template = fixture()
    const input = { amount: 23 }
    const expected = await renderPrintTemplate(template, input)
    const result = await runtime.html(template, input)
    assert(
      result.execution.backend === 'worker',
      `real module worker: ${JSON.stringify(result.execution)}`,
    )
    assert(result.html === expected.html, 'HTML matches original parser')
    assert(
      JSON.stringify(result.warnings) === JSON.stringify(expected.warnings),
      'warnings match original pipeline',
    )
    preview.srcdoc = result.html
    await new Promise<void>((resolve) => {
      preview.onload = () => resolve()
    })
    assert(
      preview.contentDocument?.body.textContent?.includes('23') === true,
      'iframe preview displays worker HTML',
    )
    const second = await runtime.html(template, input)
    assert(
      second.execution.backend === 'worker' && workerCount === 1,
      'worker is reused',
    )
    const snapshot = cloneDeep(store.document.data)
    const stored = await store.rendering.html(store.document.data, input)
    assert(
      stored.execution.backend !== 'main',
      'reactive store snapshots cross the worker boundary',
    )
    assert(
      JSON.stringify(store.document.data) === JSON.stringify(snapshot),
      'rendering does not change document state',
    )
    const pdf = await runtime.pdf(template, input)
    const pdfBytes = await pdf.blob.text()
    assert(
      pdf.execution.backend === 'hybrid' && pdfBytes.startsWith('%PDF'),
      'hybrid PDF with original text drawing',
    )
    const codePage = createPage()
    codePage.elements = [createElement('qrcode'), createElement('barcode')]
    const codeResult = await runtime.html(
      { ...template, pages: [codePage] },
      {},
    )
    assert(
      codeResult.execution.backend === 'hybrid' &&
        codeResult.html.includes('data:image/png') &&
        codeResult.html.includes('<svg'),
      'hybrid QR and barcode preserve existing rendering',
    )
    template.pages[0].elements[0].props.autoHeight = true
    const measured = await runtime.html(template, input)
    assert(
      measured.execution.reason === 'element-capability',
      'DOM auto-height retains main-thread measurement',
    )
    store.config.configure({ rendering: { worker: false } })
    const disabled = await runtime.html(fixture(), input)
    assert(
      disabled.execution.reason === 'disabled' && workerCount === 1,
      'manual disabling restores default execution',
    )
    lines.push('ALL TESTS PASSED')
  } catch (error) {
    lines.push(`FAIL ${error instanceof Error ? error.stack : String(error)}`)
    await ctx.errors.capture(error, { source: 'worker-browser-test' })
  } finally {
    off()
    runtime.dispose()
    ctx.plugins.disposeAll()
    disposePinia(pinia)
    if (output) {
      output.textContent = lines.join('\n')
    }
  }
}

void run()

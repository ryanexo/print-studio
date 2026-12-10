import * as pdfLib from 'pdf-lib'
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { createElement, createSeedDocument } from '../../../core/document-model'
import { ElementRegistry } from '../../../core/element-registry'
import { PdfDraw } from '../../../core/render/pdf-draw'
import { registerBuiltinElements } from '../../../elements'
import { createPenElement } from '../../../elements/definitions/pen-element'
import {
  createAnchor,
  createPenPatch,
  penPathData,
  readPenPath,
} from '../../../elements/pen/geometry'
import { installBuiltinCommands } from '../../commands/builtins'
import { createEditorRuntime } from '../../context/editor-runtime'
import { elementPreviewsPlugin } from '../../plugins/element-previews'
import { getElementPreview } from '../../services/element-previews'

registerBuiltinElements()

describe('built-in pen path', () => {
  it('uses tool appearance while preserving the drawn geometry', () => {
    const patch = createPenPatch(
      [createAnchor({ x: 10, y: 10 }), createAnchor({ x: 30, y: 30 })],
      true,
      { anchors: [], closed: false, stroke: '#ff0000', strokeWidth: 2 },
    )
    expect(patch.props).toMatchObject({
      closed: true,
      stroke: '#ff0000',
      strokeWidth: 2,
    })
    expect(readPenPath(patch.props).anchors).toHaveLength(2)
  })
  it('restores initial paths and preserves their preview across tool activation', () => {
    const definition = createPenElement()
    const initialDocument = createSeedDocument()
    const registry = new ElementRegistry()
    registry.register(definition)
    const path = createElement(
      definition.type,
      createPenPatch(
        [createAnchor({ x: 10, y: 10 }), createAnchor({ x: 30, y: 30 })],
        false,
      ),
      registry,
    )
    initialDocument.pages[0].elements = [path]
    const context = createEditorRuntime({
      initialDocument,
      strictInitialDocument: true,
    })
    context.plugins.trustHostPlugin(elementPreviewsPlugin)
    context.use(elementPreviewsPlugin)
    try {
      expect(context.store().document.data.pages[0].elements[0]?.id).toBe(
        path.id,
      )
      const previous = context.elements.get(definition.type)
      const preview = getElementPreview(context.elements, previous)
      expect(preview).toBeDefined()
      context.store().view.setTool(`element:${definition.type}`)
      context.store().view.setTool('select')
      expect(context.elements.get(definition.type)).toBe(previous)
      expect(
        getElementPreview(
          context.elements,
          context.elements.get(definition.type),
        ),
      ).toBe(preview)
    } finally {
      context.dispose?.()
    }
  })
  it('bounds the curve instead of its handles and emits cubic paths', () => {
    const first = createAnchor({ x: 10, y: 20 })
    first.incoming = { x: -1000, y: -1000 }
    first.outgoing = { x: 10, y: 120 }
    const second = createAnchor({ x: 50, y: 20 })
    second.incoming = { x: 50, y: 120 }
    second.outgoing = { x: 1000, y: 1000 }
    const patch = createPenPatch([first, second], false)
    const path = readPenPath(patch.props ?? {})
    expect(patch.x).toBe(9.5)
    expect(patch.y).toBe(19.5)
    expect(patch.width).toBe(41)
    expect(patch.height).toBe(76)
    expect(path.anchors[0].outgoing).toEqual({ x: 0.5, y: 100.5 })
    expect(penPathData(path.anchors)).toContain(
      'C 0.5 100.5 40.5 100.5 40.5 0.5',
    )
    expect(penPathData(path.anchors, true)).toMatch(/Z$/)
  })

  it('includes both internal extrema on both axes', () => {
    const first = createAnchor({ x: 0, y: 0 })
    first.outgoing = { x: 100, y: -100 }
    const second = createAnchor({ x: 0, y: 0 })
    second.incoming = { x: -100, y: 100 }
    const patch = createPenPatch([first, second], false)
    const extent = (100 * Math.sqrt(3)) / 6
    expect(patch.x).toBeCloseTo(-extent - 0.5, 8)
    expect(patch.y).toBeCloseTo(-extent - 0.5, 8)
    expect(patch.width).toBeCloseTo(2 * extent + 1, 8)
    expect(patch.height).toBeCloseTo(2 * extent + 1, 8)
  })

  it('includes the closing curve only for closed paths', () => {
    const first = createAnchor({ x: 0, y: 0 })
    first.incoming = { x: 0, y: -100 }
    const second = createAnchor({ x: 40, y: 0 })
    second.outgoing = { x: 40, y: -100 }
    expect(createPenPatch([first, second], false).height).toBe(1)
    const closed = createPenPatch([first, second], true)
    expect(closed.y).toBe(-75.5)
    expect(closed.height).toBe(76)
  })

  it('exports escaped SVG and vector PDF with fill and stroke', async () => {
    const definition = createPenElement()
    const registry = new ElementRegistry()
    registry.register(definition)
    const patch = createPenPatch(
      [
        createAnchor({ x: 5, y: 5 }),
        createAnchor({ x: 30, y: 20 }),
        createAnchor({ x: 5, y: 40 }),
      ],
      true,
    )
    const node = createElement(definition.type, patch, registry)
    node.props.fill = '#ff0000'
    const pdf = await pdfLib.PDFDocument.create()
    const pdfPage = pdf.addPage()
    const draw = new PdfDraw(pdf, pdfPage, pdfLib)
    const document = {
      pages: [],
    } as unknown as import('../../../core/types').PrintDocument
    const page = {} as import('../../../core/types').PageNode
    await definition.toPdf({
      document,
      draw,
      node,
      page,
      pdf,
      pdfPage,
      props: node.props,
    })
    const bytes = await pdf.save()
    const saved = await pdfLib.PDFDocument.load(bytes)
    const streams = saved.getPage(0).node.Contents()
    if (!(streams instanceof pdfLib.PDFArray)) {
      throw new Error('Missing PDF content streams')
    }
    const stream = streams.lookup(0, pdfLib.PDFRawStream)
    const content = new TextDecoder().decode(
      pdfLib.decodePDFRawStream(stream).decode(),
    )
    expect(content).toContain(' c\n')
    expect(content).toContain('\nB\n')
    const html = definition.toHtml({
      document,
      node,
      page,
      props: { ...node.props, stroke: '" onload="alert(1)' },
    })
    expect(html).toContain('&quot; onload=&quot;')
    expect(html).toContain('preserveAspectRatio="none"')
  })

  it('registers the pen tool and its shortcut without installing a pen plugin', async () => {
    const context = createEditorRuntime()
    const disposeCommands = installBuiltinCommands(context)
    const id = 'tool.use.element:pen-path'
    try {
      expect(context.elements.getCreatable('pen-path')).toBeDefined()
      expect(context.commands.get(id)?.shortcut).toBe('p')
      await context.commands.execute(id)
      expect(context.store().view.activeTool).toBe('element:pen-path')
      expect(context.plugins.has('print-studio:pen-tool')).toBe(false)
      expect(context.plugins.has('builtin:pen-tool')).toBe(false)
      expect(context.extensions.list('designer.shell.after')).toHaveLength(0)
    } finally {
      disposeCommands()
      context.dispose?.()
    }
  })
})

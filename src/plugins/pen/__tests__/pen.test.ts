import { GState, jsPDF } from 'jspdf'
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { createElement, createSeedDocument } from '@/core/document-model'
import { ElementRegistry } from '@/core/element-registry'
import { PdfDraw } from '@/core/render/pdf-draw'
import { createEditorRuntime } from '@/designer/context/editor-runtime'

import { createPenElement } from '../element'
import {
  createAnchor,
  createPenPatch,
  penPathData,
  readPenPath,
} from '../geometry'
import { penToolPlugin } from '../pen-plugin'

describe('pen plugin', () => {
  it('restores initial paths without manual element registration and enhances their preview', () => {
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
    try {
      expect(context.store().document.data.pages[0].elements[0]?.id).toBe(
        path.id,
      )
      const previous = context.elements.get(definition.type)
      context.use(penToolPlugin)
      expect(
        context.elements.get(definition.type)?.previewComponent,
      ).toBeDefined()
      context.plugins.dispose(penToolPlugin.manifest.id)
      expect(context.elements.get(definition.type)).toBe(previous)
    } finally {
      context.dispose?.()
    }
  })
  it('keeps control handles inside a local box and emits cubic paths', () => {
    const first = createAnchor({ x: 10, y: 20 })
    first.outgoing = { x: 30, y: 5 }
    const second = createAnchor({ x: 50, y: 40 })
    second.incoming = { x: 35, y: 60 }
    const patch = createPenPatch([first, second], false)
    const path = readPenPath(patch.props ?? {})
    expect(patch.x).toBe(9.5)
    expect(patch.y).toBe(4.5)
    expect(path.anchors[0].outgoing).toEqual({ x: 20.5, y: 0.5 })
    expect(penPathData(path.anchors)).toContain(
      'C 20.5 0.5 25.5 55.5 40.5 35.5',
    )
    expect(penPathData(path.anchors, true)).toMatch(/Z$/)
  })

  it('exports escaped SVG and vector PDF with fill and stroke', () => {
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
    const pdf = new jsPDF()
    const draw = new PdfDraw(pdf, GState)
    const document = {
      pages: [],
    } as unknown as import('@/core/types').PrintDocument
    const page = {} as import('@/core/types').PageNode
    definition.toPdf({ document, draw, node, page, pdf, props: node.props })
    expect(pdf.output()).toContain(' c\n')
    expect(pdf.output()).toContain('\nB\n')
    const html = definition.toHtml({
      document,
      node,
      page,
      props: { ...node.props, stroke: '" onload="alert(1)' },
    })
    expect(html).toContain('&quot; onload=&quot;')
    expect(html).toContain('preserveAspectRatio="none"')
  })

  it('revokes canvas access and removes registrations on unload', () => {
    const context = createEditorRuntime()
    try {
      context.use(penToolPlugin)
      expect(context.elements.get('pen-path')).toBeDefined()
      expect(context.extensions.list('designer.shell.after')).toHaveLength(1)
      context.store().view.setTool('element:pen-path')
      context.plugins.dispose(penToolPlugin.manifest.id)
      expect(context.store().view.activeTool).toBe('select')
      expect(context.elements.get('pen-path')?.previewComponent).toBeUndefined()
      expect(context.elements.get('pen-path')?.toHtml).toBeTypeOf('function')
      expect(context.extensions.list('designer.shell.after')).toHaveLength(0)
    } finally {
      context.dispose?.()
    }
  })
})

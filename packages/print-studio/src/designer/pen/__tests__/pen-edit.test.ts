import { describe, expect, it } from 'vitest'

import type { ElementNode } from '../../../core/types'
import type { PluginContext } from '../../plugins/plugin-contract'

import { createElement, createSeedDocument } from '../../../core/document-model'
import {
  createBuiltinElementRegistry,
  registerBuiltinElements,
} from '../../../elements'
import { createPenElement } from '../../../elements/definitions/pen-element'
import {
  createAnchor,
  createPenPatch,
  penPointToPage,
  readPenPath,
} from '../../../elements/pen/geometry'
import { createEditorRuntime } from '../../context/editor-runtime'
import {
  addCanvasElement,
  beginCanvasElementEdit,
} from '../../interactions/canvas-element'
import {
  closestPenSegment,
  createPenEditPatch,
  movePenControl,
  penPointFromPage,
  resetPenAnchor,
  splitPenSegment,
} from '../editing-geometry'

registerBuiltinElements()

function pathNode(): ElementNode {
  return createElement(
    'pen-path',
    createPenPatch(
      [
        createAnchor({ x: 20, y: 30 }),
        createAnchor({ x: 50, y: 60 }),
        createAnchor({ x: 70, y: 20 }),
      ],
      true,
    ),
    createBuiltinElementRegistry(),
  )
}

describe('pen editing and startup resources', () => {
  it('splits cubic segments without changing their geometry, including the closing segment', () => {
    const anchors = [
      {
        incoming: { x: -2, y: 1 },
        outgoing: { x: 3, y: 9 },
        point: { x: 0, y: 0 },
      },
      {
        incoming: { x: 7, y: -4 },
        outgoing: { x: 11, y: 5 },
        point: { x: 10, y: 2 },
      },
      {
        incoming: { x: 18, y: 8 },
        outgoing: { x: 15, y: 12 },
        point: { x: 20, y: 10 },
      },
    ]
    function evaluate(
      start: (typeof anchors)[number],
      end: (typeof anchors)[number],
      t: number,
    ) {
      const inverse = 1 - t
      return {
        x:
          inverse ** 3 * start.point.x +
          3 * inverse ** 2 * t * start.outgoing.x +
          3 * inverse * t ** 2 * end.incoming.x +
          t ** 3 * end.point.x,
        y:
          inverse ** 3 * start.point.y +
          3 * inverse ** 2 * t * start.outgoing.y +
          3 * inverse * t ** 2 * end.incoming.y +
          t ** 3 * end.point.y,
      }
    }
    for (const index of [0, 2]) {
      const split = 0.37
      const result = splitPenSegment(anchors, index, split)
      const start = anchors[index]
      const end = anchors[(index + 1) % anchors.length]
      const splitStart = result[index]
      const inserted = result[index + 1]
      const splitEnd = result[(index + 2) % result.length]
      for (const t of [0, 0.2, 0.37, 0.6, 1]) {
        const expected = evaluate(start, end, t)
        const actual =
          t <= split
            ? evaluate(splitStart, inserted, t / split)
            : evaluate(inserted, splitEnd, (t - split) / (1 - split))
        expect(actual.x).toBeCloseTo(expected.x, 9)
        expect(actual.y).toBeCloseTo(expected.y, 9)
      }
    }
    const closingPoint = evaluate(anchors[2], anchors[0], 0.4)
    const hit = closestPenSegment(anchors, true, closingPoint)
    expect(hit?.index).toBe(2)
    expect(hit?.t).toBeCloseTo(0.4, 4)
    expect(anchors).toHaveLength(3)
  })
  it('finds the exact endpoint and skips collapsed segments', () => {
    const start = { x: 10, y: 20 }
    const end = { x: 30, y: 20 }
    const first = { incoming: start, outgoing: start, point: start }
    const last = { incoming: end, outgoing: end, point: end }
    const anchors = [first, first, last]

    expect(closestPenSegment(anchors, false, { x: 8, y: 21 })).toEqual({
      index: 1,
      point: start,
      t: 0,
    })
    expect(closestPenSegment([first, first], false, start)).toBeUndefined()
  })

  it.each([false, true])(
    'selects a created path and respects continuous placement: %s',
    (continuous) => {
      const context = createEditorRuntime()
      try {
        const store = context.store()
        const node = pathNode()
        store.view.setTool(`element:${node.type}`)
        store.view.updateSettings({ clickToCreate: continuous })
        addCanvasElement(store, node.type, node, store.scope.active.id)

        const created = store.scope.active.elements.at(-1)
        expect(store.selection.ids).toEqual([created?.id])
        expect(store.view.activeTool).toBe(
          continuous ? `element:${node.type}` : 'select',
        )
      } finally {
        context.dispose?.()
      }
    },
  )

  it('preserves paths restored from storage without designer UI', () => {
    const document = createSeedDocument()
    const node = pathNode()
    document.pages[0].elements = [node]
    const context = createEditorRuntime({
      storage: { get: () => JSON.stringify(document), set() {} },
    })
    try {
      expect(context.store().document.data.pages[0].elements).toEqual([node])
      expect(context.elements.get('pen-path')?.toPdf).toBeTypeOf('function')
    } finally {
      context.dispose?.()
    }
  })

  it('keeps explicit host definitions authoritative over default startup resources', () => {
    const definition = { ...createPenElement(), label: 'Host path' }
    const context = createEditorRuntime({ elements: [definition] })
    try {
      expect(context.elements.get('pen-path')?.label).toBe('Host path')
    } finally {
      context.dispose?.()
    }
  })

  it('rebases edited bounds after nonuniform scaling and rotation without shifting other points', () => {
    const node = pathNode()
    node.width *= 2.3
    node.height *= 0.7
    node.rotation = 37
    node.props.fill = '#ff5500'
    const path = readPenPath(node.props)
    const originalPoint = penPointToPage(node, path.anchors[2].point)
    const moved = movePenControl(
      path.anchors[0],
      'point',
      { x: -15, y: -8 },
      false,
    )
    const expectedPoint = penPointToPage(node, moved.point)
    const patch = createPenEditPatch(node, [moved, ...path.anchors.slice(1)])
    const updated = { ...node, ...patch }
    const anchors = readPenPath(updated.props).anchors
    const actual = penPointToPage(updated, anchors[0].point)
    expect(actual.x).toBeCloseTo(expectedPoint.x, 8)
    expect(actual.y).toBeCloseTo(expectedPoint.y, 8)
    expect(penPointToPage(updated, anchors[2].point).x).toBeCloseTo(
      originalPoint.x,
      8,
    )
    expect(penPointToPage(updated, anchors[2].point).y).toBeCloseTo(
      originalPoint.y,
      8,
    )
    const roundTrip = penPointFromPage(updated, actual)
    expect(roundTrip.x).toBeCloseTo(anchors[0].point.x, 8)
    expect(roundTrip.y).toBeCloseTo(anchors[0].point.y, 8)
    expect(updated.props.fill).toBe('#ff5500')
    expect(updated.rotation).toBe(37)
  })

  it('moves anchor handles together and allows independent handle adjustment', () => {
    const anchor = {
      incoming: { x: 2, y: 4 },
      outgoing: { x: 8, y: 6 },
      point: { x: 5, y: 5 },
    }
    expect(movePenControl(anchor, 'point', { x: 10, y: 15 }, false)).toEqual({
      incoming: { x: 7, y: 14 },
      outgoing: { x: 13, y: 16 },
      point: { x: 10, y: 15 },
    })
    expect(
      movePenControl(anchor, 'outgoing', { x: 10, y: 0 }, false).incoming,
    ).toEqual({ x: 0, y: 10 })
    expect(
      movePenControl(anchor, 'outgoing', { x: 10, y: 0 }, true).incoming,
    ).toEqual(anchor.incoming)
  })

  it('resets both curve handles to the anchor point', () => {
    const anchor = {
      incoming: { x: 2, y: 4 },
      outgoing: { x: 8, y: 6 },
      point: { x: 5, y: 5 },
    }
    const reset = resetPenAnchor(anchor)
    expect(reset).toEqual({
      incoming: { x: 5, y: 5 },
      outgoing: { x: 5, y: 5 },
      point: { x: 5, y: 5 },
    })
    expect(resetPenAnchor(reset)).toBe(reset)
  })

  it('commits a multi-step drag once and rolls back a cancelled edit', () => {
    const context = createEditorRuntime()
    try {
      const store = context.store()
      const node = pathNode()
      const added = store.element.add(node.type, node)
      if (!added) {
        throw new Error('Missing path')
      }
      const original = store.document.getDocument().pages
      const edit = beginCanvasElementEdit(store, added.id)
      edit?.update({ x: 40 })
      edit?.update({ x: 55 })
      edit?.finish()
      store.history.undo()
      expect(store.document.getDocument().pages).toEqual(original)
      store.history.redo()
      expect(store.element.get(added.id)?.x).toBe(55)
      const pending = beginCanvasElementEdit(store, added.id)
      pending?.update({ x: 99 })
      pending?.cancel()
      expect(store.element.get(added.id)?.x).toBe(55)
      expect(pending?.update({ x: 100 })).toBe(false)
    } finally {
      context.dispose?.()
    }
  })

  it('rolls back an in-progress canvas edit when its plugin unloads', () => {
    const context = createEditorRuntime()
    const pluginId = 'test:canvas-edit'
    let canvas: PluginContext['canvas'] | undefined
    try {
      context.use({
        manifest: {
          apiVersion: '1.0',
          id: pluginId,
          permissions: ['canvas', 'document:write'],
          version: '1.0.0',
        },
        setup(api) {
          canvas = api.canvas
        },
      })
      const store = context.store()
      const node = pathNode()
      const added = store.element.add(node.type, node)
      const edit = added && canvas?.beginEdit(added.id)
      if (!added || !edit) {
        throw new Error('Missing plugin canvas edit')
      }

      expect(edit.update({ x: 99 })).toBe(true)
      expect(store.element.get(added.id)?.x).toBe(99)
      context.plugins.dispose(pluginId)
      expect(store.element.get(added.id)?.x).toBe(node.x)
      expect(() => edit.update({ x: 100 })).toThrow()
    } finally {
      context.dispose?.()
    }
  })

  it('does not restore an obsolete drag snapshot after document replacement', () => {
    const context = createEditorRuntime()
    try {
      const store = context.store()
      const node = pathNode()
      const added = store.element.add(node.type, node)
      if (!added) {
        throw new Error('Missing path')
      }
      const edit = beginCanvasElementEdit(store, added.id)
      edit?.update({ x: 999 })
      store.document.create()
      edit?.cancel()
      expect(store.scope.active?.elements).toHaveLength(0)
    } finally {
      context.dispose?.()
    }
  })
})

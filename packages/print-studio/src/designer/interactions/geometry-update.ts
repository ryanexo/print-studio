import type { NodeGeometry } from '../../core/geometry'
import type { ElementLayoutPatch, PageNode } from '../../core/types'
import type { EditorStore } from '../stores/editor-store'

import { nodeGeometrySnapshot } from '../../core/geometry'

export function createGeometryUpdater(
  store: EditorStore,
  page: PageNode,
): (patches: ElementLayoutPatch[]) => ElementLayoutPatch[] {
  const initial = new Map(
    page.elements.map((node) => [node.id, nodeGeometrySnapshot(node)]),
  )
  let correctedIds = new Set<string>()

  return (patches) => {
    const baseline: { geometry: NodeGeometry; id: string }[] = []
    for (const id of correctedIds) {
      const geometry = initial.get(id)
      if (geometry) {
        baseline.push({ geometry, id })
      }
    }
    const corrections = store.element.updateMany(
      patches,
      { transient: true },
      baseline,
    )
    correctedIds = new Set(corrections.map((entry) => entry.id))
    return corrections
  }
}

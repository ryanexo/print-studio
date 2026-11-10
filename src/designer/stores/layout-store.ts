import { defineStore } from 'pinia'
import { markRaw, shallowReactive } from 'vue'

import type { ElementLayoutPatch } from '@/core/types'

import { findElement } from '@/core/document-model'

import type { createDocumentStore } from './document-store'
import type { LayoutRule } from './types'

export function createLayoutStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
}) {
  return defineStore('editor-layout', () => {
    const rules = shallowReactive(new Map<string, LayoutRule>())

    function register(id: string, rule: LayoutRule): () => void {
      const previous = rules.get(id)
      rules.set(id, markRaw(rule))
      return () => {
        if (rules.get(id) !== rule) {
          return
        }
        if (previous) {
          rules.set(id, previous)
        } else {
          rules.delete(id)
        }
      }
    }

    function apply(
      movedElementIds: readonly string[] = [],
      reshapedElementIds: readonly string[] = [],
    ): ElementLayoutPatch[] {
      const patches: ElementLayoutPatch[] = []
      for (const rule of rules.values()) {
        for (const entry of rule(
          deps.document.data,
          movedElementIds,
          reshapedElementIds,
        )) {
          const found = findElement(deps.document.data, entry.id)
          if (!found) {
            continue
          }
          Object.assign(found.node, entry.patch)
          patches.push(entry)
        }
      }
      return patches
    }

    return { apply, register, rules }
  })()
}

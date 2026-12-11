import type { ElementRegistry } from '../../../core/element-registry'
import type { ElementNode, InspectorSection } from '../../../core/types'
import type { WorkspaceDestination } from './workspace-pages'

import { searchInspectorControl } from '../forms/inspector-schema'

interface SearchEntry {
  destination: WorkspaceDestination
  label: string
  section: InspectorSection
}

/** 收集已注册控件的子页搜索结果，由控件打开对应路径。 */
export function findSettingsDestinations(
  sections: InspectorSection[],
  node: ElementNode,
  elements: ElementRegistry,
  query: string,
) {
  const entries: SearchEntry[] = []
  const delegated = new Set<InspectorSection>()
  const terms = query.trim().toLocaleLowerCase().split(/\s+/)
  const matches = (label: string) =>
    terms.every((term) => label.toLocaleLowerCase().includes(term))
  for (const section of sections) {
    for (const field of section.fields) {
      const results = searchInspectorControl(field, node, elements, matches)
      if (!results) {
        continue
      }
      delegated.add(section)
      for (const { label, path } of results) {
        entries.push({
          destination: { fieldKey: field.key, path },
          label: `${section.title} › ${label}`,
          section,
        })
      }
    }
  }
  return { delegated, entries }
}

import { cloneDeep } from 'es-toolkit'

import type { DataSource, PageTemplate, PrintDocument } from '@/core/types'

import {
  createBlankTemplate,
  createPage,
  DOCUMENT_VERSION,
} from '@/core/document-model'
import { trans } from '@/locales/runtime'

import type { CommandDefinition } from './commands/types'
import type { DesignerPlugin } from './plugins/types'

import welcomeDocument from './template-library/builtin/welcome.json'

export interface DesignerPresets {
  dataSources?: DataSource[]
  pageTemplates?: PageTemplate[]
}

export function createPresetDocument(
  presets: DesignerPresets = {},
): PrintDocument {
  if (
    presets.dataSources === undefined &&
    presets.pageTemplates === undefined
  ) {
    return cloneDeep(welcomeDocument) as PrintDocument
  }

  return {
    dataSources: cloneDeep(presets.dataSources ?? []),
    name: trans('core.documentModel.defaultDocumentName'),
    pages: [createPage()],
    templates: [createBlankTemplate()],
    version: DOCUMENT_VERSION,
  }
}

export function createPresetsPlugin(presets: DesignerPresets): DesignerPlugin {
  const snapshot = cloneDeep(presets)
  return {
    name: 'host:presets',
    setup(ctx) {
      const commands: CommandDefinition[] = []
      for (const source of snapshot.dataSources ?? []) {
        const id = `preset.datasource.${source.key}`
        commands.push({
          group: 'data',
          id,
          run() {
            if (!ctx.store().dataSource.get(source.key)) {
              ctx.store().dataSource.upsert(cloneDeep(source))
            }
          },
          title: source.label,
        })
      }
      for (const template of snapshot.pageTemplates ?? []) {
        const id = `preset.pageTemplate.${template.id}`
        commands.push({
          group: 'page',
          id,
          run() {
            const store = ctx.store()
            const page = store.page.active
            if (page) {
              const imported = store.template.import(template)
              store.template.applyToPages([page.id], imported.id)
            }
          },
          title: template.name,
        })
      }
      return ctx.commands.registerScoped(commands)
    },
  }
}

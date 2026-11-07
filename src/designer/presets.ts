import { cloneDeep } from 'es-toolkit'

import type { DataSource, PageTemplate } from '@/core/types'

import type { CommandDefinition } from './commands/types'
import type { DesignerPlugin } from './plugins/types'

export interface DesignerPresets {
  dataSources?: DataSource[]
  pageTemplates?: PageTemplate[]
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

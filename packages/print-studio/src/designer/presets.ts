import { cloneDeep } from 'es-toolkit'

import type { DataSource, PageTemplate, PrintDocument } from '../core/types'
import type { CommandDefinition } from './commands/types'
import type { DesignerPlugin } from './plugins/types'

import {
  createBlankTemplate,
  createPage,
  DOCUMENT_VERSION,
} from '../core/document-model'
import { trans } from '../locales/runtime'

/** 宿主预置项：启动时可注入的数据源与页面模板。 */
export interface DesignerPresets {
  /** 预置数据源列表。 */
  dataSources?: DataSource[]
  /** 预置页面模板列表。 */
  pageTemplates?: PageTemplate[]
}

/**
 * 创建包含预置项的文档：数据源来自预置配置，页面与模板使用内置初始结构。
 *
 * @param presets - 预置数据源与页面模板；缺省字段为空。
 * @returns 可直接加载的 {@link PrintDocument}。
 *
 * @example
 * ```ts
 * const doc = createPresetDocument({
 *   dataSources: [{ key: 'orders', label: '订单', ... }],
 * })
 * ```
 */
export function createPresetDocument(
  presets: DesignerPresets = {},
): PrintDocument {
  return {
    dataSources: cloneDeep(presets.dataSources ?? []),
    name: trans('core.documentModel.defaultDocumentName'),
    pages: [createPage()],
    templates: [createBlankTemplate()],
    version: DOCUMENT_VERSION,
  }
}

/**
 * 创建预置项插件：为每个预置数据源与页面模板注册 `preset.datasource.<key>` /
 * `preset.pageTemplate.<id>` 命令，执行后将其应用到当前文档。
 *
 * @param presets - 预置数据源与页面模板。
 * @returns 设计器插件，返回值供 `ctx.use()` 安装。
 */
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

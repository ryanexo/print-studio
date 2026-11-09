import { trans } from '@/locales/runtime'

import type { TemplateLibraryEntry } from '../template-library/types'
import type { DesignerPlugin } from './types'

import { createBuiltinTemplateProvider } from '../template-library/builtin-templates'

/**
 * 模板库：注册「文件 > 模板库」命令与内置来源。
 * 扩展方式：在宿主插件中 `ctx.templateLibrary.register(provider)`（可用
 * createRemoteTemplateProvider 接入远程清单），或注册同 id 命令替换行为。
 */
export const templateLibraryPlugin: DesignerPlugin = {
  name: 'builtin:template-library',
  setup(ctx) {
    const disposeProvider = ctx.templateLibrary.register(
      createBuiltinTemplateProvider(ctx.elements),
    )
    const disposeCommands = ctx.commands.registerScoped([
      {
        dividerBefore: true,
        group: 'file',
        icon: 'layers',
        id: 'file.templateLibrary',
        order: 4,
        run: (ctx_) => ctx_.store().ui.openDialog('template-library'),
        get title() {
          return trans('designer.templateLibrary.menuItem')
        },
      },
      {
        id: 'templateLibrary.apply',
        async run(ctx_, ...args) {
          const entry = args[0] as TemplateLibraryEntry | undefined
          if (!entry) {
            return
          }

          const document = await entry.load()
          ctx_.store().document.load(document)
          ctx_.store().ui.closeDialog()
        },
        get title() {
          return trans('designer.templateLibrary.applyCommand')
        },
      },
    ])

    return () => {
      disposeCommands()
      disposeProvider()
    }
  },
}

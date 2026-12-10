import { cloneDeep } from 'es-toolkit'

import type { PrintDocument } from '../../core/types'
import type { TemplateLibraryEntry } from '../template-library/types'
import type { DesignerPlugin } from './internal-plugin'

import { deserializeDocument } from '../../core/document-model'
import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'
import { pickFile, readFile } from '../services/file-reader'
import { createBuiltinTemplateProvider } from '../template-library/builtin-templates'

/**
 * 注册实例级模板库命令和内置来源。
 * 扩展方式：在宿主插件中 `ctx.templateLibrary.register(provider)`（可用
 * createRemoteTemplateProvider 接入远程清单），或注册同 id 命令替换行为。
 */
export const templateLibraryPlugin: DesignerPlugin = {
  name: 'builtin:template-library',
  setup(ctx) {
    const disposeProvider = ctx.templateLibrary.register(
      createBuiltinTemplateProvider(),
    )
    const disposeCommands = ctx.commands.registerScoped([
      {
        id: 'templateLibrary.apply',
        async run(ctx_, ...args) {
          const entry = args[0] as TemplateLibraryEntry | undefined
          if (!entry) {
            return
          }

          const document = await entry.load()
          ctx_.store().document.load(document)
          if (ctx_.store().ui.activeDialog.name === 'template-library') {
            ctx_.store().ui.closeDialog()
          }
        },
        get title() {
          return trans('designer.templateLibrary.applyCommand')
        },
      },
      {
        id: 'templateLibrary.create',
        async run(ctx_, ...args) {
          const providerId = args[0] as string
          const provider = ctx_.templateLibrary.get(providerId)
          if (!provider?.create) {
            throw new Error('Template provider is read-only')
          }
          const document = args[1] as PrintDocument | undefined
          await provider.create(
            document
              ? cloneDeep(document)
              : ctx_.store().document.getDocument(),
          )
        },
        get title() {
          return trans('designer.templateLibrary.createTemplate')
        },
      },
      {
        id: 'templateLibrary.update',
        async run(ctx_, ...args) {
          const entry = args[0] as TemplateLibraryEntry | undefined
          if (!entry?.update) {
            throw new Error('Template is read-only')
          }
          const document = args[1] as PrintDocument | undefined
          await entry.update(
            document
              ? cloneDeep(document)
              : ctx_.store().document.getDocument(),
          )
        },
        get title() {
          return trans('designer.templateLibrary.updateTemplate')
        },
      },
      {
        id: 'templateLibrary.delete',
        async run(_ctx, ...args) {
          const entry = args[0] as TemplateLibraryEntry | undefined
          if (!entry?.remove) {
            throw new Error('Template is read-only')
          }
          await entry.remove()
        },
        get title() {
          return trans('designer.templateLibrary.deleteTemplate')
        },
      },
    ])

    return () => {
      disposeCommands()
      disposeProvider()
    }
  },
}

/** 注册模板库菜单与文件上传交互。 */
export const templateLibraryViewPlugin: DesignerPlugin = {
  name: 'builtin:template-library-view',
  setup(ctx) {
    return ctx.commands.registerScoped([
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
        id: 'templateLibrary.upload',
        async run(ctx_, ...args) {
          const providerId = args[0] as string
          const provider = ctx_.templateLibrary.get(providerId)
          if (!provider?.create) {
            throw new Error('Template provider is read-only')
          }
          const file = await pickFile('.json,application/json')
          if (!file) {
            return
          }
          const content = await readFile(file, 'text')
          let raw: unknown
          try {
            raw = JSON.parse(content)
          } catch (cause) {
            throw new DesignerException(
              trans('designer.documentStore.invalidDocumentMessage'),
              {
                cause,
                code: 'document.invalid',
              },
            )
          }
          const { document, skippedTypes } = deserializeDocument(
            raw,
            ctx_.elements,
          )
          if (skippedTypes.length) {
            throw new DesignerException(
              trans('designer.documentStore.skippedElementTypesMessage', {
                elementTypes: skippedTypes.join(', '),
              }),
              { code: 'document.unsupported-elements' },
            )
          }
          await ctx_.commands.invoke(
            'templateLibrary.create',
            providerId,
            document,
          )
        },
        get title() {
          return trans('designer.templateLibrary.uploadTemplate')
        },
      },
    ])
  },
}

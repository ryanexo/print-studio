import type { ErrorRuntime, PrintDocument } from '@printstack/print-studio'

import { createDesigner, definePlugin } from '@printstack/print-studio'
import { createRemoteTemplateProvider } from '@printstack/print-studio/designer'

import { trans } from '../locales'

export function createRemoteTemplatePlugin(
  manifestUrl: string,
): ReturnType<typeof definePlugin> {
  return definePlugin({
    manifest: {
      apiVersion: '1.0',
      id: 'example:remote-template-library',
      permissions: ['templates'],
      version: '1.0.0',
    },
    setup(context) {
      const provider = createRemoteTemplateProvider({
        id: 'example:remote-template-library',
        manifestUrl,
        title: () => trans('editor.libraryTitle'),
      })
      return context.templateLibrary.register(provider)
    },
  })
}

export function createDesignerForTemplate(
  template: PrintDocument,
  onSave: (document: PrintDocument) => Promise<void>,
  errors: ErrorRuntime,
) {
  return createDesigner({
    errors,
    initialDocument: template,
    onSave,
    storage: false,
  })
}

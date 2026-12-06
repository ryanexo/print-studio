import { cloneDeep } from 'es-toolkit'

import type { Designer } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'
import type { FacadeAccess } from './entities'

import { convertHiprintTemplate } from '../../converters/hiprint'
import { buildSampleInput, inferSourceSchema } from '../../core/data-source'
import { deserializeDocument } from '../../core/document-model'

/** 组装文档生命周期与数据源操作。 */
export function createDocumentFacade(
  access: FacadeAccess,
  elements: EditorContext['elements'],
): Pick<Designer, 'dataSource' | 'document'> {
  return {
    dataSource: {
      get: (reference: string | { key: string }) =>
        cloneDeep(
          access
            .store()
            .dataSource.get(
              typeof reference === 'string' ? reference : reference.key,
            ),
        ),
      getSampleInput: () =>
        cloneDeep(buildSampleInput(access.store().document.data)),
      infer: (value) =>
        access.run('dataSource.infer', () => inferSourceSchema(value)),
      get list() {
        return cloneDeep(access.store().dataSource.list)
      },
      remove: (reference: string | { key: string }) =>
        access.run('dataSource.remove', () =>
          access.command(
            'dataSource.remove',
            typeof reference === 'string' ? reference : reference.key,
          ),
        ),
      upsert: (
        ...args: Parameters<
          ReturnType<EditorContext['store']>['dataSource']['upsert']
        >
      ) =>
        access.run('dataSource.upsert', () =>
          access.command('dataSource.upsert', ...cloneDeep(args)),
        ),
    },
    document: {
      convertHiprint(raw, options) {
        return access.run('document.convertHiprint', () => {
          const converted = convertHiprintTemplate(raw, options)
          return {
            ...deserializeDocument(converted.document, elements),
            warnings: converted.warnings,
          }
        })
      },
      create: () => access.command('document.create'),
      get data() {
        return access.store().document.getDocument()
      },
      get dirty() {
        return access.store().document.dirty
      },
      getPersistent: () => access.store().document.getPersistentDocument(),
      load: (
        ...args: Parameters<
          ReturnType<EditorContext['store']>['document']['load']
        >
      ) =>
        access.run('document.load', () =>
          access.command('document.load', ...args),
        ),
      loadJson: (json: string) =>
        access.run('document.loadJson', () =>
          access.command('document.loadJson', json),
        ),
      normalize(raw: unknown) {
        return access.run('document.normalize', () =>
          deserializeDocument(cloneDeep(raw), elements),
        )
      },
      rename: (name: string) =>
        access.run('document.rename', () =>
          access.command('document.rename', name),
        ),
      save: () =>
        access.command<
          ReturnType<ReturnType<EditorContext['store']>['document']['save']>
        >('document.save'),
      suspendPersistence: () => access.store().document.suspendPersistence(),
    },
  }
}

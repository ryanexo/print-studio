import { cloneDeep } from 'es-toolkit'

import type { Designer } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'
import type { TemplateLibraryEntry } from '../template-library/types'
import type { FacadeAccess } from './entities'

import { createRemoteTemplateProvider } from '../template-library/remote-provider'

/** 组装模板库，注册的来源随门面释放。 */
export function createTemplateLibraryFacade(
  access: FacadeAccess,
  ctx: Pick<EditorContext, 'templateLibrary'>,
  onDispose: (cleanup: () => void) => () => void,
): Designer['templateLibrary'] {
  const templateLibrary: Designer['templateLibrary'] = {
    apply: (entry) => access.command('templateLibrary.apply', entry),
    collect: () =>
      access.run('templateLibrary.collect', () =>
        ctx.templateLibrary.collect(),
      ),
    create: (providerId, document) =>
      access.command('templateLibrary.create', providerId, document),
    get: (providerId) =>
      access.run('templateLibrary.get', () =>
        ctx.templateLibrary.get(providerId),
      ),
    list: () =>
      access.run('templateLibrary.list', () => ctx.templateLibrary.list()),
    load: (entryOrProvider: string | TemplateLibraryEntry, entryId?: string) =>
      access.run('templateLibrary.load', async () => {
        let entry: TemplateLibraryEntry | undefined
        if (typeof entryOrProvider === 'string') {
          const provider = ctx.templateLibrary.get(entryOrProvider)
          const entries = await provider?.list()
          entry = entries?.find((item) => item.id === entryId)
        } else {
          entry = entryOrProvider
        }
        if (!entry) {
          throw new Error(
            `Template library entry not found: ${entryOrProvider}/${entryId}`,
          )
        }
        return cloneDeep(await entry.load())
      }),
    register(provider) {
      return access.run('templateLibrary.register', () => {
        const unregister = ctx.templateLibrary.register(provider)
        const forget = onDispose(unregister)
        return () => {
          forget()
          unregister()
        }
      })
    },
    registerRemote: (options) =>
      templateLibrary.register(createRemoteTemplateProvider(options)),
    remove: (entry) => access.command('templateLibrary.delete', entry),
    update: (entry, document) =>
      access.command('templateLibrary.update', entry, document),
  }

  return templateLibrary
}

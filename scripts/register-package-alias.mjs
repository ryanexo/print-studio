import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { resolvePackageAlias } from './package-alias-resolver.ts'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      !specifier.startsWith('@/') ||
      !context.parentURL?.startsWith('file:')
    ) {
      return nextResolve(specifier, context)
    }

    const target = resolvePackageAlias(
      specifier,
      fileURLToPath(context.parentURL),
    )
    if (!target) {
      return nextResolve(specifier, context)
    }
    return nextResolve(pathToFileURL(target).href, context)
  },
})

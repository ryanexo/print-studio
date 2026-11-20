import type { AppBootstrapOptions, AppHandle } from './startup/context'

import { StartupContext } from './startup/context'
import { StartupPipeline } from './startup/pipeline'
import {
  initializePageStage,
  installDesignerStage,
  installPluginsStage,
  loadApplicationStage,
  mountWorkspaceStage,
  prepareIntegrationStage,
  restoreLocaleStage,
  revealWorkspaceStage,
} from './startup/stages'

export type { AppBootstrapOptions } from './startup/context'

export async function createApp(
  options: AppBootstrapOptions = {},
): Promise<AppHandle> {
  const context = new StartupContext(options)
  const pipeline = new StartupPipeline([
    initializePageStage,
    loadApplicationStage,
    prepareIntegrationStage,
    installDesignerStage,
    installPluginsStage,
    restoreLocaleStage,
    mountWorkspaceStage,
    revealWorkspaceStage,
  ])

  await pipeline.run(context)

  return { dispose: () => context.lifecycle.dispose() }
}

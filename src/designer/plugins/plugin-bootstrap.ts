import type { RegistryOptions } from '@/runtime/registries'

import { penPluginResources } from '@/plugins/pen/resources'

import type { PluginResources } from './types'

const builtinResources: readonly PluginResources[] = [penPluginResources]

/** 资源先于文档加载，交互插件仍由插件管理器在上下文就绪后装配。 */
export function preparePluginRegistries(
  options: RegistryOptions,
  resources: readonly PluginResources[] = builtinResources,
): RegistryOptions {
  return {
    ...options,
    elements: [
      ...resources.flatMap((resource) => resource.elements()),
      ...(options.elements ?? []),
    ],
  }
}

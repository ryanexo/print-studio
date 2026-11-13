import type { RegistryOptions } from '@/runtime/registries'

import { registerPluginLocale } from '@/locales/plugin-locales'
import { penPluginResources } from '@/plugins/pen/resources'

import type { PluginResources } from './types'

const builtinResources: readonly PluginResources[] = [penPluginResources]

export function registerPluginResourceLocales(
  resources: readonly PluginResources[] = builtinResources,
): () => void {
  const releases: (() => void)[] = []
  try {
    for (const resource of resources) {
      for (const locale of resource.locales ?? []) {
        releases.push(registerPluginLocale(locale))
      }
    }
  } catch (error) {
    for (const release of releases.reverse()) {
      release()
    }
    throw error
  }
  return () => {
    for (const release of releases.reverse()) {
      release()
    }
  }
}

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

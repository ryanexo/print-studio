import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * 插件注册状态 store：记录已安装插件名单与各插件的生命周期状态。
 *
 * - `add(name)` / `remove(name)`：维护已安装插件名单，`remove` 一并清除其状态；
 * - `transition(name, status)`：更新插件状态（取值见 PluginStatus）。
 *
 * 通过 `store.plugin.*` 命名空间访问。
 */
export function createPluginStore() {
  return defineStore('editor-plugin', () => {
    const installedPluginNames = ref<string[]>([])
    const statuses = ref<Record<string, string>>({})

    /** 更新插件的生命周期状态。 */
    function transition(name: string, status: string): void {
      statuses.value[name] = status
    }

    function addInstalledPlugin(name: string): void {
      if (!installedPluginNames.value.includes(name)) {
        installedPluginNames.value.push(name)
      }
    }

    function removeInstalledPlugin(name: string): void {
      delete statuses.value[name]
      installedPluginNames.value = installedPluginNames.value.filter(
        (item) => item !== name,
      )
    }
    return {
      add: addInstalledPlugin,
      names: installedPluginNames,
      remove: removeInstalledPlugin,
      statuses,
      transition,
    }
  })()
}

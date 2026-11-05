import { defineStore } from 'pinia'
import { ref } from 'vue'

export function createPluginStore() {
  return defineStore('editor-plugin', () => {
    const installedPluginNames = ref<string[]>([])

    function addInstalledPlugin(name: string): void {
      if (!installedPluginNames.value.includes(name)) {
        installedPluginNames.value.push(name)
      }
    }

    function removeInstalledPlugin(name: string): void {
      installedPluginNames.value = installedPluginNames.value.filter(
        (item) => item !== name,
      )
    }
    return {
      add: addInstalledPlugin,
      names: installedPluginNames,
      remove: removeInstalledPlugin,
    }
  })()
}

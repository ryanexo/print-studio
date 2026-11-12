import { defineStore } from 'pinia'
import { ref } from 'vue'

export function createPluginStore() {
  return defineStore('editor-plugin', () => {
    const installedPluginNames = ref<string[]>([])
    const statuses = ref<Record<string, string>>({})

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

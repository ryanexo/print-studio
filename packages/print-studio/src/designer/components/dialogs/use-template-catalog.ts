import { onScopeDispose, ref } from 'vue'

import type { EditorContext } from '@/designer/context/editor-context'
import type { TemplateLibraryCatalog } from '@/designer/template-library/types'

/**
 * 模板库目录加载：聚合所有来源，单个来源失败不影响其他来源。
 * generation 守卫防止对话框关闭 / 重开后的过期响应覆盖新状态；
 * 失败经 ctx.errors 统一上报，同时在目录中保留内联展示并支持重试。
 */
export function useTemplateCatalog(ctx: EditorContext) {
  const catalog = ref<TemplateLibraryCatalog>({ failures: [], sections: [] })
  const loading = ref(false)
  let loadGeneration = 0

  async function load(): Promise<void> {
    loadGeneration += 1
    const generation = loadGeneration
    loading.value = true

    try {
      const result = await ctx.templateLibrary.collect()
      if (generation !== loadGeneration) {
        return
      }

      catalog.value = result
      for (const failure of result.failures) {
        void ctx.errors.capture(failure.error, { source: 'templateLibrary' })
      }
    } catch (error) {
      if (generation === loadGeneration) {
        void ctx.errors.capture(error, { source: 'templateLibrary' })
      }
    } finally {
      if (generation === loadGeneration) {
        loading.value = false
      }
    }
  }

  function invalidate(): void {
    loadGeneration += 1
  }

  onScopeDispose(invalidate)

  return { catalog, invalidate, load, loading }
}

import type {
  TemplateLibraryCatalog,
  TemplateLibraryFailure,
  TemplateLibraryProvider,
  TemplateLibrarySection,
} from './types'

/**
 * 模板库注册表：按来源（provider）聚合模板。
 * 同 id 重复注册后者覆盖前者，注销后恢复；单个来源失败不影响其他来源。
 */
export class TemplateLibraryRegistry {
  private readonly providers = new Map<string, TemplateLibraryProvider[]>()

  /** 聚合所有来源的模板；失败的来源记录在 failures 中，由调用方统一上报 */
  async collect(): Promise<TemplateLibraryCatalog> {
    const providers = this.list()
    const sections: TemplateLibrarySection[] = []
    const failures: TemplateLibraryFailure[] = []

    const results = await Promise.all(
      providers.map(
        async (
          provider,
        ): Promise<TemplateLibraryFailure | TemplateLibrarySection> => {
          let title = provider.id
          try {
            title = provider.title()
            const entries = await provider.list()
            return { entries, providerId: provider.id, title }
          } catch (error) {
            return { error, providerId: provider.id, title }
          }
        },
      ),
    )

    for (const result of results) {
      if ('entries' in result) {
        sections.push(result)
      } else {
        failures.push(result)
      }
    }

    return { failures, sections }
  }

  get(id: string): TemplateLibraryProvider | undefined {
    return this.providers.get(id)?.at(-1)
  }

  list(): TemplateLibraryProvider[] {
    return [...this.providers.keys()].flatMap((id) => {
      const provider = this.get(id)
      return provider ? [provider] : []
    })
  }

  register(provider: TemplateLibraryProvider): () => void {
    const registrations = this.providers.get(provider.id) ?? []
    registrations.push(provider)
    this.providers.set(provider.id, registrations)

    return () => {
      const index = registrations.indexOf(provider)
      if (index < 0) {
        return
      }

      registrations.splice(index, 1)
      if (registrations.length === 0) {
        this.providers.delete(provider.id)
      }
    }
  }
}

import type { PrintDocument } from '../../core/types'
import type { TemplateLibraryEntry, TemplateLibraryProvider } from './types'

import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'

/** 远程清单中的模板项：document 内联文档，或 url 指向文档 JSON（相对清单地址解析） */
export interface RemoteTemplateManifestItem {
  /** 可选分类，透传给模板条目。 */
  category?: string
  /** 可选描述，透传给模板条目。 */
  description?: string
  /** 内联文档；同时提供 `url` 时优先使用内联文档。 */
  document?: PrintDocument
  /** 模板条目标识。 */
  id: string
  /** 模板展示名。 */
  name: string
  /** 文档 JSON 地址；相对清单地址解析。 */
  url?: string
}

/** 远程模板清单：`manifestUrl` 返回的 JSON 结构。 */
export interface RemoteTemplateManifest {
  /** 清单包含的模板项列表。 */
  templates: RemoteTemplateManifestItem[]
}

/** 远程模板库来源的配置项。 */
export interface RemoteTemplateProviderOptions {
  /** 自定义请求（鉴权、代理、测试替身）；缺省使用全局 fetch */
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>
  /** 附加到每个请求的请求头（如鉴权令牌）。 */
  headers?: Record<string, string>
  /** 来源的全局唯一标识。 */
  id: string
  /** 清单地址，返回 RemoteTemplateManifest JSON */
  manifestUrl: string
  /** 来源展示名（分组标题） */
  title: () => string
}

/**
 * 创建远程模板库来源：宿主通过插件 `ctx.templateLibrary.register(createRemoteTemplateProvider(...))` 接入。
 *
 * 请求失败、HTTP 状态非 2xx 或清单的 `templates` 不是数组时抛出 {@link DesignerException}；
 * 模板条目的文档在选用时按需拉取。
 *
 * @param options - 来源配置项，见 {@link RemoteTemplateProviderOptions}。
 * @returns 模板库来源。
 */
export function createRemoteTemplateProvider(
  options: RemoteTemplateProviderOptions,
): TemplateLibraryProvider {
  const fetcher = options.fetcher ?? ((url, init) => fetch(url, init))

  function createRemoteFailure(
    url: string,
    cause?: unknown,
  ): DesignerException {
    return new DesignerException(
      trans('designer.templateLibrary.remoteFailed', { url }),
      { cause, code: 'template-library.remote-failed' },
    )
  }

  async function requestJson(url: string): Promise<unknown> {
    try {
      const response = await fetcher(url, { headers: options.headers })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      return await response.json()
    } catch (cause) {
      throw createRemoteFailure(url, cause)
    }
  }

  function toEntry(item: RemoteTemplateManifestItem): TemplateLibraryEntry {
    return {
      category: item.category,
      description: item.description,
      id: item.id,
      async load() {
        if (item.document) {
          return item.document
        }
        if (!item.url) {
          throw createRemoteFailure(item.id)
        }
        const base = new URL(options.manifestUrl, location.href)
        const documentUrl = new URL(item.url, base)
        const document = await requestJson(documentUrl.href)
        return document as PrintDocument
      },
      name: item.name,
    }
  }

  return {
    id: options.id,
    async list() {
      const manifest = (await requestJson(
        options.manifestUrl,
      )) as null | RemoteTemplateManifest
      if (!Array.isArray(manifest?.templates)) {
        throw createRemoteFailure(options.manifestUrl)
      }
      return manifest.templates.map(toEntry)
    },
    title: options.title,
  }
}

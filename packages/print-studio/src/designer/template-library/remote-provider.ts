import type { PrintDocument } from '../../core/types'
import type { TemplateLibraryEntry, TemplateLibraryProvider } from './types'

import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'

/** 远程清单中的模板项：document 内联文档，或 url 指向文档 JSON（相对清单地址解析） */
export interface RemoteTemplateManifestItem {
  category?: string
  description?: string
  document?: PrintDocument
  id: string
  name: string
  url?: string
}

export interface RemoteTemplateManifest {
  templates: RemoteTemplateManifestItem[]
}

export interface RemoteTemplateProviderOptions {
  /** 自定义请求（鉴权、代理、测试替身）；缺省使用全局 fetch */
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>
  headers?: Record<string, string>
  id: string
  /** 清单地址，返回 RemoteTemplateManifest JSON */
  manifestUrl: string
  title: () => string
}

/** 远程模板库来源：宿主通过插件 `ctx.templateLibrary.register(createRemoteTemplateProvider(...))` 接入 */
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

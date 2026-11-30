import type { PrintDocument } from '../../core/types'

/** 模板库条目：列表阶段只暴露元信息，文档在选用时才惰性加载（便于远程按需拉取） */
export interface TemplateLibraryEntry {
  category?: string
  description?: string
  id: string
  /** 加载完整文档；失败应抛出 DesignerException */
  load: () => PrintDocument | Promise<PrintDocument>
  name: string
  remove?: () => Promise<void>
  update?: (document: PrintDocument) => Promise<void>
}

/** 模板库来源：内置、远程接口、宿主自定义等均实现此契约后注册 */
export interface TemplateLibraryProvider {
  create?: (document: PrintDocument) => Promise<void>
  /** 全局唯一标识，如 'builtin'、'my-company:remote' */
  id: string
  list: () => Promise<TemplateLibraryEntry[]> | TemplateLibraryEntry[]
  /** 来源展示名（分组标题） */
  title: () => string
}

export interface TemplateLibrarySection {
  entries: TemplateLibraryEntry[]
  providerId: string
  title: string
}

export interface TemplateLibraryFailure {
  error: unknown
  providerId: string
  title: string
}

export interface TemplateLibraryCatalog {
  failures: TemplateLibraryFailure[]
  sections: TemplateLibrarySection[]
}

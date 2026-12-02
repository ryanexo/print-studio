import type { PrintDocument } from '../../core/types'

/** 模板库条目：列表阶段只暴露元信息，文档在选用时才惰性加载（便于远程按需拉取） */
export interface TemplateLibraryEntry {
  /** 可选分类名，用于模板库界面按分类筛选与展示。 */
  category?: string
  /** 可选描述。 */
  description?: string
  /** 来源内唯一的模板标识。 */
  id: string
  /** 加载完整文档；失败应抛出 DesignerException */
  load: () => PrintDocument | Promise<PrintDocument>
  /** 模板展示名。 */
  name: string
  /** 删除该模板；未声明时界面隐藏删除入口。 */
  remove?: () => Promise<void>
  /** 以新文档覆盖保存该模板；未声明时界面隐藏更新入口。 */
  update?: (document: PrintDocument) => Promise<void>
}

/** 模板库来源：内置、远程接口、宿主自定义等均实现此契约后注册 */
export interface TemplateLibraryProvider {
  /** 将文档保存为该来源的新模板；未声明时该来源不作为保存目标。 */
  create?: (document: PrintDocument) => Promise<void>
  /** 全局唯一标识，如 'builtin'、'my-company:remote' */
  id: string
  /** 返回该来源的全部模板条目。 */
  list: () => Promise<TemplateLibraryEntry[]> | TemplateLibraryEntry[]
  /** 来源展示名（分组标题） */
  title: () => string
}

/** 模板库目录中的单个来源分组：来源加载成功时的聚合结果。 */
export interface TemplateLibrarySection {
  /** 该来源的模板条目列表。 */
  entries: TemplateLibraryEntry[]
  /** 来源的 provider id。 */
  providerId: string
  /** 分组标题。 */
  title: string
}

/** 单个来源加载失败的记录：来源加载失败不影响其他来源分组。 */
export interface TemplateLibraryFailure {
  /** 失败原因的原始错误。 */
  error: unknown
  /** 来源的 provider id。 */
  providerId: string
  /** 来源展示名；标题求值失败时回退为 provider id。 */
  title: string
}

/** 模板库目录：聚合所有来源的分组与失败记录。 */
export interface TemplateLibraryCatalog {
  /** 加载失败的来源记录列表。 */
  failures: TemplateLibraryFailure[]
  /** 成功加载的来源分组列表。 */
  sections: TemplateLibrarySection[]
}

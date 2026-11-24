/** 服务端接受的文档结构；其他字段由打印器处理。 */
export interface StoredDocument {
  [key: string]: unknown
  name: string
  pages: unknown[]
  parserVersion: string
}

/** 会话所属用户与租户。 */
export interface Owner {
  login: string
  tenantId: string
  userId: string
}

export type ExportFormat = 'html' | 'pdf'
export interface ExportPayload {
  document: StoredDocument
  input?: Record<string, unknown>
}
export interface QueuedJob {
  format: ExportFormat
  id: string
  payload: string
}
export interface ExportResult {
  bytes: Uint8Array
  warnings: unknown[]
}

export interface Revision {
  revision: number
  updatedAt: number
}

export interface Workspace extends Revision {
  document: StoredDocument
}

export interface TemplateSummary extends Revision {
  createdAt: number
  id: string
  name: string
}

export interface Template extends TemplateSummary {
  document: StoredDocument
}

export interface ExportJob {
  createdAt: number
  error: null | string
  expiresAt: number
  format: ExportFormat
  id: string
  status: 'cancelled' | 'completed' | 'failed' | 'queued' | 'running'
  updatedAt: number
  warnings: unknown[]
}

/** 持久化操作契约，可由其他存储实现替换。 */
export interface SaasStore {
  authenticate(tenant: string, login: string, password: string): null | string
  cancelJob(owner: Owner, id: string): boolean
  cleanup(): void
  close(): void
  createJob(
    owner: Owner,
    format: ExportFormat,
    payload: ExportPayload,
    lifetime: number,
  ): ExportJob | null
  createTemplate(owner: Owner, document: StoredDocument): null | Template
  createUser(tenant: string, login: string, password: string): void
  deleteTemplate(owner: Owner, id: string, revision: number): boolean
  failJob(id: string, message: string): void
  failPendingJobs(): void
  finishJob(id: string, result: Uint8Array, warnings: unknown[]): void
  getJob(owner: Owner, id: string): ExportJob | null
  getJobResult(
    owner: Owner,
    id: string,
  ): null | { format: ExportFormat; result: Uint8Array }
  getPreferences(owner: Owner): Record<string, string>
  getTemplate(owner: Owner, id: string): null | Template
  getWorkspace(owner: Owner): null | Workspace
  listTemplates(owner: Owner): TemplateSummary[]
  logout(token: string): void
  nextJob(): null | QueuedJob
  recoverJobs(): void
  saveWorkspace(
    owner: Owner,
    revision: number,
    document: StoredDocument,
  ): null | Revision
  session(token: string): null | Owner
  setPreference(owner: Owner, key: string, value: string): void
  startJob(id: string): boolean
  updateTemplate(
    owner: Owner,
    id: string,
    revision: number,
    document: StoredDocument,
  ): null | Template
}

/** 导出渲染器契约，接收取消信号并返回文件内容。 */
export interface ExportRenderer {
  close(): Promise<void>
  render(
    format: ExportFormat,
    payload: ExportPayload,
    signal?: AbortSignal,
  ): Promise<ExportResult>
}
export interface JobProcessor {
  cancel(owner: Owner, id: string): boolean
  close(): Promise<void>
  wake(): Promise<void> | undefined
}
export interface ServerConfig {
  features: { exports: boolean; templates: boolean; workspace: boolean }
  jobLifetimeMs: number
  origin?: string
  secureCookies?: boolean
}

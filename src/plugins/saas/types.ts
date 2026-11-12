import type { PrintDocument } from '@/core/types'
import type {
  DesignerPluginFactory,
  PluginDefinition,
} from '@/designer/plugins/types'
import type { PrintStudioOptions } from '@/studio-types'

import type { SaasPluginOptions } from './plugin'

export interface SaasWorkspaceRecord {
  document: PrintDocument
  revision: number
  updatedAt: number
}

export interface SaasWorkspaceSave {
  revision: number
  updatedAt: number
}

export interface SaasFeatures {
  exports: boolean
  templates: boolean
  workspace: boolean
}

export interface SaasConfiguration {
  features: SaasFeatures
  mode: string
}

export interface SaasSession {
  user: unknown
}

export interface SaasTemplateRecord {
  createdAt: number
  document?: PrintDocument
  id: string
  name: string
  revision: number
  updatedAt: number
}

export interface SaasExportJob {
  createdAt: number
  error?: string
  expiresAt: number
  format: 'html' | 'pdf'
  id: string
  status: 'cancelled' | 'completed' | 'failed' | 'queued' | 'running'
  updatedAt: number
  warnings: string[]
}

export interface SaasClient {
  cancelExport(id: string): Promise<void>
  createTemplate(document: PrintDocument): Promise<SaasTemplateRecord>
  deleteTemplate(id: string, revision: number): Promise<void>
  downloadExport(id: string): Promise<Blob>
  getConfig(): Promise<SaasConfiguration>
  getExport(id: string): Promise<SaasExportJob>
  getPreferences(): Promise<Record<string, string>>
  getSession(): Promise<SaasSession>
  getTemplate(id: string): Promise<SaasTemplateRecord>
  getWorkspace(): Promise<null | SaasWorkspaceRecord>
  listTemplates(): Promise<SaasTemplateRecord[]>
  logout(): Promise<void>
  saveWorkspace(
    revision: number,
    document: PrintDocument,
  ): Promise<SaasWorkspaceSave>
  setPreference(key: string, value: string): Promise<void>
  submitExport(
    format: 'html' | 'pdf',
    document: PrintDocument,
    input?: Record<string, unknown>,
  ): Promise<SaasExportJob>
  updateTemplate(
    id: string,
    revision: number,
    document: PrintDocument,
  ): Promise<SaasTemplateRecord>
}

export interface SaasPaths {
  config: string
  exports: string
  preferences: string
  session: string
  templates: string
  workspace: string
}

export interface SaasHooks {
  onLogout?: () => Promise<void> | void
  onUnauthorized?: (error: unknown) => Promise<void> | void
}

export interface SaasClientOptions {
  api?: Partial<SaasClient>
  baseUrl?: string
  credentials?: RequestCredentials
  fetcher?: typeof fetch
  headers?: (() => HeadersInit | Promise<HeadersInit>) | HeadersInit
  hooks?: SaasHooks
  paths?: Partial<SaasPaths>
}

export interface SaasPreparationOptions extends Omit<
  SaasPluginOptions,
  'initialRevision' | 'initialSnapshot'
> {
  authenticate?: boolean
  discoverFeatures?: boolean
  onError?: (error: unknown) => void
  preferences?: boolean
}

export interface PreparedSaas {
  designerOptions: Pick<
    PrintStudioOptions,
    | 'initialDocument'
    | 'persistPreferences'
    | 'preferenceStorage'
    | 'storage'
    | 'strictInitialDocument'
  >
  dispose(): void
  plugin: PluginDefinition
}

export interface SaasIntegration
  extends DesignerPluginFactory<SaasPluginOptions>, SaasClient {
  prepare(options?: SaasPreparationOptions): Promise<PreparedSaas>
}

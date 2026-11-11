import type { RenderProgress } from '@/core/render/render-task'
import type { PrintDocument } from '@/core/types'
import type { Translations } from '@/locales/types'

import { DesignerException } from '@/core/errors'

import type { HtmlParseOptions } from '../html/html-parser'

export interface RenderWorkerRequest {
  id: number
  locale: {
    fallback: string
    fallbackMessages: Translations
    messages: Translations
    name: string
  }
  task: {
    document: PrintDocument
    input?: Record<string, unknown>
    kind: 'html' | 'prepare'
    options?: HtmlParseOptions
  }
}

export interface RenderWorkerFailure {
  code?: string
  kind: 'domain' | 'error'
  message: string
  stack?: string
  userMessage?: string
}

export interface RenderWorkerCheckpoint {
  checkpoint: number
  id: number
  progress?: RenderProgress
}

export interface RenderWorkerContinue {
  id: number
  resume: number
}

export type RenderWorkerOutput =
  | { document: PrintDocument; kind: 'prepare'; warnings: string[] }
  | { html: string; kind: 'html'; warnings: string[] }

export type RenderWorkerResponse =
  | { error: RenderWorkerFailure; id: number; ok: false }
  | { id: number; ok: true; output: RenderWorkerOutput }

export function serializeRenderError(error: unknown): RenderWorkerFailure {
  if (error instanceof DesignerException) {
    return {
      code: error.code,
      kind: 'domain',
      message: error.message,
      stack: error.stack,
      userMessage: error.userMessage,
    }
  }

  return {
    kind: 'error',
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  }
}

export function restoreRenderError(failure: RenderWorkerFailure): Error {
  const error =
    failure.kind === 'domain'
      ? new DesignerException(failure.userMessage ?? failure.message, {
          code: failure.code,
          detail: failure.message,
        })
      : new Error(failure.message)

  if (failure.stack) {
    error.stack = failure.stack
  }

  return error
}

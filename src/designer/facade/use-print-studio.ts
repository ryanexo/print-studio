import {
  getCurrentScope,
  hasInjectionContext,
  inject,
  onScopeDispose,
} from 'vue'

import type { DesignStudio, PrintStudioOptions } from '@/studio-types'

import { createPrintStudio } from '@/studio'

import type { EditorContext } from '../context/editor-context'

import { EditorContextKey } from '../context/editor-runtime'
import { createStudioFacade } from './print-studio'

export interface UsePrintStudioOptions extends PrintStudioOptions {
  context?: EditorContext
}

export function usePrintStudio(
  options: UsePrintStudioOptions = {},
): DesignStudio {
  const inherited = hasInjectionContext()
    ? inject(EditorContextKey, null)
    : null
  const context = options.context ?? inherited
  const studio = context
    ? createStudioFacade(context, options)
    : createPrintStudio(options)
  if (getCurrentScope()) {
    onScopeDispose(studio.dispose)
  }
  return studio
}

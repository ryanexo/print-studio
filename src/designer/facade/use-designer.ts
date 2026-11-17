import {
  getCurrentScope,
  hasInjectionContext,
  inject,
  onScopeDispose,
} from 'vue'

import type { Designer, DesignerOptions } from '@/designer-types'

import { createDesigner } from '@/create-designer'

import type { EditorContext } from '../context/editor-context'

import { EditorContextKey } from '../context/editor-runtime'
import { createDesignerFacade } from './designer-facade'

export interface UseDesignerOptions extends DesignerOptions {
  context?: EditorContext
}

export function useDesigner(options: UseDesignerOptions = {}): Designer {
  const inherited = hasInjectionContext()
    ? inject(EditorContextKey, null)
    : null
  const context = options.context ?? inherited
  const studio = context
    ? createDesignerFacade(context, options)
    : createDesigner(options)
  if (getCurrentScope()) {
    onScopeDispose(studio.dispose)
  }
  return studio
}

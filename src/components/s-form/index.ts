import './builtin'

export {
  getSFormAdapter,
  setSFormAdapter,
  tdesignSFormAdapter,
} from './adapter'
export type { SFormAdapter, SFormValidateResult } from './adapter'
export { SFormContextKey } from './context'
export type { SFormContext } from './context'
export {
  getSFormDiagnostics,
  reportError,
  reportWarning,
  resetSFormDiagnostics,
  setSFormDiagnostics,
} from './diagnostics'
export type { SFormDiagnostics } from './diagnostics'
export {
  BUILTIN_LAYOUT_TYPES,
  getSFormComponent,
  getSFormLayout,
  isBuiltinSFormLayoutType,
  registerSFormComponent,
  registerSFormComponents,
  registerSFormLayout,
  registerSFormLayouts,
  unregisterSFormComponent,
  unregisterSFormLayout,
} from './registry'
export type { RegisterSFormOptions, SFormBuiltinLayoutType } from './registry'
export { default as SForm } from './SForm'
export * from './types'
export {
  buildAncestorGroups,
  cloneValue,
  cloneValues,
  collectFieldPaths,
  collectHiddenFieldPaths,
  executeRevealChain,
  omitPaths,
} from './utils'

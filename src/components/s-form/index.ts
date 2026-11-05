import './builtin'

export {
  getSFormAdapter,
  setSFormAdapter,
  tdesignSFormAdapter,
} from './adapter'
export type {
  SFormAdapter,
  SFormItemBindingInput,
  SFormRuleCheckResult,
} from './adapter'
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
export { SFormFieldContextKey, useSFormFieldStatus } from './field-status'
export type { SFormFieldStatus } from './field-status'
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
export { createSFormStateStore, resolveFieldStatus } from './states'
export type {
  SFormStateStore,
  SFormStateStoreConfig,
  SFormValidateTrigger,
} from './states'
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

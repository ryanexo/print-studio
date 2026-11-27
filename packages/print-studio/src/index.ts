export { installBrowserErrors } from './components/error-fallback/browser'
export { createErrorRuntime } from './components/error-fallback/core'
export type {
  ErrorEvent,
  ErrorRule,
  ErrorRuntime,
} from './components/error-fallback/core'
export { installVueErrors } from './components/error-fallback/vue'
export { convertHiprintTemplate } from './converters/hiprint'
export type {
  HiprintConversionOptions,
  HiprintConversionResult,
  HiprintConversionWarning,
  HiprintElementType,
} from './converters/hiprint'
export { createBem, DEFAULT_CLASS_PREFIX } from './core/bem'
export { INITIAL_PARSER_VERSION } from './core/parser-version'
export type {
  FontRequest,
  PrintFont,
  RenderResources,
} from './core/render/fonts'
export { DEFAULT_IMAGE_LOAD_TIMEOUT_MS } from './core/runtime-config'
export type { RuntimeConfig, RuntimeConfigOptions } from './core/runtime-config'
export type {
  DataSource,
  DataSourceField,
  ElementNode,
  PageNode,
  PageTemplate,
  PrintDocument,
} from './core/types'
export { createDesigner } from './create-designer'
export type * from './designer-types'
export { installBuiltinCommands } from './designer/commands/builtins'
export { createEditorContext } from './designer/context/editor-context'
export { createEditorRuntime } from './designer/context/editor-runtime'
export { getDesignerContext } from './designer/facade/bindings'
export { PLUGIN_API_VERSION } from './designer/plugins/extension-points'
export type {
  ExtensionContribution,
  ExtensionEntry,
  ExtensionKind,
  ExtensionPointDefinition,
} from './designer/plugins/extension-points'
export type {
  PluginCommand,
  PluginContext,
  PluginView,
} from './designer/plugins/plugin-context'
export { createSandboxedPlugin } from './designer/plugins/sandbox-plugin'
export type { SandboxedPluginOptions } from './designer/plugins/sandbox-plugin'
export { definePlugin } from './designer/plugins/types'
export type {
  DesignerPluginFactory,
  LazyPlugin,
  PluginDefinition,
  PluginDependency,
  PluginFunction,
  PluginInput,
  PluginManifest,
  PluginPermission,
  PluginResources,
  PluginStatus,
} from './designer/plugins/types'
export { createLocalPreferenceStorage } from './designer/services/preference-storage'
export { loadBuiltinDocument } from './designer/template-library/builtin-templates'
export type { DesignerStartupOptions, StartupStage } from './designer/types'
export { builtinElements } from './elements'
export { penElement } from './elements/definitions/pen-element'
export { penPointToPage, readPenPath } from './elements/pen/geometry'
export type { TableProps } from './elements/table/table-style'
export {
  configureAppI18n,
  createLocalLocaleLoader,
  createRemoteLocaleLoader,
  DEFAULT_LOCALE,
  registerLocaleMessages,
  restoreLocale,
  setLocale,
} from './locales'
export type { AppI18nOptions } from './locales'
export {
  createPluginLocale,
  registerPluginLocale,
} from './locales/plugin-locales'
export type { PluginLocale } from './locales/plugin-locales'
export { trans } from './locales/runtime'
export type { LocaleLoader, LocaleStorage, Translations } from './locales/types'
export type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from './parser'
export type { DocumentParser, ParserRegistry } from './parser/types'
export type {
  BrowserOutputOptions,
  PreviewHandle,
} from './runtime/browser-output'
export { createPrinter } from './runtime/print-renderer'

export type {
  PrintTarget,
  PrintTargetOptions,
  PrintTargetRequest,
  PrintTargetResult,
  PrintTargetTypes,
} from './runtime/print-target'

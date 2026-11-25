import type { Plugin } from 'vite'

import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { build, mergeConfig } from 'vite'

import { scopeToPrintStudio } from './scoped-css-plugin.ts'
import { createSharedConfig } from './shared-config.ts'

const sharedModules: Record<string, { exports: string[]; key: string }> = {
  'components/popup-layer/container': {
    exports: ['PopupContainerKey'],
    key: 'popupContainer',
  },
  'components/s-form/context': {
    exports: ['SFormContextKey'],
    key: 'formContext',
  },
  'components/s-form/field-status': {
    exports: ['SFormFieldContextKey', 'useSFormFieldStatus'],
    key: 'fieldStatus',
  },
  'composables/use-z-index': {
    exports: ['ZIndexKey', 'useZIndex'],
    key: 'zIndex',
  },
  'core/errors': {
    exports: ['DesignerException', 'isDesignerException', 'describeError'],
    key: 'errors',
  },
  'designer/commands/domain-commands': {
    exports: ['installDomainCommands'],
    key: 'domainCommands',
  },
  'designer/context/editor-runtime': {
    exports: ['EditorContextKey', 'createEditorRuntime'],
    key: 'editorRuntime',
  },
  'designer/context/editor-view': {
    exports: [
      'bindEditorView',
      'disposeEditorView',
      'getEditorViewClassPrefix',
    ],
    key: 'editorView',
  },
  'designer/context/inspector-layout': {
    exports: ['provideInspectorLayout', 'useInspectorLayout'],
    key: 'inspectorLayout',
  },
  'designer/facade/bindings': {
    exports: [
      'bindDesignerContext',
      'getDesignerContext',
      'onDesignerDispose',
      'unbindDesignerContext',
    ],
    key: 'bindings',
  },
  'designer/services/editor-resources': {
    exports: [
      'bindEditorErrors',
      'bindEditorElements',
      'getEditorErrors',
      'getEditorElements',
    ],
    key: 'editorResources',
  },
  'designer/services/stage-service': {
    exports: [
      'createStageService',
      'getStageService',
      'bindStageService',
      'contentMmFromClient',
      'getScrollElement',
      'getStageController',
      'registerStageController',
      'registerStageElements',
      'scrollToContentPoint',
    ],
    key: 'stageService',
  },
  'locales/runtime': {
    exports: ['DEFAULT_LOCALE', 'defaultMessages', 'i18n', 'trans'],
    key: 'locales',
  },
  'parser/worker/worker-client': {
    exports: ['RenderWorkerClient'],
    key: 'workerClient',
  },
}

function sharedRuntimePlugin(): Plugin {
  const require = createRequire(import.meta.url)
  const vueRequire = createRequire(require.resolve('vue'))
  const runtimeDomRequire = createRequire(
    vueRequire.resolve('@vue/runtime-dom'),
  )
  const runtimeCore = runtimeDomRequire('@vue/runtime-core')
  const root = fileURLToPath(
    new URL('../../packages/print-studio/src/', import.meta.url),
  ).replaceAll('\\', '/')

  return {
    enforce: 'pre',
    load(id) {
      if (!id.startsWith('\0frame-shared:')) {
        return
      }
      const key = id.slice('\0frame-shared:'.length)
      const definition = Object.values(sharedModules).find(
        (entry) => entry.key === key,
      )
      const names =
        key === 'vue' ? Object.keys(runtimeCore) : definition?.exports
      if (!names) {
        throw new Error(`Unknown iframe shared module: ${key}`)
      }
      return `export const { ${names.join(', ')} } = window.__PRINT_STUDIO_FRAME__.shared.${key}`
    },
    name: 'print-studio-frame-shared-runtime',
    async resolveId(source, importer) {
      if (source === '@vue/runtime-core') {
        return '\0frame-shared:vue'
      }
      if (source.startsWith('\0frame-shared:')) {
        return source
      }
      const resolved = await this.resolve(source, importer, { skipSelf: true })
      const path = resolved?.id.replaceAll('\\', '/').replace(/\.ts$/, '')
      const definition = path?.startsWith(root)
        ? sharedModules[path.slice(root.length)]
        : undefined
      if (definition) {
        return `\0frame-shared:${definition.key}`
      }
    },
  }
}

export function designerFramePlugin(): Plugin {
  let source: Promise<{ css: string; script: string }> | undefined
  let isDevelopment = false

  async function bundleFrame(): Promise<{ css: string; script: string }> {
    const output = await build(
      mergeConfig(createSharedConfig(), {
        base: './',
        build: {
          lib: {
            entry: fileURLToPath(
              new URL(
                '../../packages/print-studio/src/designer/frame/entry.ts',
                import.meta.url,
              ),
            ),
            formats: ['iife'],
            name: 'PrintStudioFrame',
          },
          rolldownOptions: { output: { codeSplitting: false } },
          write: false,
        },
        configFile: false,
        define: { 'process.env.NODE_ENV': JSON.stringify('production') },
        plugins: [sharedRuntimePlugin()],
        root: fileURLToPath(
          new URL('../../packages/print-studio/', import.meta.url),
        ),
      }),
    )
    const result = Array.isArray(output) ? output[0] : output
    if (!('output' in result)) {
      throw new Error('Unexpected designer iframe build output')
    }
    const script = result.output.find(
      (entry) => entry.type === 'chunk' && entry.isEntry,
    )
    const css = result.output
      .flatMap((entry) => {
        if (entry.type === 'asset' && entry.fileName.endsWith('.css')) {
          return [String(entry.source)]
        }
        return []
      })
      .join('\n')
    if (!script || script.type !== 'chunk') {
      throw new Error('Missing designer iframe runtime')
    }
    return { css, script: script.code }
  }

  return {
    configResolved(config) {
      isDevelopment = config.command === 'serve'
    },
    load(id) {
      if (id === '\0virtual:print-studio-frame') {
        source ??= bundleFrame()
        return source.then((frame) => `export default ${JSON.stringify(frame)}`)
      }
      if (id === '\0virtual:print-studio-standalone-styles') {
        if (isDevelopment) {
          const entry = fileURLToPath(
            new URL(
              '../../packages/print-studio/src/designer/frame/standalone-styles.ts',
              import.meta.url,
            ),
          )
          return `export { default } from ${JSON.stringify(entry)}`
        }
        source ??= bundleFrame()
        return source.then(async ({ css }) => {
          const result = await postcss([scopeToPrintStudio()]).process(css, {
            from: undefined,
          })
          return `export default ${JSON.stringify(result.css)}`
        })
      }
    },
    name: 'print-studio-designer-frame',
    resolveId(id) {
      if (id === 'virtual:print-studio-frame') {
        return '\0virtual:print-studio-frame'
      }
      if (id === 'virtual:print-studio-standalone-styles') {
        return '\0virtual:print-studio-standalone-styles'
      }
    },
  }
}

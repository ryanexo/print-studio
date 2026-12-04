import type * as Monaco from 'monaco-editor'

import {
  exports as packageExports,
  name as packageName,
} from '../../../packages/print-studio/package.json'
import EditorWorker from './editor-worker.js?worker'
import TsWorker from './ts-worker.js?worker'

export const printStudioPackageUri = `file:///project/node_modules/${packageName}/`

/** 为编辑器和独立源码预览注册 Monaco worker。 */
export function configureMonacoWorkers() {
  const scope = globalThis as typeof globalThis & {
    MonacoEnvironment?: { getWorker: (id: string, label: string) => Worker }
  }
  scope.MonacoEnvironment ??= {
    getWorker(_id, label) {
      if (label === 'typescript' || label === 'javascript') {
        return new TsWorker()
      }
      return new EditorWorker()
    },
  }
}

let configured = false

export function configureTypeScript(monaco: typeof Monaco) {
  if (configured) return
  const ts = monaco.languages.typescript
  ts.typescriptDefaults.setCompilerOptions({
    allowNonTsExtensions: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    paths: Object.fromEntries(
      (['.', './core', './printer'] as const).map((entry) => [
        `${packageName}${entry.slice(1)}`,
        [
          new URL(packageExports[entry].import.types, printStudioPackageUri)
            .href,
        ],
      ]),
    ),
    resolveJsonModule: true,
    target: ts.ScriptTarget.ES2020,
  })
  ts.typescriptDefaults.setEagerModelSync(true)
  configured = true
}

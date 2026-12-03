import EditorWorker from './editor-worker.js?worker'
import TsWorker from './ts-worker.js?worker'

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

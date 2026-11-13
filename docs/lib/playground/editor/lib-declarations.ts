/**
 * 把 dist/lib 的入口 .d.ts 注入 Monaco，使编辑器拥有真实的 print-studio
 * 类型提示与补全。依赖构建顺序：docs:playground 前必先跑 docs:api（build:lib）。
 */
import coreDts from '../../../../dist/lib/core/index.d.ts?raw'
import designerDts from '../../../../dist/lib/designer.d.ts?raw'
import indexDts from '../../../../dist/lib/index.d.ts?raw'
import runtimeDts from '../../../../dist/lib/runtime/print-renderer.d.ts?raw'

export const libDeclarations: Array<{ path: string; content: string }> = [
  { path: 'print-studio.d.ts', content: indexDts },
  { path: 'print-studio-core.d.ts', content: coreDts },
  { path: 'print-studio-designer.d.ts', content: designerDts },
  { path: 'print-studio-runtime.d.ts', content: runtimeDts },
]

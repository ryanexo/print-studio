import { designerFramePlugin } from '@printstack/vite-plugins/designer-frame'
import { createLibraryConfig } from '@printstack/vite-plugins/library-config'
import { scopedCssPlugin } from '@printstack/vite-plugins/scoped-css'
import { createSharedConfig } from '@printstack/vite-plugins/shared-config'
import { defineConfig, mergeConfig } from 'vite'

const externalPackages = [
  'pinia',
  'tdesign-icons-vue-next',
  'vue',
  'vue-i18n',
] as const

/** 判断依赖及其子路径是否应由宿主解析。 */
function isLibExternal(id: string): boolean {
  return externalPackages.some((name) => {
    return id === name || id.startsWith(`${name}/`)
  })
}

export default mergeConfig(
  createSharedConfig(),
  mergeConfig(
    createLibraryConfig({
      declarations: {
        copyDtsFiles: true,
        exclude: ['src/**/__tests__/**', 'src/**/*.test.ts'],
        include: ['src/**/*'],
        outDirs: 'dist',
        processor: 'vue',
      },
      external: isLibExternal,
      library: {
        cssFileName: 'style',
        entry: {
          core: 'src/core/index.ts',
          index: 'src/index.ts',
          printer: 'src/printer.ts',
          ui: 'src/ui.ts',
          vue: 'src/vue.ts',
        },
      },
    }),
    defineConfig({
      base: './',
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [designerFramePlugin(), scopedCssPlugin()],
    }),
  ),
)

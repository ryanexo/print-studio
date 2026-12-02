import { defineConfig } from 'vite'

type BrowserLibraryOptions = {
  cssFileName?: string
  entry: string
  fileName: string
  name: string
}

/** 创建包含运行时依赖的浏览器 ESM 和 IIFE 构建配置。 */
export function createBrowserLibraryConfig({
  cssFileName,
  entry,
  fileName,
  name,
}: BrowserLibraryOptions) {
  return defineConfig({
    build: {
      lib: {
        cssFileName,
        entry,
        fileName(format) {
          return `${fileName}.${format}.js`
        },
        formats: ['es', 'iife'],
        name,
      },
      outDir: 'dist/browser',
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
}

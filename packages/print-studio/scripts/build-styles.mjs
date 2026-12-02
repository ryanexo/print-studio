import tailwindcss from '@tailwindcss/vite'
import { writeFile } from 'node:fs/promises'
import { build } from 'vite'

// 设计系统发布为可直接加载的 CSS；主题保留 @theme 供宿主生成工具类。
for (const [name, plugins] of [
  ['design-system', [tailwindcss()]],
  ['theme', []],
]) {
  const result = await build({
    build: {
      cssCodeSplit: true,
      minify: false,
      rolldownOptions: { input: `src/styles/${name}.css` },
      write: false,
    },
    configFile: false,
    plugins,
  })
  const outputs = Array.isArray(result) ? result : [result]
  const css = outputs
    .flatMap((output) => output.output)
    .find((item) => {
      return item.type === 'asset' && item.fileName.endsWith('.css')
    })
  if (!css) {
    throw new Error(`Missing ${name} CSS output`)
  }
  await writeFile(`dist/${name}.css`, css.source)
}

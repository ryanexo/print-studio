import protocolManifest from '@printstack/print-protocol/package.json' with { type: 'json' }

const externalDependencies = {
  pinia: '^4.1.0',
  'tdesign-icons-vue-next': '^0.4.12',
  vue: '^3.5.0',
  'vue-i18n': '^11.4.18',
}

const externalPackages = Object.keys(externalDependencies)

export function isLibExternal(id: string): boolean {
  return externalPackages.some((name) => {
    return id === name || id.startsWith(`${name}/`)
  })
}

function createLibExport(importPath: string, typesPath: string) {
  return Object.fromEntries([
    ['types', typesPath],
    ['import', importPath],
  ])
}

export function createLibManifest(version: string) {
  return {
    dependencies: {
      '@printstack/print-protocol': protocolManifest.version,
      '@vueuse/core': '^15.0.0',
      ...externalDependencies,
      'pdf-lib': '^1.17.1',
      tailwindcss: '^4.3.5',
      'tdesign-vue-next': '^1.20.11',
    },
    description:
      'Print Studio —— Web 打印，从此简单。轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。',
    exports: {
      '.': createLibExport('./index.js', './index.d.ts'),
      './client': createLibExport('./client.js', './client.d.ts'),
      './core': createLibExport('./core.js', './core/index.d.ts'),
      './design-system.css': './styles/design-system.css',
      './designer': createLibExport('./designer.js', './designer.d.ts'),
      './hiprint': createLibExport(
        './hiprint.js',
        './converters/hiprint/index.d.ts',
      ),
      './printer': createLibExport('./printer.js', './printer.d.ts'),
      './runtime': createLibExport(
        './runtime.js',
        './runtime/print-renderer.d.ts',
      ),
      './theme.css': './styles/theme.css',
      './ui': createLibExport('./ui.js', './ui.d.ts'),
      './vue': createLibExport('./vue.js', './vue.d.ts'),
    },
    files: ['**/*'],
    keywords: [
      'print',
      'printing',
      'web-print',
      'print-designer',
      'report',
      'template-designer',
      'pdf',
      'pdf-export',
    ],
    main: './index.js',
    module: './index.js',
    name: '@printstack/print-studio',
    sideEffects: false,
    type: 'module',
    types: './index.d.ts',
    version,
  }
}

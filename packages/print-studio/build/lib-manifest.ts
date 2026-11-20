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
      '@vueuse/core': '^15.0.0',
      ...externalDependencies,
      jspdf: '^4.2.1',
      'tdesign-vue-next': '^1.20.11',
    },
    description:
      'Print Studio —— Web 打印，从此简单。轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。',
    exports: {
      '.': createLibExport('./index.js', './index.d.ts'),
      './core': createLibExport('./core.js', './core/index.d.ts'),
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
      './saas': createLibExport('./saas.js', './plugins/saas/index.d.ts'),
      './style.css': './style.css',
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
    sideEffects: ['./style.css'],
    type: 'module',
    types: './index.d.ts',
    version,
  }
}

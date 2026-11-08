const externalDependencies = {
  pinia: '^4.1.0',
  'tdesign-icons-vue-next': '^0.4.12',
  'vue-i18n': '^11.4.18',
}

const peerDependencies = {
  vue: '^3.5.0',
}

const externalPackages = Object.keys({
  ...externalDependencies,
  ...peerDependencies,
})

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
    exports: {
      '.': createLibExport('./index.js', './index.d.ts'),
      './core': createLibExport('./core.js', './core/index.d.ts'),
      './runtime': createLibExport(
        './runtime.js',
        './runtime/print-renderer.d.ts',
      ),
      './style.css': './style.css',
      './vue': createLibExport('./vue.js', './vue.d.ts'),
    },
    files: ['**/*'],
    main: './index.js',
    module: './index.js',
    name: 'print-studio',
    peerDependencies,
    sideEffects: true,
    type: 'module',
    types: './index.d.ts',
    version,
  }
}

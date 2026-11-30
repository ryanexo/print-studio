import workspace from '../package.json' with { type: 'json' }

const externalPackages = [
  'pinia',
  'tdesign-icons-vue-next',
  'vue',
  'vue-i18n',
] as const

export function isLibExternal(id: string): boolean {
  return externalPackages.some((name) => {
    return id === name || id.startsWith(`${name}/`)
  })
}

function releasePath(path: string): string {
  if (!path.startsWith('./dist/')) {
    throw new Error(`Expected an export inside dist: ${path}`)
  }
  return `./${path.slice('./dist/'.length)}`
}

export function createLibManifest() {
  const entry = workspace.exports['.']
  return {
    dependencies: {
      ...Object.fromEntries(
        (
          [
            '@vueuse/core',
            'pdf-lib',
            'tdesign-vue-next',
            ...externalPackages,
          ] as const
        ).map((name) => [name, workspace.dependencies[name]]),
      ),
      tailwindcss: workspace.devDependencies.tailwindcss,
    },
    description:
      'Print Studio —— Web 打印，从此简单。轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。',
    exports: Object.fromEntries(
      Object.entries(workspace.exports).map(([name, target]) => [
        name,
        typeof target === 'string'
          ? releasePath(target)
          : Object.fromEntries(
              Object.entries(target).map(([condition, path]) => [
                condition,
                releasePath(path),
              ]),
            ),
      ]),
    ),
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
    main: releasePath(entry.import),
    module: releasePath(entry.import),
    name: workspace.name,
    sideEffects: false,
    type: workspace.type,
    types: releasePath(entry.types),
    version: workspace.version,
  }
}

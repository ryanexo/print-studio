/** 注入完整的声明树，保留相对导入以供 TypeScript 解析。 */
const declarations = import.meta.glob<string>(
  '../../../../packages/print-studio/dist/**/*.d.ts',
  {
    eager: true,
    import: 'default',
    query: '?raw',
  },
)

export const libDeclarations = Object.entries(declarations).map(
  ([path, content]) => {
    return {
      content,
      path: path.replace('../../../../packages/print-studio/dist/', ''),
    }
  },
)

import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const script = fileURLToPath(
  new URL('../scripts/rewrite-package-aliases.mjs', import.meta.url),
)

describe('package alias output', () => {
  it('rewrites module specifiers without changing ordinary strings or comments', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'printer-alias-'))
    const path = join(directory, 'index.js')
    const declaration = join(directory, 'index.d.ts')
    try {
      await writeFile(
        path,
        [
          "export { value } from '@/value.js'",
          "const load = () => import('@/value.js')",
          "import '@/side.js'",
          "import '@/.hidden.js'",
          'const text = "import(\'@/untouched.js\')"',
          "// export { value } from '@/comment.js'",
        ].join('\n'),
      )
      await writeFile(
        declaration,
        [
          "export type Value = import('@/types').Value",
          "export { value } from '@/value.js'",
          "declare module '@/augment' {}",
        ].join('\n'),
      )

      execFileSync(process.execPath, [script, directory])

      const output = await readFile(path, 'utf8')
      const types = await readFile(declaration, 'utf8')
      expect(output).toContain("from './value.js'")
      expect(output).toContain("import('./value.js')")
      expect(output).toContain("import './side.js'")
      expect(output).toContain("import './.hidden.js'")
      expect(output).toContain("import('@/untouched.js')")
      expect(output).toContain("// export { value } from '@/comment.js'")
      expect(types).toContain("import('./types')")
      expect(types).toContain("from './value.js'")
      expect(types).toContain("declare module './augment' {}")
    } finally {
      await rm(path, { force: true })
      await rm(declaration, { force: true })
      await rmdir(directory)
    }
  })
})

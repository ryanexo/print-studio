import { readdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url))
const ignoredDirectories = new Set([
  '.git',
  '.turbo',
  'dist',
  'node_modules',
  'release',
])

function isInsideDirectory(directory: string, path: string): boolean {
  const pathFromDirectory = relative(directory, path)
  return (
    pathFromDirectory !== '..' &&
    !pathFromDirectory.startsWith(`..${sep}`) &&
    !isAbsolute(pathFromDirectory)
  )
}

function isExported(subpath: string, exports: string[]): boolean {
  return exports.some((entry) => {
    const wildcard = entry.indexOf('*')
    if (wildcard === -1) {
      return entry === subpath
    }
    const prefix = entry.slice(0, wildcard)
    const suffix = entry.slice(wildcard + 1)
    return subpath.startsWith(prefix) && subpath.endsWith(suffix)
  })
}

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name)
      if (entry.isDirectory() && !ignoredDirectories.has(entry.name)) {
        return sourceFiles(path)
      }
      if (entry.isFile() && /\.(?:[cm]?[jt]sx?|vue|css)$/.test(entry.name)) {
        return [path]
      }
      return []
    }),
  )
  return files.flat()
}

async function* readSources(
  paths: string[],
): AsyncGenerator<{ path: string; text: string }> {
  const batchSize = 32
  for (let index = 0; index < paths.length; index += batchSize) {
    const batch = await Promise.all(
      paths.slice(index, index + batchSize).map(async (path) => {
        return { path, text: await readFile(path, 'utf8') }
      }),
    )
    yield* batch
  }
}

function moduleSpecifiers(path: string, text: string): string[] {
  const specifiers: string[] = []
  const scripts = path.endsWith('.vue')
    ? Array.from(
        text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),
        (match) => match[1],
      )
    : [text]

  if (!path.endsWith('.css')) {
    for (const script of scripts) {
      const source = ts.createSourceFile(
        path,
        script,
        ts.ScriptTarget.Latest,
        true,
        path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      )
      function visit(node: ts.Node): void {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          specifiers.push(node.moduleSpecifier.text)
        } else if (
          ts.isCallExpression(node) &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            (ts.isIdentifier(node.expression) &&
              node.expression.text === 'require')) &&
          node.arguments.length === 1 &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          specifiers.push(node.arguments[0].text)
        } else if (
          ts.isImportTypeNode(node) &&
          ts.isLiteralTypeNode(node.argument) &&
          ts.isStringLiteral(node.argument.literal)
        ) {
          specifiers.push(node.argument.literal.text)
        } else if (
          ts.isExternalModuleReference(node) &&
          node.expression &&
          ts.isStringLiteral(node.expression)
        ) {
          specifiers.push(node.expression.text)
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
  }
  for (const match of text.matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]/g)) {
    specifiers.push(match[1])
  }
  return specifiers
}

describe('workspace package boundaries', () => {
  it('restricts imports to package roots and public entry points', async () => {
    const roots = ['apps', 'packages']
    const violations: string[] = []
    const packageEntries = await Promise.all(
      roots.map(async (root) => {
        const entries = await readdir(resolve(workspaceRoot, root), {
          withFileTypes: true,
        })
        return entries
          .filter((entry) => entry.isDirectory())
          .map((entry) => ({ name: entry.name, root }))
      }),
    )
    const packages = packageEntries.flat()
    const exportsByPackage = new Map<string, string[]>()
    for (const entry of packages) {
      const manifestPath = resolve(
        workspaceRoot,
        entry.root,
        entry.name,
        'package.json',
      )
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
        exports?: Record<string, unknown> | string
        name: string
      }
      exportsByPackage.set(
        manifest.name,
        !manifest.exports || typeof manifest.exports === 'string'
          ? ['.']
          : Object.keys(manifest.exports),
      )
    }
    for (const root of roots) {
      for (const entry of packages.filter((item) => item.root === root)) {
        const packageRoot = resolve(workspaceRoot, root, entry.name)
        const files = await sourceFiles(packageRoot)
        for await (const { path, text } of readSources(files)) {
          for (const specifier of moduleSpecifiers(path, text)) {
            if (!specifier.startsWith('.') && !specifier.startsWith('@/')) {
              for (const [packageName, exports] of exportsByPackage) {
                if (
                  specifier !== packageName &&
                  !specifier.startsWith(`${packageName}/`)
                ) {
                  continue
                }
                const subpath =
                  specifier === packageName
                    ? '.'
                    : `.${specifier.slice(packageName.length)}`
                if (!isExported(subpath, exports)) {
                  violations.push(
                    `${relative(workspaceRoot, path)}: ${specifier}`,
                  )
                }
              }
              continue
            }
            const target = specifier.startsWith('@/')
              ? resolve(packageRoot, 'src', specifier.slice(2))
              : resolve(dirname(path), specifier)
            const targetParts = relative(workspaceRoot, target).split(sep)
            const escapesAlias =
              specifier.startsWith('@/') &&
              !isInsideDirectory(resolve(packageRoot, 'src'), target)
            const crossesPackage =
              roots.includes(targetParts[0]) &&
              (targetParts[0] !== root || targetParts[1] !== entry.name)
            const shouldUseAlias =
              /^(\.\.\/){3,}/.test(specifier) &&
              isInsideDirectory(resolve(packageRoot, 'src'), path) &&
              isInsideDirectory(resolve(packageRoot, 'src'), target)
            if (escapesAlias || crossesPackage || shouldUseAlias) {
              violations.push(`${relative(workspaceRoot, path)}: ${specifier}`)
            }
          }
        }
      }
    }
    expect(violations).toEqual([])
  }, 30_000)
})

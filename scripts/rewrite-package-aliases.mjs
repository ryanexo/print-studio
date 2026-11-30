import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

const outputRoot = resolve(process.argv[2] ?? 'dist')

function rewriteAliases(path, text) {
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    /\.[cm]?js$/.test(path) ? ts.ScriptKind.JS : ts.ScriptKind.TS,
  )
  const replacements = []

  function replaceSpecifier(node, addExtension = true) {
    if (!node || !ts.isStringLiteralLike(node)) {
      return
    }
    const isAlias = node.text.startsWith('@/')
    if (
      !isAlias &&
      !node.text.startsWith('./') &&
      !node.text.startsWith('../')
    ) {
      return
    }
    const target = isAlias
      ? resolve(outputRoot, node.text.slice(2))
      : resolve(dirname(path), node.text)
    const rootRelative = relative(outputRoot, target)
    if (
      isAlias &&
      (rootRelative === '..' ||
        rootRelative.startsWith(`..${sep}`) ||
        isAbsolute(rootRelative))
    ) {
      throw new Error(`Package alias escapes output root: ${node.text}`)
    }
    if (!isAlias && (!addExtension || extname(node.text))) return
    let specifier = relative(dirname(path), target).replaceAll('\\', '/')
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
      specifier = `./${specifier}`
    }
    if (addExtension && !extname(specifier)) {
      const fileExists = ['.js', '.d.ts'].some((suffix) =>
        existsSync(`${target}${suffix}`),
      )
      specifier +=
        !fileExists &&
        ['index.js', 'index.d.ts'].some((entry) =>
          existsSync(resolve(target, entry)),
        )
          ? '/index.js'
          : '.js'
    }
    replacements.push({
      end: node.end - 1,
      specifier,
      start: node.getStart(source) + 1,
    })
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      replaceSpecifier(node.moduleSpecifier)
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require'))
    ) {
      replaceSpecifier(node.arguments[0])
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument)
    ) {
      replaceSpecifier(node.argument.literal)
    } else if (ts.isExternalModuleReference(node)) {
      replaceSpecifier(node.expression)
    } else if (ts.isModuleDeclaration(node)) {
      replaceSpecifier(node.name, false)
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return replacements
    .sort((first, second) => second.start - first.start)
    .reduce((result, item) => {
      return (
        result.slice(0, item.start) + item.specifier + result.slice(item.end)
      )
    }, text)
}

async function rewriteDirectory(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      await rewriteDirectory(path)
      continue
    }
    if (!entry.isFile() || !/\.(?:[cm]?js|d\.[cm]?ts)$/.test(entry.name)) {
      continue
    }
    const source = await readFile(path, 'utf8')
    const updated = rewriteAliases(path, source)
    if (updated !== source) {
      await writeFile(path, updated)
    }
  }
}

await rewriteDirectory(outputRoot)

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

import { defaultMessages } from '../runtime'

const sourceRoot = join(dirname(fileURLToPath(import.meta.url)), '../..')
const humanAttributes =
  /^(?:title|placeholder|label|help|description|retry-text|confirm-btn|cancel-btn|aria-label|alt|text|empty-text|loading-text)$/
const chinese = /\p{Script=Han}/u

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filename = join(directory, entry.name)
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : sourceFiles(filename)
    }
    return /\.(vue|tsx?)$/.test(filename) && !filename.endsWith('.d.ts')
      ? [filename]
      : []
  })
}

function messageAt(key: string): unknown {
  let value: unknown = defaultMessages
  for (const segment of key.split('.')) {
    value =
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[segment]
        : undefined
  }
  return value
}

function templateExpressions(content: string): string[] {
  const ast = parse(content).descriptor.template?.ast
  const expressions: string[] = []
  if (!ast) {
    return expressions
  }

  function visit(
    node: NonNullable<typeof ast> | NonNullable<typeof ast>['children'][number],
  ): void {
    if (node.type === 5 && node.content.type === 4) {
      expressions.push(node.content.content)
    }
    if (node.type === 1) {
      for (const property of node.props) {
        if (property.type === 7 && property.exp?.type === 4) {
          expressions.push(property.exp.content)
        }
      }
    }
    if ('children' in node) {
      for (const child of node.children) {
        if (typeof child === 'object' && child.type !== 4) {
          visit(child)
        }
      }
    }
  }

  visit(ast)
  return expressions
}

describe('copy contracts', () => {
  it('keeps product copy free of arrows and em-dash sentence separators', () => {
    const violations: string[] = []

    function verify(messages: Record<string, unknown>, prefix = ''): void {
      for (const [key, value] of Object.entries(messages)) {
        const fullKey = prefix ? `${prefix}.${key}` : key
        if (typeof value === 'string') {
          if (
            /[\u2190\u2192]/.test(value) ||
            (value.length > 1 && value.includes('\u2014'))
          ) {
            violations.push(fullKey)
          }
        } else {
          verify(value as Record<string, unknown>, fullKey)
        }
      }
    }

    verify(defaultMessages)
    expect(violations).toEqual([])
  })

  it.each([
    ['designer.controlPanel.groupBinding', '绑定数组：{collection}'],
    [
      'designer.controlPanel.groupSummary',
      '绑定数组：{collection}（{count} 个成员元素）',
    ],
    ['designer.inspectorField.rowBindingHint', '行数据绑定：{bindingPath}'],
  ])('describes the binding relationship in %s', (key, expected) => {
    expect(messageAt(key)).toBe(expected)
  })

  it('separates the print data label from its supporting hint', () => {
    expect(messageAt('designer.previewDialog.printDataLabel')).toBe(
      '打印数据（JSON）',
    )
    expect(messageAt('designer.previewDialog.printDataHint')).toBe(
      '顶层键名需与数据源键名一致，修改后自动更新预览。',
    )

    const previewDialog = readFileSync(
      join(sourceRoot, 'designer/components/dialogs/print-preview-dialog.vue'),
      'utf8',
    )
    expect(previewDialog).toContain(
      "trans('designer.previewDialog.printDataHint')",
    )
  })

  it('uses semantic message keys instead of generic numbered names', () => {
    const violations: string[] = []
    const genericKey =
      /^(?:text|label|title|message|name|description|placeholder|formattedText)\d*$|(?:Label|Title|Text|Help|Hint|Error|Message|Unit|Suffix|Tips)\d+$/

    function verify(messages: Record<string, unknown>, prefix = ''): void {
      for (const [key, value] of Object.entries(messages)) {
        const fullKey = prefix ? `${prefix}.${key}` : key
        if (typeof value === 'string') {
          if (genericKey.test(key)) {
            violations.push(fullKey)
          }
          for (const placeholder of value.matchAll(/\{([a-z]\w*)\}/g)) {
            if (/^(?:value|param|arg|text)\d*$/.test(placeholder[1])) {
              violations.push(`${fullKey}: ${placeholder[1]}`)
            }
          }
        } else {
          verify(value as Record<string, unknown>, fullKey)
        }
      }
    }

    verify(defaultMessages)
    expect(violations).toEqual([])
  })

  it('keeps visible template copy translated without hardcoded text', () => {
    const violations: string[] = []
    for (const filename of sourceFiles(sourceRoot).filter((name) =>
      name.endsWith('.vue'),
    )) {
      const descriptor = parse(readFileSync(filename, 'utf8')).descriptor
      const ast = descriptor.template?.ast
      if (!ast) {
        continue
      }
      function verifyExpression(expression: string): void {
        const source = ts.createSourceFile(
          'expression.ts',
          expression,
          ts.ScriptTarget.Latest,
          true,
        )
        function visit(node: ts.Node): void {
          if (
            (ts.isStringLiteralLike(node) ||
              ts.isTemplateHead(node) ||
              ts.isTemplateMiddle(node) ||
              ts.isTemplateTail(node)) &&
            chinese.test(node.text)
          ) {
            violations.push(
              `${relative(sourceRoot, filename)}: ${node.getText(source)}`,
            )
          }
          ts.forEachChild(node, visit)
        }
        visit(source)
      }
      function visit(
        node:
          NonNullable<typeof ast> | NonNullable<typeof ast>['children'][number],
      ): void {
        if (
          node.type === 1 &&
          node.props.some((property) => {
            return (
              property.type === 6 &&
              property.name === 'aria-hidden' &&
              property.value?.content === 'true'
            )
          })
        ) {
          return
        }
        if (
          node.type === 2 &&
          /[\p{L}\p{N}]/u.test(node.content) &&
          node.content.trim() !== 'mm'
        ) {
          violations.push(`${relative(sourceRoot, filename)}: ${node.content}`)
        }
        if (node.type === 5 && node.content.type === 4) {
          verifyExpression(node.content.content)
        }
        if (node.type === 1) {
          for (const property of node.props) {
            if (
              property.type === 6 &&
              property.value &&
              humanAttributes.test(property.name)
            ) {
              violations.push(
                `${relative(sourceRoot, filename)}: ${property.loc.source}`,
              )
            }
            if (property.type === 7 && property.exp?.type === 4) {
              verifyExpression(property.exp.content)
            }
          }
        }
        if ('children' in node) {
          for (const child of node.children) {
            if (typeof child === 'object' && child.type !== 4) {
              visit(child)
            }
          }
        }
      }
      visit(ast)
    }
    expect(violations).toEqual([])
  })

  it('uses existing camelCase message keys and no hardcoded Chinese source strings', () => {
    const violations: string[] = []
    for (const filename of sourceFiles(sourceRoot)) {
      const content = readFileSync(filename, 'utf8')
      const script = filename.endsWith('.vue')
        ? (parse(content).descriptor.scriptSetup?.content ?? '')
        : content
      const scripts = [script]
      if (filename.endsWith('.vue')) {
        scripts.push(...templateExpressions(content))
      }
      for (const sourceText of scripts) {
        const source = ts.createSourceFile(
          filename,
          sourceText,
          ts.ScriptTarget.Latest,
          true,
          filename.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        )
        function visit(node: ts.Node): void {
          if (
            (ts.isStringLiteralLike(node) ||
              ts.isTemplateHead(node) ||
              ts.isTemplateMiddle(node) ||
              ts.isTemplateTail(node)) &&
            chinese.test(node.text)
          ) {
            violations.push(
              `${relative(sourceRoot, filename)}: ${node.getText(source)}`,
            )
          }
          if (
            ts.isCallExpression(node) &&
            node.expression.getText(source) === 'trans' &&
            node.arguments[0] &&
            ts.isStringLiteral(node.arguments[0])
          ) {
            const key = node.arguments[0].text
            if (
              !/^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/.test(
                key,
              ) ||
              typeof messageAt(key) !== 'string'
            ) {
              violations.push(`${relative(sourceRoot, filename)}: ${key}`)
            }
            const message = messageAt(key)
            const parameters = node.arguments[1]
            if (
              typeof message === 'string' &&
              !parameters &&
              /\{([a-z]\w*)\}/.test(message)
            ) {
              violations.push(
                `${relative(sourceRoot, filename)}: ${key} missing parameters`,
              )
            }
            if (
              typeof message === 'string' &&
              parameters &&
              ts.isObjectLiteralExpression(parameters) &&
              parameters.properties.every((property) => {
                return (
                  ts.isPropertyAssignment(property) ||
                  ts.isShorthandPropertyAssignment(property)
                )
              })
            ) {
              const parameterNames = parameters.properties
                .filter((property) => {
                  return (
                    ts.isPropertyAssignment(property) ||
                    ts.isShorthandPropertyAssignment(property)
                  )
                })
                .map((property) => property.name.getText(source))
              for (const placeholder of message.matchAll(/\{([a-z]\w*)\}/g)) {
                if (!parameterNames.includes(placeholder[1])) {
                  violations.push(
                    `${relative(sourceRoot, filename)}: ${key} missing ${placeholder[1]}`,
                  )
                }
              }
            }
          }
          ts.forEachChild(node, visit)
        }
        visit(source)
      }
    }
    expect(violations).toEqual([])
  })

  it('does not aggregate translations into computed copy dictionaries', () => {
    const violations: string[] = []
    for (const filename of sourceFiles(sourceRoot)) {
      const content = readFileSync(filename, 'utf8')
      const script = filename.endsWith('.vue')
        ? (parse(content).descriptor.scriptSetup?.content ?? '')
        : content
      const source = ts.createSourceFile(
        filename,
        script,
        ts.ScriptTarget.Latest,
        true,
      )

      function isTranslation(node: ts.Node): boolean {
        if (ts.isCallExpression(node)) {
          return node.expression.getText(source) === 'trans'
        }
        if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) {
          if (ts.isBlock(node.body)) {
            return node.body.statements.some((statement) => {
              return (
                ts.isReturnStatement(statement) &&
                !!statement.expression &&
                isTranslation(statement.expression)
              )
            })
          }
          return isTranslation(node.body)
        }
        return false
      }

      function visit(node: ts.Node): void {
        if (
          ts.isCallExpression(node) &&
          node.expression.getText(source) === 'computed'
        ) {
          const callback = node.arguments[0]
          if (
            callback &&
            (ts.isFunctionExpression(callback) || ts.isArrowFunction(callback))
          ) {
            const returned = ts.isBlock(callback.body)
              ? callback.body.statements.find(ts.isReturnStatement)?.expression
              : callback.body
            if (
              returned &&
              ts.isObjectLiteralExpression(returned) &&
              returned.properties.length > 0 &&
              returned.properties.every((property) => {
                return (
                  ts.isPropertyAssignment(property) &&
                  isTranslation(property.initializer)
                )
              })
            ) {
              violations.push(relative(sourceRoot, filename))
            }
          }
        }
        ts.forEachChild(node, visit)
      }

      visit(source)
    }
    expect(violations).toEqual([])
  })

  it('avoids non-reactive translation aliases in templates', () => {
    const violations: string[] = []
    for (const filename of sourceFiles(sourceRoot).filter((name) =>
      name.endsWith('.vue'),
    )) {
      const content = readFileSync(filename, 'utf8')
      const descriptor = parse(content).descriptor
      const source = ts.createSourceFile(
        filename,
        descriptor.scriptSetup?.content ?? '',
        ts.ScriptTarget.Latest,
        true,
      )
      const aliases = new Set<string>()

      function returnsTranslation(node: ts.Node): boolean {
        if (ts.isCallExpression(node)) {
          if (node.expression.getText(source) === 'trans') {
            return true
          }
        }
        if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) {
          return returnsTranslation(node.body)
        }
        if (ts.isBlock(node)) {
          return node.statements.some(returnsTranslation)
        }
        if (ts.isReturnStatement(node) && node.expression) {
          return returnsTranslation(node.expression)
        }
        if (ts.isIfStatement(node)) {
          return (
            returnsTranslation(node.thenStatement) ||
            (!!node.elseStatement && returnsTranslation(node.elseStatement))
          )
        }
        if (ts.isConditionalExpression(node)) {
          return (
            returnsTranslation(node.whenTrue) ||
            returnsTranslation(node.whenFalse)
          )
        }
        return false
      }

      function collect(node: ts.Node): void {
        if (
          ts.isVariableDeclaration(node) &&
          ts.isIdentifier(node.name) &&
          node.initializer &&
          returnsTranslation(node.initializer)
        ) {
          aliases.add(node.name.text)
        }
        ts.forEachChild(node, collect)
      }
      collect(source)
      for (const expression of templateExpressions(content)) {
        const templateSource = ts.createSourceFile(
          'expression.ts',
          expression,
          ts.ScriptTarget.Latest,
          true,
        )
        function verify(node: ts.Node): void {
          if (ts.isIdentifier(node) && aliases.has(node.text)) {
            violations.push(`${relative(sourceRoot, filename)}: ${node.text}`)
          }
          ts.forEachChild(node, verify)
        }
        verify(templateSource)
      }
    }
    expect(violations).toEqual([])
  })

  it('uses a single parameterized message instead of concatenating template fragments', () => {
    const violations: string[] = []
    for (const filename of sourceFiles(sourceRoot).filter((name) =>
      name.endsWith('.vue'),
    )) {
      const ast = parse(readFileSync(filename, 'utf8')).descriptor.template?.ast
      if (!ast) {
        continue
      }
      function visit(
        node:
          NonNullable<typeof ast> | NonNullable<typeof ast>['children'][number],
      ): void {
        if (!('children' in node)) {
          return
        }
        let fragments: string[] = []
        function verifyFragments(): void {
          if (
            fragments.length > 1 &&
            fragments.some((fragment) => /\btrans\(/.test(fragment))
          ) {
            violations.push(
              `${relative(sourceRoot, filename)}: ${fragments.join(' + ')}`,
            )
          }
          fragments = []
        }
        for (const child of node.children) {
          if (typeof child !== 'object') {
            continue
          }
          if (child.type === 5 && child.content.type === 4) {
            fragments.push(child.content.content)
          } else if (child.type === 2 && child.content.trim()) {
            fragments.push(child.content.trim())
          } else if (child.type === 1) {
            verifyFragments()
            visit(child)
          }
        }
        verifyFragments()
      }
      visit(ast)
    }
    expect(violations).toEqual([])
  })

  it('uses one vue-i18n instance without designer or component dependencies', () => {
    const runtime = readFileSync(join(sourceRoot, 'locales/runtime.ts'), 'utf8')
    expect(runtime).toMatch(/from ['"]vue-i18n['"]/)
    expect(runtime).not.toMatch(
      /from ['"](?:vue|[^'"]*\/designer\/[^'"]*|[^'"]*\.vue)['"]/,
    )
    const factories: string[] = []
    for (const filename of sourceFiles(sourceRoot)) {
      const content = readFileSync(filename, 'utf8')
      const source = ts.createSourceFile(
        filename,
        content,
        ts.ScriptTarget.Latest,
        true,
      )
      function visit(node: ts.Node): void {
        if (
          ts.isCallExpression(node) &&
          node.expression.getText(source) === 'createI18n'
        ) {
          factories.push(relative(sourceRoot, filename).replaceAll('\\', '/'))
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
    expect(factories).toEqual(['locales/runtime.ts'])
  })
})

/**
 * 轻量 TS 代码高亮：面向 API 签名与类型定义的有限 token 着色。
 * 按源码识别 token 后分别转义，保留空白并避免注入风险。
 */

const KEYWORDS = new Set([
  'as',
  'async',
  'await',
  'class',
  'const',
  'default',
  'export',
  'extends',
  'false',
  'from',
  'function',
  'implements',
  'import',
  'in',
  'interface',
  'keyof',
  'let',
  'new',
  'null',
  'readonly',
  'return',
  'this',
  'true',
  'type',
  'typeof',
  'undefined',
  'var',
  'void',
])

const PRIMITIVE_TYPES = new Set([
  'any',
  'bigint',
  'boolean',
  'never',
  'number',
  'object',
  'string',
  'symbol',
  'unknown',
])

function escapeHtml(source: string): string {
  return source
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** 将 TS 源码转为带 ps-api-highlight__* span 的 HTML 字符串。 */
export function highlightTs(source: string): string {
  // 依序匹配：行注释 / 字符串 / 标识符 / 其余单字符
  const pattern =
    /(\/\/[^\n]*)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`[^`]*`)|([A-Za-z_$][\w$]*)|([\s\S])/g
  let result = ''
  let match: null | RegExpExecArray

  while ((match = pattern.exec(source)) !== null) {
    if (match[1]) {
      result += `<span class="ps-api-highlight__comment">${escapeHtml(match[1])}</span>`
    } else if (match[2]) {
      result += `<span class="ps-api-highlight__string">${escapeHtml(match[2])}</span>`
    } else if (match[3]) {
      result += wrapIdentifier(match[3])
    } else {
      result += `<span class="ps-api-highlight__punctuation">${escapeHtml(match[4] ?? '')}</span>`
    }
  }

  return result
}

function wrapIdentifier(name: string): string {
  if (KEYWORDS.has(name)) {
    return `<span class="ps-api-highlight__keyword">${name}</span>`
  }
  if (PRIMITIVE_TYPES.has(name)) {
    return `<span class="ps-api-highlight__type">${name}</span>`
  }
  if (/^[A-Z]/.test(name)) {
    return `<span class="ps-api-highlight__type">${name}</span>`
  }
  return name
}

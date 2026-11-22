import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import { resourceToDataUrl } from './resource-data'

/**
 * 自定义打印字体契约：解析器渲染时注入的 `@font-face` 字体源。
 *
 * @example
 * ```ts
 * const fonts: PrintFont[] = [
 *   { family: 'Source Han Sans', url: '/fonts/source-han-sans.woff2' },
 * ]
 * ```
 */
export interface PrintFont {
  /** 字体族名称，对应 CSS `font-family`。 */
  family: string
  /** 字体样式（font-style），如 `'italic'`；缺省为 `normal`。 */
  style?: string
  /** 字体文件地址；相对路径按当前页面解析。 */
  url: string
  /** 字重（font-weight），如 `'400'`、`'bold'`；缺省为 `normal`。 */
  weight?: string
}

/**
 * 字体加载请求：声明某个字体族将用于渲染哪些文本，
 * 浏览器据此加载覆盖这些字符的字体子集。
 */
export interface FontRequest {
  /** 需要加载的字体族名称。 */
  family: string
  /** 字体样式（font-style）；缺省为 `normal`。 */
  style?: string
  /** 使用该字体渲染的文本内容。 */
  text: string
  /** 字重（font-weight）；缺省为 `400`。 */
  weight?: string
}

/** 元素声明的渲染资源集合，由元素定义的 `getResources` 钩子返回。 */
export interface RenderResources {
  /** 渲染时需要加载的字体请求。 */
  fonts?: FontRequest[]
}

interface FontSource {
  configured?: boolean
  css: string
  descriptors: FontFaceDescriptors
  family: string
  source: string
}

function quoteCss(value: string): string {
  return JSON.stringify(value).replaceAll('<', '\\3c ')
}

function normalizeFamily(value: string): string {
  return value
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase()
}

/** 生成字体去重键：族名、样式、字重与 unicode-range 归一化后序列化为 JSON。 */
function fontKey(family: string, descriptors: FontFaceDescriptors): string {
  return JSON.stringify([
    normalizeFamily(family),
    descriptors.style || 'normal',
    (descriptors.weight || '400')
      .replace('normal', '400')
      .replace('bold', '700'),
    (descriptors.unicodeRange || 'U+0-10FFFF')
      .replaceAll(' ', '')
      .toUpperCase(),
  ])
}

/** 将字体源中的首个可加载地址转成 dataURL 内嵌，返回替换后的 `@font-face` CSS。 */
async function embedFontSource(
  font: FontSource,
  signal?: AbortSignal,
): Promise<string> {
  const pattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g
  let failure: unknown
  for (const match of font.source.matchAll(pattern)) {
    try {
      const data = await resourceToDataUrl(
        match[1] ?? match[2] ?? match[3].trim(),
        signal,
      )
      if (typeof FontFace !== 'undefined') {
        const candidate = new FontFace(
          font.family,
          `url("${data}")`,
          font.descriptors,
        )
        if (typeof candidate.load === 'function') {
          await candidate.load()
        }
      }
      signal?.throwIfAborted()
      return font.css.replace(font.source, `url("${data}")`)
    } catch (error) {
      signal?.throwIfAborted()
      failure = error
    }
  }
  if (failure && !font.source.includes('local(')) {
    throw failure
  }
  return font.css
}

/** 将 CSS 文本中 `url(...)` 的相对地址改写为基于 base 的绝对地址。 */
function resolveCssUrls(value: string, base: string): string {
  return value.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g,
    (_match, doubleQuoted: string, singleQuoted: string, unquoted: string) => {
      const url = new URL(doubleQuoted ?? singleQuoted ?? unquoted.trim(), base)
      return `url(${quoteCss(url.href)})`
    },
  )
}

/** 遍历文档样式表收集 `@font-face` 规则，并追加 `fonts` 声明的自定义字体源。 */
function collectFontSources(fonts: PrintFont[]): FontSource[] {
  const sources: FontSource[] = []
  const visited = new Set<CSSStyleSheet>()
  function visitSheet(sheet: CSSStyleSheet): void {
    if (visited.has(sheet)) {
      return
    }
    visited.add(sheet)
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        return
      }
      throw error
    }
    visitRules(rules, sheet.href ?? document.baseURI)
  }
  function visitRules(rules: CSSRuleList, base: string): void {
    for (const rule of Array.from(rules)) {
      if (rule.type === 5) {
        const fontRule = rule as CSSFontFaceRule
        const family = fontRule.style.getPropertyValue('font-family')
        const source = resolveCssUrls(
          fontRule.style.getPropertyValue('src'),
          base,
        )
        const descriptors: FontFaceDescriptors = {
          stretch: fontRule.style.getPropertyValue('font-stretch') || 'normal',
          style: fontRule.style.getPropertyValue('font-style') || 'normal',
          unicodeRange:
            fontRule.style.getPropertyValue('unicode-range') || 'U+0-10FFFF',
          weight: fontRule.style.getPropertyValue('font-weight') || 'normal',
        }
        sources.push({
          css: resolveCssUrls(fontRule.cssText, base),
          descriptors,
          family: normalizeFamily(family),
          source,
        })
      } else if (rule.type === 3) {
        const imported = (rule as CSSImportRule).styleSheet
        if (imported) {
          visitSheet(imported)
        }
      } else if ('cssRules' in rule) {
        visitRules((rule as CSSGroupingRule).cssRules, base)
      }
    }
  }
  for (const sheet of [
    ...Array.from(document.styleSheets),
    ...(document.adoptedStyleSheets ?? []),
  ]) {
    if (!sheet.disabled) {
      visitSheet(sheet)
    }
  }
  for (const font of fonts) {
    const source = `url(${quoteCss(new URL(font.url, document.baseURI).href)})`
    const style = font.style ?? 'normal'
    const weight = font.weight ?? 'normal'
    sources.push({
      configured: true,
      css: `@font-face { font-family: ${quoteCss(font.family)}; src: ${source}; font-style: ${style}; font-weight: ${weight}; font-display: block; }`,
      descriptors: { style, weight },
      family: normalizeFamily(font.family),
      source,
    })
  }
  return sources
}

/** 按请求加载字体，返回已成功加载字体的去重键集合。 */
async function loadRequestedFonts(
  requests: FontRequest[],
  signal?: AbortSignal,
): Promise<Set<string>> {
  const loaded = new Set<string>()
  const uniqueRequests = new Map<string, Set<string>>()
  for (const request of requests) {
    const font = `${request.style ?? 'normal'} ${request.weight ?? '400'} 16px ${quoteCss(request.family)}`
    const characters = uniqueRequests.get(font) ?? new Set<string>()
    for (const character of request.text || ' ') {
      characters.add(character)
    }
    uniqueRequests.set(font, characters)
  }

  await Promise.all(
    Array.from(uniqueRequests, async ([font, characters]) => {
      signal?.throwIfAborted()
      try {
        const faces = await document.fonts.load(
          font,
          Array.from(characters).join(''),
        )
        for (const face of faces) {
          loaded.add(fontKey(face.family, face))
        }
      } catch (cause) {
        signal?.throwIfAborted()
        throw new DesignerException(trans('core.font.loadFailed', { font }), {
          cause,
          code: 'render.font-load-failed',
        })
      }
      signal?.throwIfAborted()
    }),
  )
  return loaded
}

/** 筛选出已成功加载的字体源，内嵌为 dataURL 后拼接成一段 `@font-face` CSS。 */
async function embedLoadedFonts(
  sources: FontSource[],
  loaded: Set<string>,
  signal?: AbortSignal,
): Promise<string> {
  const selected = sources.filter((source) => {
    const descriptors =
      typeof FontFace === 'undefined'
        ? source.descriptors
        : new FontFace(source.family, source.source, source.descriptors)
    return loaded.has(fontKey(source.family, descriptors))
  })
  const embedded = await Promise.all(
    selected.map((source) => embedFontSource(source, signal)),
  )
  return Array.from(new Set(embedded)).join('\n')
}

/**
 * 准备渲染字体：注册 `fonts` 声明的自定义字体、加载 `requests` 覆盖的字符，
 * 并返回已内嵌 dataURL 的 `@font-face` CSS，供输出 HTML 使用。
 *
 * @param requests - 渲染文本的字体加载请求。
 * @param fonts - 宿主提供的自定义打印字体；相对地址按当前页面解析。
 * @param signal - 取消信号；中止后停止加载并释放已注册的字体。
 * @returns 字体 CSS 与释放函数；无字体环境（如非浏览器）或无请求时返回空 CSS。
 * @throws DesignerException 字体加载失败时抛出领域异常（code `render.font-load-failed`）。
 *
 * @example
 * ```ts
 * const fonts = await prepareFonts(requests, customFonts, signal)
 * const result = parseHtml(html, { fontCss: fonts.css })
 * fonts.dispose()
 * ```
 */
export async function prepareFonts(
  requests: FontRequest[],
  fonts: PrintFont[] = [],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  if (
    typeof document === 'undefined' ||
    !document.fonts ||
    requests.length === 0
  ) {
    return { css: '', dispose() {} }
  }

  const families = new Set(
    requests.map((request) => normalizeFamily(request.family)),
  )
  const sources = collectFontSources(fonts).filter((source) =>
    families.has(source.family),
  )
  const installed: FontFace[] = []
  function dispose(): void {
    for (const face of installed) {
      document.fonts.delete(face)
    }
  }

  signal?.addEventListener('abort', dispose, { once: true })
  try {
    if (typeof FontFace !== 'undefined') {
      for (const source of sources) {
        if (!source.configured) {
          continue
        }
        const face = new FontFace(
          source.family,
          source.source,
          source.descriptors,
        )
        document.fonts.add(face)
        installed.push(face)
      }
    }

    const loaded = await loadRequestedFonts(requests, signal)
    const css = await embedLoadedFonts(sources, loaded, signal)
    signal?.throwIfAborted()
    return { css, dispose }
  } catch (error) {
    dispose()
    signal?.throwIfAborted()
    if (error instanceof DesignerException) {
      throw error
    }
    throw new DesignerException(
      trans('core.font.loadFailed', { font: Array.from(families).join(', ') }),
      {
        cause: error,
        code: 'render.font-load-failed',
      },
    )
  } finally {
    signal?.removeEventListener('abort', dispose)
  }
}

/**
 * 将当前文档中已加载的字体面复制到目标文档，
 * 供 iframe 等独立文档复用同一份字体，避免重新加载。
 */
export function copyLoadedFonts(target: Document): void {
  if (
    typeof document === 'undefined' ||
    !document.fonts ||
    !target.fonts ||
    typeof document.fonts.forEach !== 'function'
  ) {
    return
  }
  document.fonts.forEach((face) => {
    if (face.status === 'loaded') {
      target.fonts.add(face)
    }
  })
}

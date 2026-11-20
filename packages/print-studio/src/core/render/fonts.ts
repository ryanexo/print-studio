import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import { resourceToDataUrl } from './resource-data'

export interface PrintFont {
  family: string
  style?: string
  url: string
  weight?: string
}

export interface FontRequest {
  family: string
  style?: string
  text: string
  weight?: string
}

export interface RenderResources {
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

function resolveCssUrls(value: string, base: string): string {
  return value.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g,
    (_match, doubleQuoted: string, singleQuoted: string, unquoted: string) => {
      const url = new URL(doubleQuoted ?? singleQuoted ?? unquoted.trim(), base)
      return `url(${quoteCss(url.href)})`
    },
  )
}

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

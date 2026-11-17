import { expect, test } from '@playwright/test'

test('previews and measures auto height without measuring each character', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement } = await import('/src/core/document-model.ts')
    const { layoutText } = await import('/src/elements/shared/text-style.ts')
    registerBuiltinElements()
    const value = `<p style="margin:3mm;padding:4mm;border:1mm solid red">${'富文本输入测试。'.repeat(1250)}</p>`
    const node = createElement('text', {
      props: { content: { format: 'rich', value }, padding: 2 },
      width: 100,
    })
    const original = Range.prototype.getClientRects
    const originalStyle = window.getComputedStyle
    let calls = 0
    let styleCalls = 0
    Range.prototype.getClientRects = function () {
      calls += 1
      return original.call(this)
    }
    window.getComputedStyle = function (...args) {
      styleCalls += 1
      return originalStyle.apply(this, args)
    }
    try {
      const box = layoutText(node.props, node.width, 'box')
      const auto = createElement('text', {
        props: { ...node.props, autoHeight: true },
        width: node.width,
      })
      const boxCalls = calls
      const exact = layoutText(node.props, node.width)
      const exactStyleCalls = styleCalls
      const fragment = layoutText(
        { ...node.props, fragment: { end: 2, start: 1 } },
        node.width,
        'box',
      )
      return {
        autoHeight: auto.height,
        boxCalls,
        boxHeight: box.height,
        exactCalls: calls,
        exactHeight: exact.height,
        exactStyleCalls,
        fragmentLines: fragment.lines.length,
        fragmentOffset: fragment.htmlOffset,
        sameHtml: box.html === exact.html,
      }
    } finally {
      Range.prototype.getClientRects = original
      window.getComputedStyle = originalStyle
    }
  })
  expect(result.boxCalls).toBe(0)
  expect(result.exactCalls).toBeGreaterThan(10000)
  expect(result.exactStyleCalls).toBeLessThan(10)
  expect(result.autoHeight).toBeCloseTo(result.exactHeight + 4, 4)
  expect(result.boxHeight).toBeCloseTo(result.exactHeight, 4)
  expect(result.sameHtml).toBe(true)
  expect(result.fragmentLines).toBe(1)
  expect(result.fragmentOffset).toBeGreaterThan(0)
})

test('keeps long rich text input and composition updates free of character measurement', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => '__designer' in window)
  const id = await page.evaluate(() => {
    const target = window as unknown as {
      __designer: import('../src/designer/context/editor-context').EditorContext
    }
    const store = target.__designer.store()
    store.document.create()
    const node = store.element.add('text', {
      props: {
        autoHeight: true,
        content: { format: 'rich', value: `<p>${'富文本。'.repeat(2500)}</p>` },
      },
      width: 100,
    })
    if (!node) {
      throw new Error('Text element is missing')
    }
    store.selection.set([node.id])
    Range.prototype.getClientRects = function () {
      throw new Error('Canvas input must not measure individual characters')
    }
    return node.id
  })
  const input = page.locator('[data-inspector-key="content"] textarea')
  await expect(input).toBeVisible()
  const source = `<p>${'富文本。'.repeat(2500)}</p>`
  await input.focus()
  await input.press('End')
  await input.pressSequentially('AB')
  await input.dispatchEvent('compositionstart', { data: '' })
  await input.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement
    textarea.value += '中文'
    textarea.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        data: '中文',
        inputType: 'insertCompositionText',
        isComposing: true,
      }),
    )
  })
  await input.dispatchEvent('compositionend', { data: '中文' })
  await input.dispatchEvent('input')
  await expect(input).toHaveValue(`${source}AB中文`)
  const element = page.locator(`[data-element-id="${id}"] .rich-text__content`)
  await expect(element).toContainText('AB中文')
  await expect(element).toHaveCSS('cursor', 'move')
  const saved = await page.evaluate((id) => {
    const target = window as unknown as {
      __designer: import('../src/designer/context/editor-context').EditorContext
    }
    return target.__designer.store().element.get(id)?.props.content
  }, id)
  expect(saved).toEqual({ format: 'rich', value: `${source}AB中文` })
})

test('preserves every allowed CSS property in browser HTML', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { RICH_TEXT_STYLE_ALLOWLIST, sanitizeRichTextHtml } =
      await import('/src/core/render/rich-text-html.ts')
    const values: Record<string, string> = {
      'background-color': 'rgba(255, 100, 50, 0.3)',
      border: '2px solid red',
      'border-bottom': '3px double blue',
      'border-color': 'red blue green orange',
      'border-left': '3px solid blue',
      'border-radius': '4px 8px',
      'border-right': '3px dotted blue',
      'border-style': 'solid dashed dotted double',
      'border-top': '3px dashed blue',
      'border-width': '2px 3px 4px 5px',
      color: 'rgb(34, 85, 170)',
      'font-family': 'Arial',
      'font-size': '18px',
      'font-style': 'italic',
      'font-weight': '700',
      height: '30px',
      'letter-spacing': '2px',
      'line-height': '2',
      margin: '1px 2px 3px 4px',
      'margin-bottom': '5px',
      'margin-left': '6px',
      'margin-right': '4px',
      'margin-top': '3px',
      'max-height': '200px',
      'max-width': '200px',
      'min-height': '10px',
      'min-width': '10px',
      'object-fit': 'cover',
      'object-position': 'left top',
      'overflow-wrap': 'break-word',
      padding: '1px 2px 3px 4px',
      'padding-bottom': '5px',
      'padding-left': '6px',
      'padding-right': '4px',
      'padding-top': '3px',
      'text-align': 'center',
      'text-decoration': 'underline wavy red',
      'text-decoration-color': 'red',
      'text-decoration-line': 'line-through',
      'text-decoration-style': 'double',
      'text-indent': '4mm',
      'vertical-align': 'middle',
      'white-space': 'pre-wrap',
      width: '50%',
      'word-break': 'keep-all',
      'word-spacing': '3px',
    }
    const differences: string[] = []
    for (const property of RICH_TEXT_STYLE_ALLOWLIST) {
      const value = values[property]
      if (!value) {
        differences.push(`Missing case: ${property}`)
        continue
      }
      const source = document.createElement('div')
      source.setAttribute(
        'style',
        `all:unset;box-sizing:border-box;display:block;${property}:${value}`,
      )
      source.textContent = 'Styled text'
      const target = document.createElement('div')
      target.innerHTML = sanitizeRichTextHtml(
        `<div style="${property}:${value}">Styled text</div>`,
      )
      document.body.append(source, target)
      const element = target.firstElementChild
      if (!element) {
        throw new Error('Sanitized content is missing')
      }
      const actual = getComputedStyle(element)
      const expected = getComputedStyle(source)
      const properties =
        property === 'text-decoration'
          ? [
              'text-decoration-line',
              'text-decoration-style',
              'text-decoration-color',
            ]
          : [property]
      for (const key of properties) {
        if (actual.getPropertyValue(key) !== expected.getPropertyValue(key)) {
          differences.push(
            `${key}: ${actual.getPropertyValue(key)} != ${expected.getPropertyValue(key)}`,
          )
        }
      }
      source.remove()
      target.remove()
    }
    return { count: RICH_TEXT_STYLE_ALLOWLIST.length, differences }
  })
  expect(result.count).toBeGreaterThan(40)
  expect(result.differences).toEqual([])
})

test('preserves CSS fallback declarations and important precedence', async ({
  page,
}) => {
  await page.goto('/')
  const colors = await page.evaluate(async () => {
    const { sanitizeRichTextHtml } =
      await import('/src/core/render/rich-text-html.ts')
    const host = document.createElement('div')
    host.innerHTML = sanitizeRichTextHtml(
      '<p style="color:red!important;color:blue">Important</p>' +
        '<p style="color:red;color:invalid">Fallback</p>' +
        '<img src="/image.png" style="border:2px solid red!important;border:3px solid blue" />',
    )
    document.body.append(host)
    try {
      return Array.from(host.children, (element) => {
        const style = getComputedStyle(element)
        return element.tagName === 'IMG' ? style.borderTopColor : style.color
      })
    } finally {
      host.remove()
    }
  })
  expect(colors).toEqual(['rgb(255, 0, 0)', 'rgb(255, 0, 0)', 'rgb(255, 0, 0)'])
})

test('paginates explicit blank lines without treating them as one tall line', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { buildBrowserRichTextHtml, measureBrowserRichText } =
      await import('/src/core/render/rich-text-browser.ts')
    const { paginateRichTextLayout } =
      await import('/src/core/render/rich-text-layout.ts')
    const options = {
      color: '#000000',
      fontFamily: 'Arial',
      fontSize: 12,
      lineHeight: 1.4,
      width: 80,
    }
    const layout = measureBrowserRichText(
      buildBrowserRichTextHtml('Before<br/><br/><br/><br/>After', options),
      options,
    )
    if (!layout) {
      throw new Error('Browser layout is missing')
    }
    const chunks = paginateRichTextLayout(layout, () => 12)
    return {
      heights: chunks.map((chunk) => chunk.height),
      lines: layout.lines.length,
    }
  })
  expect(result.lines).toBe(5)
  expect(result.heights.every((height) => height <= 12)).toBe(true)
})

test('exports centered rich text with transparent PNG and identical HTML geometry', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement, createPage } =
      await import('/src/core/document-model.ts')
    const { PdfParser } = await import('/src/parser/pdf/pdf-parser.ts')
    const { textElement } =
      await import('/src/elements/definitions/text-element.ts')
    const { loadJspdf } = await import('/src/core/render/jspdf-loader.ts')
    registerBuiltinElements()
    const sheet = createPage(120, 100)
    sheet.background = '#ddeeff'
    const node = createElement('text', {
      height: 60,
      props: {
        content: { format: 'rich', value: '富文本 Center' },
        padding: 4,
        verticalAlign: 'middle',
      },
      width: 100,
      x: 10,
      y: 10,
    })
    sheet.elements.push(node)
    const documentModel = { name: 'Centered', pages: [sheet], version: '1' }
    const html = textElement.toHtml({
      document: documentModel,
      node,
      page: sheet,
      props: node.props,
    })
    const host = document.createElement('div')
    host.style.width = '100mm'
    host.innerHTML = html
    document.body.append(host)
    const outerElement = host.firstElementChild
    const innerElement = host.querySelector('.rich-text__content')
    if (!outerElement || !innerElement) {
      throw new Error('Rich text container is missing')
    }
    const outer = outerElement.getBoundingClientRect()
    const inner = innerElement.getBoundingClientRect()
    const centerError = Math.abs(
      (inner.top + inner.bottom - outer.top - outer.bottom) / 2,
    )
    host.remove()
    const jspdf = await loadJspdf()
    const original = jspdf.jsPDF.API.addImage
    const images: {
      canvasHeight: number
      cornerAlpha: number
      format: unknown
      maxY: number
      minY: number
    }[] = []
    jspdf.jsPDF.API.addImage = function (...args: unknown[]) {
      if (args[0] instanceof HTMLCanvasElement) {
        const canvas = args[0]
        const context = canvas.getContext('2d')
        if (!context) {
          throw new Error('Canvas context is unavailable')
        }
        const pixels = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height,
        ).data
        let minY = canvas.height
        let maxY = 0
        for (let row = 0; row < canvas.height; row++) {
          for (let column = 0; column < canvas.width; column++) {
            if (pixels[(row * canvas.width + column) * 4 + 3] > 0) {
              minY = Math.min(minY, row)
              maxY = Math.max(maxY, row)
            }
          }
        }
        images.push({
          canvasHeight: canvas.height,
          cornerAlpha: pixels[3],
          format: args[1],
          maxY,
          minY,
        })
      }
      return original.apply(this, args as Parameters<typeof original>)
    }
    const warnings: string[] = []
    try {
      const blob = await new PdfParser().parse(documentModel, {
        onWarning: (message) => warnings.push(message),
      })
      const bytes = await blob.arrayBuffer()
      return {
        centerError,
        hasAlphaMask: new TextDecoder().decode(bytes).includes('/SMask'),
        images,
        size: blob.size,
        warnings,
      }
    } finally {
      jspdf.jsPDF.API.addImage = original
    }
  })
  expect(result.warnings).toEqual([])
  expect(result.centerError).toBeLessThan(0.1)
  expect(result.size).toBeGreaterThan(1000)
  expect(result.hasAlphaMask).toBe(true)
  expect(result.images).toHaveLength(1)
  const image = result.images[0]
  if (!image) {
    throw new Error('Rasterized PDF image is missing')
  }
  expect(image.format).toBe('PNG')
  expect(image.cornerAlpha).toBe(0)
  expect(
    Math.abs((image.minY + image.maxY) / 2 - image.canvasHeight / 2),
  ).toBeLessThan(image.canvasHeight * 0.03)
})

test('measures box styles for auto height and paginates complete browser lines', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement, createPage } =
      await import('/src/core/document-model.ts')
    const { expandDocument } = await import('/src/core/document-expand.ts')
    const { layoutText } = await import('/src/elements/shared/text-style.ts')
    registerBuiltinElements()
    const auto = createElement('text', {
      props: {
        autoHeight: true,
        content: {
          format: 'rich',
          value:
            '<p style="margin:3mm;padding:4mm;border:1mm solid red;height:30mm">Auto</p>',
        },
        padding: 2,
      },
      width: 100,
    })
    const sheet = createPage(120, 60)
    const source = createElement('text', {
      props: {
        content: {
          format: 'rich',
          value:
            '<div style="padding:3mm;border:1mm solid blue">' +
            Array.from(
              { length: 25 },
              (_, index) =>
                `<p style="margin:1mm;line-height:2">Line ${index}</p>`,
            ).join('') +
            '</div>',
        },
        padding: 2,
        paginate: true,
      },
      width: 100,
      x: 10,
      y: 10,
    })
    sheet.elements.push(source)
    const model = { name: 'Pages', pages: [sheet], version: '1' }
    const before = JSON.stringify(model)
    const original = layoutText(source.props, source.width)
    const output = expandDocument(model, {})
    const layouts = output.document.pages.flatMap((sheet) =>
      sheet.elements.map((node) => layoutText(node.props, node.width)),
    )
    return {
      autoHeight: auto.height,
      fragmentsHeight: layouts.reduce(
        (total, layout) => total + layout.height,
        0,
      ),
      height: original.height,
      offsets: layouts.map((layout) => layout.htmlOffset),
      originalText: original.lines
        .flatMap((line) => line.runs.map((run) => run.text))
        .join(''),
      pages: output.document.pages.length,
      texts: layouts
        .flatMap((layout) =>
          layout.lines.flatMap((line) => line.runs.map((run) => run.text)),
        )
        .join(''),
      unchanged: JSON.stringify(model) === before,
      warnings: output.warnings,
    }
  })
  expect(result.autoHeight).toBeCloseTo(40, 1)
  expect(result.warnings).toEqual([])
  expect(result.pages).toBeGreaterThan(1)
  expect(result.unchanged).toBe(true)
  expect(result.texts).toBe(result.originalText)
  expect(result.fragmentsHeight).toBeCloseTo(result.height, 4)
  expect(result.offsets[0]).toBe(0)
  expect(result.offsets[1]).toBeGreaterThan(0)
})

test('shrinks standalone images on continuation pages and keeps adjacent text', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement, createPage } =
      await import('/src/core/document-model.ts')
    const { expandDocument } = await import('/src/core/document-expand.ts')
    const { layoutText } = await import('/src/elements/shared/text-style.ts')
    registerBuiltinElements()
    const sheet = createPage(100, 60)
    sheet.elements.push(
      createElement('text', {
        props: {
          content: {
            format: 'rich',
            value:
              '<p>Before</p><img src="/large.png" style="width:40mm;height:200mm" /><p>After</p>',
          },
          padding: 1,
          paginate: true,
        },
        width: 80,
      }),
    )
    const output = expandDocument(
      { name: 'Image', pages: [sheet], version: '1' },
      {},
    )
    const layouts = output.document.pages.flatMap((sheet) =>
      sheet.elements.map((node) => {
        return {
          height: node.height,
          layout: layoutText(node.props, node.width),
          pageHeight: sheet.height,
          y: node.y,
        }
      }),
    )
    return {
      layouts: layouts.map(({ layout, ...entry }) => {
        return {
          ...entry,
          images: layout.lines.flatMap((line) =>
            line.runs.filter((run) => run.image).map((run) => run.height),
          ),
          layoutHeight: layout.height,
          text: layout.lines
            .flatMap((line) => line.runs.map((run) => run.text))
            .join(''),
        }
      }),
      warnings: output.warnings,
    }
  })
  expect(result.warnings).toEqual([])
  expect(result.layouts.map((layout) => layout.text).join('')).toBe(
    'BeforeAfter',
  )
  expect(result.layouts.flatMap((layout) => layout.images)).toHaveLength(1)
  for (const layout of result.layouts) {
    expect(layout.layoutHeight + 2).toBeCloseTo(layout.height, 1)
    expect(layout.y + layout.height).toBeLessThanOrEqual(
      layout.pageHeight + 0.001,
    )
  }
})

test('retains links and box styles when rasterizing a rotated rich text element', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement, createPage } =
      await import('/src/core/document-model.ts')
    const { PdfParser } = await import('/src/parser/pdf/pdf-parser.ts')
    registerBuiltinElements()
    const sheet = createPage(120, 100)
    sheet.elements.push(
      createElement('text', {
        height: 50,
        opacity: 0.5,
        props: {
          content: {
            format: 'rich',
            value:
              '<p style="margin:2mm;padding:3mm;border:1mm solid red;border-radius:3mm;background-color:rgba(255,0,0,.2)"><a href="https://example.com">Clickable text</a></p>',
          },
          verticalAlign: 'middle',
        },
        rotation: 15,
        width: 90,
        x: 10,
        y: 10,
      }),
    )
    const model = { name: 'Links', pages: [sheet], version: '1' }
    const original = JSON.stringify(model)
    const warnings: string[] = []
    const blob = await new PdfParser().parse(model, {
      onWarning: (message) => warnings.push(message),
    })
    const bytes = await blob.arrayBuffer()
    const pdf = new TextDecoder().decode(bytes)
    return {
      hasAlpha: pdf.includes('/SMask'),
      hasLink: pdf.includes('/Annots') && pdf.includes('https://example.com'),
      unchanged: JSON.stringify(model) === original,
      warnings,
    }
  })
  expect(result.warnings).toEqual([])
  expect(result.unchanged).toBe(true)
  expect(result.hasLink).toBe(true)
  expect(result.hasAlpha).toBe(true)
})

test('omits PDF links clipped outside a rotated text box', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement, createPage } =
      await import('/src/core/document-model.ts')
    const { PdfParser } = await import('/src/parser/pdf/pdf-parser.ts')
    registerBuiltinElements()
    const sheet = createPage(120, 100)
    sheet.elements.push(
      createElement('text', {
        height: 10,
        props: {
          content: {
            format: 'rich',
            value:
              '<a href="https://example.com/visible">Visible</a><br/><br/><br/><a href="https://example.com/hidden">Hidden</a>',
          },
        },
        rotation: 45,
        width: 80,
        x: 20,
        y: 30,
      }),
    )
    const warnings: string[] = []
    const blob = await new PdfParser().parse(
      { name: 'Clipped links', pages: [sheet], version: '1' },
      { onWarning: (message) => warnings.push(message) },
    )
    const bytes = await blob.arrayBuffer()
    const pdf = new TextDecoder().decode(bytes)
    return {
      hidden: pdf.includes('https://example.com/hidden'),
      visible: pdf.includes('https://example.com/visible'),
      warnings,
    }
  })
  expect(result.warnings).toEqual([])
  expect(result.visible).toBe(true)
  expect(result.hidden).toBe(false)
})

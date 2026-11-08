import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ?? '@playwright/test',
)
const font = await readFile(
  process.env.PRINT_TEST_FONT ?? 'C:/Windows/Fonts/arial.ttf',
)
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const origin = process.env.DESIGNER_URL ?? 'http://127.0.0.1:5188'

try {
  const page = await browser.newPage()
  const events = []
  page.on('console', (message) => {
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.goto(origin)
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    window.__designer.events.on('*', console.log)
  })

  for (const mode of ['lib', 'web']) {
    let releaseFont
    let receiveFont
    const fontGate = new Promise((resolve) => {
      releaseFont = resolve
    })
    const fontReceived = new Promise((resolve) => {
      receiveFont = resolve
    })
    let releaseImage
    let receiveImage
    const imageGate = new Promise((resolve) => {
      releaseImage = resolve
    })
    const imageReceived = new Promise((resolve) => {
      receiveImage = resolve
    })
    const family = `Receipt-${mode}`
    await page.route(`**/resources/${mode}.ttf`, async (route) => {
      receiveFont()
      await fontGate
      await route.fulfill({ body: font, contentType: 'font/ttf' })
    })
    await page.route(`**/resources/${mode}.svg`, async (route) => {
      receiveImage()
      await imageGate
      await route.fulfill({
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>',
        contentType: 'image/svg+xml',
      })
    })
    await page.evaluate(
      async ({ family, mode }) => {
        const { createPrintRenderer } =
          await import('/src/runtime/print-renderer.ts')
        const { createElement, createPage } =
          await import('/src/core/document-model.ts')
        const { elementRegistry } =
          await import('/src/core/element-registry.ts')
        const textDefinition = elementRegistry.get('text')
        const state = {
          done: false,
          failure: undefined,
          measured: [],
          print: [],
        }
        window.resourceVerification = state
        const definition = {
          ...textDefinition,
          measureSize(context) {
            state.measured.push(
              document.fonts.check(`400 16px "${family}"`, 'WWWW'),
            )
            return textDefinition.measureSize(context)
          },
        }
        const rendering = { fonts: [{ family, url: `/resources/${mode}.ttf` }] }
        const page = createPage()
        const text = createElement('text', {
          props: { fontFamily: family, fontSize: 18, text: '{{ message }}' },
          width: 35,
        })
        text.props = { ...textDefinition.createProps(), ...text.props }
        text.props.autoHeight = true
        const image = createElement('image', {
          height: 20,
          props: { src: `/resources/${mode}.svg` },
          width: 20,
          x: 50,
          y: 20,
        })
        page.elements = [text, image]
        const template = { name: 'Resources', pages: [page], version: '1.0' }
        state.template = template
        state.rendering = rendering
        const create = document.createElement.bind(document)
        document.createElement = (tag, options) => {
          const element = create(tag, options)
          if (tag === 'iframe') {
            element.addEventListener('load', () => {
              element.contentWindow.focus = () => {}
              element.contentWindow.print = () => {
                const content = element.contentDocument
                state.print.push({
                  fonts: Array.from(content.fonts).some(
                    (font) =>
                      font.family
                        .toLowerCase()
                        .includes(family.toLowerCase()) &&
                      font.status === 'loaded',
                  ),
                  height: parseFloat(
                    content.querySelector('.print-page > div').style.height,
                  ),
                  images: Array.from(content.images).every(
                    (image) => image.complete && image.naturalWidth > 0,
                  ),
                })
                element.contentWindow.dispatchEvent(new Event('afterprint'))
              }
            })
          }
          return element
        }
        let print
        let dispose
        if (mode === 'lib') {
          const renderer = createPrintRenderer({
            elements: [definition],
            rendering,
          })
          print = () =>
            renderer.print(template, { message: 'WWWW WWWW WWWW WWWW' })
          dispose = renderer.dispose
        } else {
          const ctx = window.__designer
          text.props.text = 'WWWW WWWW WWWW WWWW'
          ctx.elements.unregister('text')
          ctx.elements.register(definition)
          ctx.store().config.configure({ rendering })
          ctx.store().document.load(template)
          state.measured = []
          print = () => ctx.commands.execute('export.print')
          dispose = () => {
            ctx.elements.unregister('text')
            ctx.elements.register(textDefinition)
            ctx.store().config.configure({ rendering: { fonts: [] } })
          }
        }
        state.pending = print()
          .then(() => {
            state.done = true
          })
          .catch((error) => {
            state.failure = String(error.stack)
          })
          .finally(() => {
            document.createElement = create
            dispose()
          })
      },
      { family, mode },
    )
    await Promise.race([
      fontReceived,
      page
        .waitForFunction(() => window.resourceVerification.failure)
        .then(async () => {
          const failure = await page.evaluate(
            () => window.resourceVerification.failure,
          )
          throw new Error(failure)
        }),
    ])
    const beforeFont = await page.evaluate(() => {
      const state = window.resourceVerification
      return { done: state.done, measured: state.measured, print: state.print }
    })
    assert.equal(beforeFont.done, false)
    assert.deepEqual(beforeFont.measured, [])
    assert.deepEqual(beforeFont.print, [])
    releaseFont()
    await imageReceived
    assert.equal(
      await page.evaluate(() => window.resourceVerification.done),
      false,
    )
    releaseImage()
    const result = await page.evaluate(async () => {
      await window.resourceVerification.pending
      const { done, failure, measured, print } = window.resourceVerification
      return { done, failure, measured, print }
    })
    assert.equal(result.failure, undefined, `${mode}: ${result.failure}`)
    assert.equal(result.done, true)
    assert(
      result.measured.length > 0 && result.measured.every(Boolean),
      `${mode}: measured with a fallback font`,
    )
    assert.equal(result.print.length, 1)
    assert.equal(result.print[0].fonts, true, `${mode}: iframe font missing`)
    assert.equal(
      result.print[0].images,
      true,
      `${mode}: printed before image loaded`,
    )
    console.log(
      `${mode}: fonts loaded before measurement; iframe fonts and images ready before print`,
      result.print[0],
    )
    const pdf = await page.evaluate(async (mode) => {
      const state = window.resourceVerification
      for (const node of state.template.pages[0].elements) {
        node.rotation = 15
      }
      if (mode === 'web') {
        const ctx = window.__designer
        ctx.store().config.configure({ rendering: state.rendering })
        ctx.store().document.load(state.template)
        const result = await ctx.commands.invoke('output.pdf', {
          message: 'WWWW WWWW WWWW WWWW',
        })
        ctx.store().config.configure({ rendering: { fonts: [] } })
        return { size: result.blob.size, type: result.blob.type }
      }
      const { createPrintRenderer } =
        await import('/src/runtime/print-renderer.ts')
      const renderer = createPrintRenderer({ rendering: state.rendering })
      try {
        const result = await renderer.toPDF(state.template, {
          message: 'WWWW WWWW WWWW WWWW',
        })
        return { size: result.blob.size, type: result.blob.type }
      } finally {
        renderer.dispose()
      }
    }, mode)
    assert.equal(pdf.type, 'application/pdf')
    assert(pdf.size > 1000, `${mode}: rotated PDF output is empty`)
    console.log(`${mode}: rotated text and remote image PDF exported`, pdf)
  }
  assert(
    events.some(
      (message) =>
        message.includes('command:before') && message.includes('export.print'),
    ),
  )
  assert(
    events.some(
      (message) =>
        message.includes('command:after') && message.includes('export.print'),
    ),
  )
  console.log('Output resource checks passed in lib and web modes.')
} finally {
  await browser.close()
}

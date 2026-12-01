import type { ElectronApplication, Page } from 'playwright'

import { expect, test } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

import type { DesktopApi } from '../src/shared/contracts'

const desktopDirectory = resolve(import.meta.dirname, '..')
const desktopRequire = createRequire(join(desktopDirectory, 'package.json'))

async function mountSamples(page: Page) {
  await page.evaluate(() => {
    const fixture = document.createElement('section')
    fixture.id = 'theme-parity-samples'
    fixture.innerHTML = `
      <style>#theme-parity-samples * { transition: none !important; animation: none !important; }</style>
      <div data-sample="default" class="t-radio-group t-radio-group--filled">
        <label class="t-radio-button t-is-checked">Selected</label>
        <label class="t-radio-button">Other</label>
        <div class="t-radio-group__bg-block"></div>
      </div>
      <div data-sample="primary" class="t-radio-group t-radio-group--filled t-radio-group--primary-filled">
        <label class="t-radio-button t-is-checked">Selected</label>
        <div class="t-radio-group__bg-block"></div>
      </div>
      <div data-sample="disabled" class="t-radio-group t-radio-group--filled">
        <label class="t-radio-button t-is-checked t-is-disabled">Disabled</label>
        <div class="t-radio-group__bg-block"></div>
      </div>
      <button data-sample="switch" class="t-switch"></button>
      <button data-sample="button" class="t-button t-size-s">Button</button>
      <label class="t-checkbox"><span data-sample="checkbox" class="t-checkbox__input"></span></label>
      <div data-sample="input" class="t-input"><input class="t-input__inner"></div>
      <div data-sample="dialog" class="t-dialog"></div>
      <div class="t-tabs"><div class="t-tabs__nav-item"><div data-sample="tab" class="t-tabs__nav-item-wrapper">Tab</div></div></div>
      <div class="t-popup"><div data-sample="popup" class="t-popup__content"></div></div>
      <div data-sample="alert" class="t-alert t-alert--warning"></div>
      <span data-sample="tag" class="t-tag t-tag--danger t-tag--light">Danger</span>
      <span data-utility="success" class="bg-success-surface text-success border-success-surface"></span>
      <span data-utility="warning" class="bg-warning-surface text-warning"></span>
      <span data-utility="danger" class="bg-danger-surface text-danger border-danger-border"></span>
    `
    document.body.append(fixture)
  })
}

async function readColors(page: Page) {
  return page.evaluate(() => {
    const selectors = {
      alert: '[data-sample="alert"]',
      body: 'body',
      button: '[data-sample="button"]',
      checkbox: '[data-sample="checkbox"]',
      defaultGroup: '[data-sample="default"]',
      defaultSelected: '[data-sample="default"] .t-is-checked',
      defaultSlider: '[data-sample="default"] .t-radio-group__bg-block',
      dialog: '[data-sample="dialog"]',
      disabledSelected: '[data-sample="disabled"] .t-is-checked',
      disabledSlider: '[data-sample="disabled"] .t-radio-group__bg-block',
      input: '[data-sample="input"]',
      popup: '[data-sample="popup"]',
      primarySelected: '[data-sample="primary"] .t-is-checked',
      primarySlider: '[data-sample="primary"] .t-radio-group__bg-block',
      switch: '[data-sample="switch"]',
      tab: '[data-sample="tab"]',
      tag: '[data-sample="tag"]',
    }
    const components = Object.fromEntries(
      Object.entries(selectors).map(([name, selector]) => {
        const element = document.querySelector(selector)
        if (!element) throw new Error(`Missing theme sample: ${name}`)
        const style = getComputedStyle(element)
        return [
          name,
          [
            style.backgroundColor,
            style.color,
            style.borderTopColor,
            style.borderRadius,
          ],
        ]
      }),
    )
    const tokens = [
      '--color-app',
      '--color-panel',
      '--color-panel-2',
      '--color-panel-3',
      '--color-floating-panel',
      '--color-brand-ink',
      '--color-ink-placeholder',
      '--color-selected',
      '--color-on-selected',
      '--color-success-surface',
      '--color-success-subtle',
      '--color-success',
      '--color-warning',
      '--color-warning-surface',
      '--color-danger',
      '--color-danger-surface',
      '--color-danger-surface-hover',
      '--color-danger-subtle',
      '--color-danger-border',
    ]
    const swatch = document.createElement('span')
    document.body.append(swatch)
    const colors = Object.fromEntries(
      tokens.map((token) => {
        swatch.style.color = `var(${token})`
        return [token, getComputedStyle(swatch).color]
      }),
    )
    swatch.remove()
    return { colors, components }
  })
}

async function readStatusUtilities(page: Page) {
  return page.evaluate(() => {
    return Object.fromEntries(
      ['success', 'warning', 'danger'].map((name) => {
        const element = document.querySelector(`[data-utility="${name}"]`)
        if (!element) throw new Error(`Missing status sample: ${name}`)
        const style = getComputedStyle(element)
        return [
          name,
          [style.backgroundColor, style.color, style.borderTopColor],
        ]
      }),
    )
  })
}

function colorDistance(first: string, second: string) {
  const firstChannels = first.match(/\d+/g)?.slice(0, 3).map(Number)
  const secondChannels = second.match(/\d+/g)?.slice(0, 3).map(Number)
  if (!firstChannels || !secondChannels) {
    throw new Error(`Unable to compare colors: ${first}, ${second}`)
  }
  return Math.max(
    ...firstChannels.map((channel, index) => {
      return Math.abs(channel - secondChannels[index])
    }),
  )
}

test('applies desktop themes across application windows', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'print-studio-theme-'))
  let app: ElectronApplication | undefined
  try {
    const server = createServer()
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No test port')
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    await writeFile(
      join(dataDirectory, 'connection.json'),
      JSON.stringify({
        allowedOrigins: [],
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        port: address.port,
      }),
    )
    app = await electron.launch({
      args: ['.', `--user-data-dir=${dataDirectory}`],
      cwd: desktopDirectory,
      executablePath: desktopRequire('electron') as string,
    })
    const desktop = await app.firstWindow()
    await desktop.getByRole('button', { exact: true, name: '设置' }).click()
    await mountSamples(desktop)
    const customPalettes = {
      dark: `:root[theme-mode='dark'] {
        --dark-bg-base: #17293b;
        --dark-bg-elevated: #283b4d;
        --dark-bg-floating: #405468;
        --dark-bg-control: #36485a;
        --dark-selected-background: #3a2b46;
        --dark-selected-text: #f4eaff;
        --dark-success-light: #254b3a;
        --dark-danger-light: #522d32;
        --dark-warning-light: #5b3a28;
      }`,
      light: `:root[theme-mode='light'] {
        --light-bg-base: #d8e2ed;
        --light-bg-surface: #f5f7fa;
        --light-bg-control: #a1b2c3;
        --light-bg-active: #c0d0e0;
        --light-text-primary: #203040;
        --light-primary: #456789;
        --light-success-light: #bcdacb;
        --light-danger-light: #ead1d4;
        --light-warning-light: #f3dabc;
      }`,
    }

    for (const mode of ['light', 'dark'] as const) {
      await desktop
        .getByRole('radiogroup', { name: '主题模式' })
        .locator('label')
        .filter({ hasText: mode === 'light' ? '晨曦蓝' : '深色' })
        .click()
      await desktop.waitForFunction(
        (theme) =>
          document.documentElement.getAttribute('theme-mode') === theme,
        mode,
      )
      const colors = await readColors(desktop)
      expect(colors.components.button[3]).toBe('3px')
      expect(colors.components.tab[3]).toBe('3px')
      expect(colors.components.dialog[3]).toBe('6px')
      if (mode === 'light') {
        expect(
          colorDistance(
            colors.components.defaultSlider[0],
            colors.components.primarySlider[0],
          ),
        ).toBeGreaterThanOrEqual(100)
      }
      const palette = await desktop.addStyleTag({
        content: customPalettes[mode],
      })
      const customColors = await readColors(desktop)
      expect(customColors.colors['--color-app']).toBe(
        mode === 'light' ? 'rgb(216, 226, 237)' : 'rgb(23, 41, 59)',
      )
      expect(customColors.components.defaultGroup[0]).toBe(
        mode === 'light' ? 'rgb(161, 178, 195)' : 'rgb(54, 72, 90)',
      )
      expect(customColors.colors['--color-warning-surface']).toBe(
        mode === 'light' ? 'rgb(243, 218, 188)' : 'rgb(91, 58, 40)',
      )
      const utilities = await readStatusUtilities(desktop)
      expect(utilities.success).toEqual([
        customColors.colors['--color-success-surface'],
        customColors.colors['--color-success'],
        customColors.colors['--color-success-surface'],
      ])
      expect(utilities.warning.slice(0, 2)).toEqual([
        customColors.colors['--color-warning-surface'],
        customColors.colors['--color-warning'],
      ])
      expect(utilities.danger).toEqual([
        customColors.colors['--color-danger-surface'],
        customColors.colors['--color-danger'],
        customColors.colors['--color-danger-border'],
      ])
      await palette.evaluate((element) =>
        element.parentNode?.removeChild(element),
      )
    }

    const managedWindow = app.waitForEvent('window')
    await desktop.evaluate(() =>
      window.interaction.window.open({
        id: 'theme-parity',
        page: 'render',
        parentId: 'main',
        type: 'page',
      }),
    )
    const managed = await managedWindow
    await managed.waitForFunction(() => Boolean(window.interactionPage))
    await mountSamples(managed)
    const printWindow = app.waitForEvent('window')
    await managed.evaluate(() => {
      if (!window.interactionPage) throw new Error('Missing managed page API')
      const template = {
        name: 'Theme parity',
        pages: [
          {
            background: '#fff',
            elements: [],
            guides: [],
            height: 60,
            id: 'test',
            name: 'Test',
            width: 90,
          },
        ],
        version: '1.0',
      }
      void window.interactionPage.print(template, { name: 'Theme parity' })
    })
    const preview = await printWindow
    await preview.locator('iframe[title="第 1 / 1 页"]').waitFor()
    const sheet = preview.locator('iframe[title="第 1 / 1 页"]').locator('..')
    const outline = await sheet.evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        color: style.outlineColor,
        style: style.outlineStyle,
        width: style.outlineWidth,
      }
    })
    expect(outline.style).toBe('solid')
    expect(outline.width).toBe('1px')
    expect(outline.color).not.toBe('rgba(0, 0, 0, 0)')
    const titles = await preview.evaluate(() =>
      ['缩放', '双面', '页面设置'].map((title) => {
        const heading = [...document.querySelectorAll('h3')].find(
          (element) => element.textContent?.trim() === title,
        )
        if (!heading) throw new Error(`Missing print heading: ${title}`)
        const style = getComputedStyle(heading)
        return [style.fontSize, style.fontWeight, style.color]
      }),
    )
    expect(titles[1]).toEqual(titles[0])
    expect(titles[2]).toEqual(titles[0])

    const navigation = preview.getByRole('navigation', { name: '预览分页' })
    const container = navigation.locator('..')
    for (const width of [300, 500]) {
      await container.evaluate((element, value) => {
        element.style.width = `${value}px`
      }, width)
      const layout = await navigation.evaluate((element) => {
        const children = [...element.children].map((child) => {
          const rect = child.getBoundingClientRect()
          return {
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            top: rect.top,
          }
        })
        const bounds = element.getBoundingClientRect()
        return { bounds: { left: bounds.left, right: bounds.right }, children }
      })
      expect(
        await navigation.getByRole('textbox', { name: '页码' }).count(),
      ).toBe(1)
      for (const item of layout.children) {
        expect(item.left).toBeGreaterThanOrEqual(layout.bounds.left - 1)
        expect(item.right).toBeLessThanOrEqual(layout.bounds.right + 1)
      }
      const [previous, next, current] = layout.children
      if (width === 300) {
        expect(Math.abs(previous.top - next.top)).toBeLessThan(5)
        expect(previous.right).toBeLessThanOrEqual(next.left)
        expect(Math.max(previous.bottom, next.bottom)).toBeLessThanOrEqual(
          current.top,
        )
      } else {
        expect(Math.abs(previous.top - current.top)).toBeLessThan(5)
        expect(Math.abs(next.top - current.top)).toBeLessThan(5)
        expect(previous.right).toBeLessThanOrEqual(current.left)
        expect(current.right).toBeLessThanOrEqual(next.left)
      }
    }
    await container.evaluate((element) => element.style.removeProperty('width'))
    await mountSamples(preview)

    for (const mode of ['light', 'dark'] as const) {
      await desktop.evaluate((theme) => {
        const api: DesktopApi = window.desktop
        return api.setTheme(theme)
      }, mode)
      for (const window of [desktop, managed, preview]) {
        await window.waitForFunction(
          (theme) =>
            document.documentElement.getAttribute('theme-mode') === theme,
          mode,
        )
      }
      const expected = await readColors(desktop)
      expect(await readColors(preview)).toEqual(expected)
      expect(await readColors(managed)).toEqual(expected)
      const palettes = await Promise.all(
        [desktop, managed, preview].map((window) =>
          window.addStyleTag({ content: customPalettes[mode] }),
        ),
      )
      const customColors = await readColors(desktop)
      expect(await readColors(preview)).toEqual(customColors)
      expect(await readColors(managed)).toEqual(customColors)
      await Promise.all(
        palettes.map((palette) =>
          palette.evaluate((element) =>
            element.parentNode?.removeChild(element),
          ),
        ),
      )
    }
  } finally {
    if (app) {
      await app.evaluate(({ BrowserWindow }) => {
        for (const window of BrowserWindow.getAllWindows()) {
          window.destroy()
        }
      })
      await app.close()
    }
    await rm(dataDirectory, { force: true, recursive: true })
  }
})

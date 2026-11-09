import { expect, test } from '@playwright/test'

for (const mode of ['imperative', 'vue', 'imperative-lib', 'vue-lib']) {
  test(`isolates tutorial completion, feedback, styles and host input (${mode})`, async ({
    page,
  }) => {
    const errors: string[] = []
    const eventMessages: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'log') {
        eventMessages.push(message.text())
      }
    })
    const source = mode.endsWith('-lib') ? '&lib' : ''
    await page.goto(
      `/tests/designer-frame.html?mode=${mode.replace('-lib', '')}${source}`,
    )
    const frame = page.frameLocator('iframe.print-studio-frame')
    await expect(frame.locator('[data-designer-shell]')).toBeVisible()
    await page.evaluate(async () => {
      const target = window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
        designer: { ready: Promise<void> }
        stopEventLogging?: () => void
      }
      await target.designer.ready
      target.stopEventLogging = target.__designer.events.on('*', console.log)
      target.__designer.store().tutorial.open()
    })
    await expect(
      frame.getByText('学习使用 Print Studio', { exact: true }),
    ).toBeVisible()
    await expect(page.locator('.t-dialog__mask')).toHaveCount(0)
    await frame.locator('.tutorial-guide__course').first().click()
    await expect(frame.locator('.tutorial-guide__transport')).toBeVisible()
    await expect(frame.locator('.t-guide__popup')).toBeVisible()
    const tutorialPopup = frame.locator('.tutorial-guide__popup')
    await expect(tutorialPopup.locator('.t-guide__title')).toHaveCSS(
      'font-size',
      '13px',
    )
    await expect(tutorialPopup.locator('.tutorial-guide__body')).toHaveCSS(
      'font-size',
      '13px',
    )
    await expect(tutorialPopup.locator('.t-guide__next')).toHaveCSS(
      'font-size',
      '13px',
    )
    await expect(tutorialPopup.locator('.t-guide__next')).toHaveCSS(
      'height',
      '32px',
    )
    await expect(tutorialPopup.locator('.t-guide__skip')).toHaveCSS(
      'height',
      '32px',
    )
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: `test-results/designer-frame-tutorial-${mode}.png`,
    })
    await expect(
      frame.locator('.tutorial-guide__transport button').first(),
    ).not.toHaveCSS('background-color', 'rgb(255, 0, 0)')
    await frame.locator('.tutorial-guide__transport button').last().click()
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toBeVisible()
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: `test-results/designer-frame-finish-${mode}.png`,
    })
    await expect(page.locator('.base-dialog-host')).toHaveCount(0)
    await page.locator('#host-button').click()
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    )
    await frame.getByRole('button', { name: '恢复原状' }).click()
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toHaveCount(0)
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: 'test-results/designer-frame.png',
    })
    await page.evaluate(() => {
      const target = window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
      target.__designer.store().ui.toast('Frame feedback', 'success')
    })
    await expect(frame.getByText('Frame feedback')).toBeVisible()
    await expect(page.getByText('Frame feedback')).toHaveCount(0)
    await page.evaluate(() => {
      const target = window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
      const tutorial = target.__designer.store().tutorial
      tutorial.open()
      target.__designer.commands.invoke('tutorial.start', 'delivery')
    })
    await expect(frame.locator('.tutorial-guide__transport')).toBeVisible()
    await page.evaluate(() => {
      const target = window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
      const tutorial = target.__designer.store().tutorial
      while (tutorial.phase === 'running') {
        tutorial.next()
      }
    })
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toBeVisible()
    await frame.getByRole('button', { name: '保留设计内容' }).click()
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toHaveCount(0)
    expect(
      eventMessages.some((message) => message.startsWith('action:tutorial.')),
    ).toBe(true)
    expect(errors).toEqual([])
    await page.evaluate(() => {
      const target = window as unknown as {
        designer: { unmount(): void }
        stopEventLogging?: () => void
      }
      target.stopEventLogging?.()
      target.designer.unmount()
    })
    await expect(page.locator('iframe.print-studio-frame')).toHaveCount(0)
  })
}

test('keeps dialogs inside the embedded viewport on a small screen', async ({
  page,
}) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.goto('/tests/designer-frame.html')
  const frame = page.frameLocator('iframe.print-studio-frame')
  await expect(frame.locator('[data-designer-shell]')).toBeVisible()
  await page.evaluate(async () => {
    const target = window as unknown as {
      __designer: import('../src/designer/context/editor-context').EditorContext
      designer: { ready: Promise<void> }
    }
    await target.designer.ready
    const tutorial = target.__designer.store().tutorial
    tutorial.open()
    target.__designer.commands.invoke('tutorial.start', 'delivery')
    tutorial.requestFinish()
  })
  const dialog = frame.getByRole('dialog', { name: '如何处理教程中的设计？' })
  await expect(dialog).toBeVisible()
  await page.locator('#host-button').click()
  await page.screenshot({
    animations: 'disabled',
    fullPage: true,
    path: 'test-results/designer-frame-mobile.png',
  })
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390)
})

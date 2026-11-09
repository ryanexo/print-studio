import { expect, test } from '@playwright/test'

for (const courseId of ['delivery', 'purchase', 'expense']) {
  test(`plays every operation against the real interface (${courseId})`, async ({
    page,
  }) => {
    const errors: string[] = []
    const events: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'log') {
        events.push(message.text())
      }
    })
    await page.goto('/')
    await expect(page.locator('[data-designer-shell]')).toBeVisible()
    await expect(
      page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
    ).toBeHidden()

    const result = await page.evaluate(async (id) => {
      const target = window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
      const ctx = target.__designer
      const playbackPath = '/src/designer/tutorials/playback.ts'
      const { performTutorialOperation, resolveTutorialTarget } = (await import(
        playbackPath
      )) as typeof import('../src/designer/tutorials/playback')
      const textInputPath = '/src/designer/services/text-input.ts'
      const { getTextInput } = (await import(
        textInputPath
      )) as typeof import('../src/designer/services/text-input')
      const store = ctx.store()
      const tutorial = store.tutorial
      const root = document.querySelector<HTMLElement>('[data-designer-shell]')
      if (!root) {
        throw new Error('Missing designer root')
      }
      ctx.events.on('*', console.log)
      tutorial.open()
      await ctx.commands.execute('tutorial.start', id)
      if (tutorial.phase !== 'running') {
        throw new Error(`Tutorial did not start: ${id}`)
      }
      const signal = new AbortController().signal
      let inputCount = 0
      while (tutorial.phase === 'running') {
        const operation = tutorial.operation
        if (!operation) {
          throw new Error('Missing tutorial operation')
        }
        tutorial.setExecuting(true)
        try {
          await performTutorialOperation(ctx, root, operation, signal, {
            replay: true,
          })
          if (operation.action === 'input') {
            const element = resolveTutorialTarget(ctx, root, operation.target)
            if (!element || getTextInput(element)?.read() !== operation.value) {
              throw new Error('Input value does not match the tutorial')
            }
            if (
              operation.value?.includes('{{') &&
              element.matches('[contenteditable="true"]') &&
              !element.querySelector('[data-expression]')
            ) {
              throw new Error('Variable expression was not rendered as a chip')
            }
            inputCount += 1
          }
        } catch (error) {
          throw new Error(
            `${id} step ${tutorial.current + 1} (${operation.action}, ${operation.target.selector}, ${operation.target.text ?? ''})`,
            { cause: error },
          )
        } finally {
          tutorial.setExecuting(false)
        }
        tutorial.next()
        await new Promise((resolve) => setTimeout(resolve, 350))
      }
      return {
        document: store.document.getDocument(),
        inputCount,
        phase: tutorial.phase,
      }
    }, courseId)

    expect(result.phase).toBe('finish')
    expect(result.inputCount).toBeGreaterThan(20)
    expect(result.document.pages).toHaveLength(2)
    expect(result.document.followBlocks).toHaveLength(1)
    expect(errors).toEqual([])
    expect(
      events.some((event) => event.startsWith('action:element.updateProps')),
    ).toBe(true)
    expect(
      events.some((event) => event.startsWith('action:history.commit')),
    ).toBe(true)
  })
}

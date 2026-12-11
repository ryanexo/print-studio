import { expect, test } from '@playwright/test'

test('keeps the grid selection across both detail pages, searches a media field, and pastes as one edit', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  const id = await page.evaluate(() => {
    const ctx = window.__designer,
      store = ctx.store()
    ctx.events.on('*', console.log)
    const n = store.element.add('table')
    if (!n) {
      throw new Error('Missing table')
    }
    store.element.updateProps(n.id, {
      columns: [
        { title: '商品', width: 1 },
        { display: { type: 'qrcode' }, title: '追溯码', width: 1 },
      ],
      rows: [
        ['旧商品', '001'],
        ['另一件', '002'],
      ],
    })
    store.selection.set([n.id])
    store.ui.openDialog('element')
    return n.id
  })
  const work = page.locator('[data-component="settings-workspace"]'),
    grid = work.getByRole('grid', { name: '表格网格' })
  const cell = (name: string) =>
    grid.getByRole('gridcell', { exact: true, name })
  const back = work.locator('[data-part="subpage-back"]'),
    path = work.getByRole('navigation', { name: '设置路径' })
  await work.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  await cell('A1').click()
  await cell('B2').click({ modifiers: ['Shift'] })
  await expect(grid.locator('[aria-selected="true"]')).toHaveCount(4)
  await work.locator('[data-part="open-column"]').click()
  await work.locator('[data-part="open-media"]:visible').click()
  await expect(path).toContainText('二维码设置')
  await expect(work.getByLabel('二维码边长')).toBeVisible()
  await back.click()
  await expect(path).not.toContainText('二维码设置')
  await back.click()
  await expect(grid.locator('[aria-selected="true"]')).toHaveCount(4)
  await expect(grid).toBeFocused()
  await page
    .getByRole('searchbox', { name: '搜索设置名称' })
    .fill('最小码元宽度')
  await work.getByRole('button', { name: /追溯码.*最小码元宽度/ }).click()
  await expect(work.getByLabel('最小码元宽度')).toBeFocused()
  await page.getByRole('searchbox', { name: '搜索设置名称' }).fill('标志大小')
  await work.getByRole('button', { name: /追溯码.*标志大小/ }).click()
  await expect(work.getByLabel('标志大小')).toBeFocused()
  await back.click()
  await cell('A2').click()
  const paste = (text: string) =>
    grid.evaluate((el, value) => {
      const clip = new DataTransfer()
      clip.setData('text/plain', value)
      el.dispatchEvent(
        new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: clip,
        }),
      )
    }, text)
  await paste('甲\t0003\r\n乙\t0004')
  await expect(cell('B3')).toHaveText('0004')
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(cell('A2')).toHaveText('另一件')
  await expect(cell('B3')).toHaveCount(0)
  // 合并区位于粘贴矩阵中途时，起始格也不能被部分覆盖。
  await cell('A2').click()
  await cell('B2').click({ modifiers: ['Shift'] })
  await work.getByRole('button', { exact: true, name: '合并选区' }).click()
  await cell('A1').click()
  await paste('拒绝写入\tX\r\nY\tZ')
  await expect(cell('A1')).toHaveText('旧商品')
  await expect(cell('B1')).toHaveText('001')
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await cell('A1').dblclick()
  const input = grid.getByRole('textbox', { name: '单元格内容' })
  await input.fill('新商品')
  await input.press('End')
  await input.press('Shift+Enter')
  await page.keyboard.insertText('第二行')
  await expect(cell('A1').getByRole('textbox')).toBeFocused()
  await input.press('Tab')
  await expect(cell('B1').getByRole('textbox')).toBeFocused()
  await input.fill('0007')
  await input.press('Enter')
  await expect(cell('B2').getByRole('textbox')).toBeFocused()
  await input.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(
        (nodeId) =>
          window.__designer.store().element.find(nodeId)?.node.props.rows,
        id,
      ),
    )
    .toEqual([
      ['新商品\n第二行', '0007'],
      ['另一件', '002'],
    ])
  expect(errors).toEqual([])
})

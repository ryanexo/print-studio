import { strict as assert } from 'node:assert'

/** 打印窗口的最小视口，用于检查窄窗口下的翻页操作。 */
export const minimumPrintViewport = { height: 580, width: 760 }

/** 验证分页位于内容下方、未被裁切，并匹配预览的页码输入模式。 */
export async function assertPreviewPagination(
  window,
  sheet,
  { editable, layout },
) {
  await sheet.waitFor()
  const pagination = window.getByRole('navigation', { name: '预览分页' })
  await pagination.waitFor()

  const fits = await pagination.evaluate((navigation) => {
    return new Promise((resolve) => {
      const observer = new IntersectionObserver(([entry]) => {
        observer.disconnect()
        resolve(
          entry.intersectionRatio >= 0.99 &&
            navigation.scrollWidth <= navigation.clientWidth,
        )
      })
      observer.observe(navigation)
    })
  })
  assert.ok(fits, 'Print preview pagination must fit without clipping')

  const [sheetBounds, paginationBounds] = await Promise.all([
    sheet.boundingBox(),
    pagination.boundingBox(),
  ])
  assert.ok(
    sheetBounds &&
      paginationBounds &&
      sheetBounds.y + sheetBounds.height <= paginationBounds.y,
    'Print preview pagination must be below the sheet',
  )

  const buttons = await pagination
    .getByRole('button')
    .evaluateAll((elements) =>
      elements.map((button) => button.classList.contains('t-size-s')),
    )
  assert.deepEqual(
    buttons,
    [true, true, true, true],
    'Preview buttons must be small',
  )

  if (layout) {
    const bounds = await pagination.evaluate((navigation) => {
      const [previous, next, page] = navigation.children
      return [navigation, previous, next, page].map((element) => {
        const { bottom, height, left, right, top, width } =
          element.getBoundingClientRect()
        return { bottom, height, left, right, top, width }
      })
    })
    const [navigation, previous, next, page] = bounds
    const buttonBounds = await pagination
      .getByRole('button')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const { left, right, top } = element.getBoundingClientRect()
          return { left, right, top }
        }),
      )
    assert.ok(
      buttonBounds.every(
        (button, index) =>
          Math.abs(button.top - buttonBounds[0].top) <= 1 &&
          (index === 0 || buttonBounds[index - 1].right <= button.left),
      ),
      'All preview buttons must share a row in order',
    )
    const centerX = (rect) => rect.left + rect.width / 2
    assert.ok(
      Math.abs(centerX(navigation) - centerX(page)) <= 1,
      'Preview page indicator must be centered',
    )
    assert.ok(
      Math.abs(previous.top - next.top) <= 1 && previous.right <= next.left,
      'Preview buttons must share a row without overlapping',
    )
    if (layout === 'narrow') {
      assert.ok(
        page.top >= Math.max(previous.bottom, next.bottom),
        'Preview page indicator must be below the buttons',
      )
    } else {
      assert.ok(
        Math.abs(
          previous.top + previous.height / 2 - (page.top + page.height / 2),
        ) <= 1 &&
          previous.right <= page.left &&
          page.right <= next.left,
        'Preview page indicator must fit between the buttons',
      )
    }
  }

  const input = pagination.getByRole('textbox', { exact: true, name: '页码' })
  assert.equal(
    await input.count(),
    editable ? 1 : 0,
    'Unexpected page input count',
  )
  if (editable) {
    const small = await input.evaluate((element) => {
      return Boolean(element.closest('.t-input-number.t-size-s'))
    })
    assert.ok(small, 'Preview page input must be small')
  }
  return pagination
}

/** 通过取消操作关闭预览，等待窗口销毁后才继续。 */
export async function cancelPrintPreview(preview) {
  await Promise.all([
    preview.waitForEvent('close'),
    preview.getByRole('button', { exact: true, name: '取消' }).click(),
  ])
}

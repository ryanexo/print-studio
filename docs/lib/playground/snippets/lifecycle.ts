import { createDesigner } from '@printstack/print-studio'

export function createWorkspace(storageKey: string) {
  return createDesigner({
    storage: {
      get() {
        return localStorage.getItem(storageKey)
      },
      set(json) {
        localStorage.setItem(storageKey, json)
      },
    },
    async onSave(document) {
      const response = await fetch('/api/print-templates/current', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(document),
      })
      if (!response.ok) {
        throw new Error(`保存失败：${response.status}`)
      }
    },
  })
}

export function editPages() {
  const studio = createDesigner({ storage: false })
  studio.document.rename('配送单')
  const page = studio.page.create({
    name: '80mm 小票',
    width: 80,
    height: 200,
    background: '#ffffff',
    margins: { top: 5, right: 5, bottom: 5, left: 5 },
  })
  studio.page.setActive(page)
  const title = page.elements.add({
    type: 'text',
    x: 5,
    y: 5,
    width: 70,
    height: 10,
    props: {
      content: { format: 'plain', value: '配送单' },
      fontSize: 16,
      textAlign: 'center',
    },
  })
  title.update({ x: 8, width: 64 })
  page.elements.updateProps(title, {
    content: { format: 'plain', value: '配送单（客户联）' },
  })
  page.elements.rename(title, '标题')
  const copies = page.elements.duplicate(title)
  for (const copy of copies) {
    if (copy) {
      copy.update({ y: 25 })
      copy.remove()
    }
  }
  const duplicate = studio.page.duplicate(page)
  if (duplicate) {
    duplicate.update({ name: '存根联', background: '#fffdf5' })
    studio.page.remove(duplicate)
  }
  const json = studio.export.json()
  studio.document.loadJson(json)
  return studio
}

export function editSelection() {
  const studio = createDesigner({ storage: false })
  const page = studio.page.active
  const titles = [20, 50, 85].map((y) => {
    return page.elements.add({ type: 'text', x: 10, y, width: 60 })
  })
  studio.page.setActive(page)
  studio.selection.set(titles)
  studio.edit.align('left')
  studio.edit.distribute('vcenter')
  studio.edit.nudge(2, 0)
  studio.edit.sendTo('front')
  studio.edit.reorder(-1)
  studio.edit.copy()
  const target = studio.page.create({ name: '复制目标页' })
  studio.page.setActive(target)
  studio.edit.paste()
  studio.edit.duplicate()
  studio.edit.cut()
  studio.edit.paste()
  studio.edit.delete()
  studio.selection.all()
  const selected = { ids: studio.selection.ids, nodes: studio.selection.nodes }
  studio.selection.clear()
  return { studio, selected }
}

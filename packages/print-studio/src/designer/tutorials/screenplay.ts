import { cloneDeep } from 'es-toolkit'

import type { ElementDefinition } from '../../core/element-registry'
import type { DataSource, ElementNode } from '../../core/types'
import type { TableColumn } from '../../elements/table/table-style'
import type {
  TutorialDefinition,
  TutorialOperation,
  TutorialTarget,
} from './types'

import { inferSourceSchema } from '../../core/data-source'
import { suspendStaticBody } from '../../elements/table/table-structure'
import { asTableProps } from '../../elements/table/table-style'
import { trans } from '../../locales/runtime'
import { finishElementCreation } from '../tools'
import {
  TUTORIAL_TABLE_ID,
  tutorialCourseLabel,
  tutorialTableColumns,
} from './builtins'
import { createTutorialScene } from './scene'

export function buildTutorialOperations(
  course: TutorialDefinition,
  definition?: ElementDefinition,
): TutorialOperation[] {
  const operations: TutorialOperation[] = []
  const scene = createTutorialScene()
  let formValues: Record<string, unknown> = {}
  const sourceDraft: DataSource = {
    key: '',
    label: '',
    schema: [{ name: 'field1', type: 'string' }],
    type: 'object',
  }
  let sampleJson = ''
  let group = 0
  let requires: TutorialOperation['requires']
  const defaultFontSize = definition?.createProps().fontSize
  const label = (key: string) => tutorialCourseLabel(course.id, key)
  const menu = (group: string): TutorialTarget => {
    return {
      id: 'menu.item',
      params: { text: trans(`designer.types.${group}`) },
    }
  }
  const commandTarget = (id: string): TutorialTarget => {
    return { id: 'command', params: { id } }
  }
  const dialog = (
    id = 'root',
    params?: TutorialTarget['params'],
  ): TutorialTarget => {
    return { id: `dialog.${id}`, params }
  }

  /** 开启新的流程分组；每组必须从稳定状态（所有弹窗已关闭）开始 */
  function begin(): void {
    group += 1
  }

  function add(
    action: TutorialOperation['action'],
    target: TutorialTarget,
    title: string,
    body: string,
    extra: Partial<TutorialOperation> = {},
  ): void {
    operations.push({
      action,
      body,
      group,
      id: `operation-${operations.length}`,
      restore: scene.capture(),
      target,
      title,
      ...(requires ? { requires } : {}),
      ...extra,
    })
  }

  function click(
    target: TutorialTarget,
    explanation = trans('designer.tutorialPlayback.clickHint'),
    apply?: () => void,
  ): void {
    add(
      'click',
      target,
      trans('designer.tutorialPlayback.clickTitle'),
      explanation,
    )
    apply?.()
  }

  function inspect(target: TutorialTarget, explanation: string): void {
    add(
      'inspect',
      target,
      trans('designer.tutorialPlayback.inspectTitle'),
      explanation,
    )
  }

  function input(
    target: TutorialTarget,
    value: unknown,
    field: string,
    apply?: () => void,
    purpose = trans('designer.tutorialPlayback.defaultInputPurpose'),
  ): void {
    add(
      'input',
      { ...target, input: true },
      trans('designer.tutorialPlayback.inputTitle', { field }),
      trans('designer.tutorialPlayback.inputHint', {
        field,
        purpose,
        setting: String(value).slice(0, 140),
      }),
      { value: String(value) },
    )
    apply?.()
  }

  function field(key: string, value: unknown, labelKey: string): void {
    input(
      dialog('field', { key }),
      value,
      trans(labelKey),
      undefined,
      trans(`designer.tutorialPlayback.${key}InputPurpose`),
    )
    formValues = { ...formValues, [key]: value }
    scene.updateUi({ values: formValues })
  }

  function setFields(
    entries: [[string, unknown], ...[string, unknown][]],
    title: string,
    body: string,
  ): void {
    const values = Object.fromEntries(entries)
    const inputs = entries.map(([key, value]) => {
      return {
        target: { ...dialog('field', { key }), input: true },
        value: String(value),
      }
    })

    add('input', dialog('field', { key: entries[0][0] }), title, body, {
      inputs,
    })
    formValues = { ...formValues, ...values }
    scene.updateUi({ values: formValues })
  }

  function selectWorkspaceGroup(text: string): void {
    click(
      dialog('settings-group', { text }),
      trans('designer.tutorialPlayback.tabHint', { tab: text }),
    )
    scene.updateUi({ tab: text })
  }

  function option(target: TutorialTarget, text: string): void {
    click(
      { ...target, id: 'dialog.select-field-input' },
      trans('designer.tutorialPlayback.selectHint', { setting: text }),
    )
    scene.updateUi({ select: 'target' })
    click(
      { id: 'select.option', params: { text } },
      trans('designer.tutorialPlayback.optionHint', { setting: text }),
    )
    formValues = { ...formValues, target: `element:${TUTORIAL_TABLE_ID}` }
    scene.updateUi({ select: undefined, values: formValues })
  }

  function tab(text: string): void {
    click(
      { id: 'dialog.tab', params: { text } },
      trans('designer.tutorialPlayback.tabHint', { tab: text }),
    )
    scene.updateUi({ tab: text })
  }

  function closeDialog(): void {
    click(dialog('close'), trans('designer.tutorialPlayback.closeHint'))
    scene.closeUi()
  }

  function confirmElementSettings(
    key = 'designer.elementDialog.confirmButton',
  ): void {
    click(
      {
        ...dialog('footer-button', {
          text: trans(key),
        }),
      },
      trans('designer.tutorialPlayback.confirmHint'),
    )
    scene.closeUi()
  }

  function context(
    target: TutorialTarget,
    explanation: string,
    ids = ['element.openSettings'],
    args: string[] = [],
  ): void {
    add(
      'contextmenu',
      target,
      trans('designer.tutorialPlayback.rightClickTitle'),
      explanation,
    )
    scene.openContextMenu(ids, args)
  }

  function textElement(
    id: string,
    node: Partial<ElementNode>,
    content: string,
    fontSize = 10,
  ): void {
    begin()
    const drawing = {
      height: node.height ?? 8,
      width: node.width ?? course.width - 36,
      x: node.x ?? 18,
      y: node.y ?? 33,
    }
    click(
      { id: 'toolbar.element-tool', params: { type: 'text' } },
      trans('designer.tutorialPlayback.toolHint'),
    )
    scene.remember((ctx) => ctx.store().view.setTool('element:text'))
    add(
      'draw',
      { id: 'canvas.page' },
      trans('designer.tutorialPlayback.drawTitle'),
      trans('designer.tutorialPlayback.drawHint'),
      {
        args: (ctx) => [
          'text',
          { ...drawing, id },
          ctx.store().scope.active.id,
        ],
        command: 'element.add',
        drawing,
        elementId: id,
      },
    )
    scene.remember((ctx) => {
      const store = ctx.store()
      store.element.add('text', { ...drawing, id }, store.scope.active.id)
      store.selection.set([id])
      finishElementCreation(store, 'text')
    })
    context(
      { id: 'canvas.element', params: { id } },
      trans('designer.tutorialPlayback.elementMenuHint'),
    )
    click(commandTarget('element.openSettings'))
    scene.updateUi({ dialog: { name: 'element' }, tab: undefined })
    const contentSection = definition?.inspectorSections?.find((section) =>
      section.fields.some((entry) => entry.key === 'text'),
    )
    const typographySection = definition?.inspectorSections?.find((section) =>
      section.fields.some((entry) => entry.key === 'fontSize'),
    )
    tab(
      contentSection?.tab ??
        contentSection?.title ??
        trans('elements.textElement.textSection'),
    )
    input(
      dialog('inspector', { key: 'text' }),
      content,
      trans('elements.textElement.contentLabel'),
      () =>
        scene.remember((ctx) => {
          ctx.store().element.updateProps(id, { text: content })
        }),
      trans('designer.tutorialPlayback.textInputPurpose'),
    )

    if (fontSize !== defaultFontSize) {
      tab(
        typographySection?.tab ??
          typographySection?.title ??
          trans('elements.textElement.fontFamilyLabel'),
      )
      input(
        dialog('inspector', { key: 'fontSize' }),
        fontSize,
        trans('elements.textElement.fontSizeLabel'),
        () =>
          scene.remember((ctx) => {
            ctx.store().element.updateProps(id, { fontSize })
          }),
      )
    }

    confirmElementSettings()
  }

  function tableElement(): void {
    begin()
    const drawing = {
      height: 22,
      width: course.width - 36,
      x: 18,
      y: 50,
    }
    click(
      { id: 'toolbar.element-tool', params: { type: 'table' } },
      trans('designer.tutorialPlayback.tableToolHint'),
    )
    scene.remember((ctx) => ctx.store().view.setTool('element:table'))
    add(
      'draw',
      { id: 'canvas.page' },
      trans('designer.tutorialPlayback.drawTableTitle'),
      trans('designer.tutorialPlayback.tableDrawHint'),
      {
        args: (ctx) => [
          'table',
          { ...drawing, id: TUTORIAL_TABLE_ID, name: label('detailsName') },
          ctx.store().scope.active.id,
        ],
        command: 'element.add',
        drawing,
        elementId: TUTORIAL_TABLE_ID,
      },
    )
    scene.remember((ctx) => {
      const store = ctx.store()
      store.element.add(
        'table',
        { ...drawing, id: TUTORIAL_TABLE_ID, name: label('detailsName') },
        store.scope.active.id,
      )
      store.selection.set([TUTORIAL_TABLE_ID])
      finishElementCreation(store, 'table')
    })
    context(
      { id: 'canvas.element', params: { id: TUTORIAL_TABLE_ID } },
      trans('designer.tutorialPlayback.elementMenuHint'),
    )
    click(commandTarget('element.openSettings'))
    scene.updateUi({ dialog: { name: 'element' }, tab: undefined })
    selectWorkspaceGroup(trans('designer.tableWorkspace.basic'))
    click(
      dialog('dynamic-rows'),
      trans('designer.tutorialPlayback.tableDataTabHint'),
    )
    scene.updateUi({
      binding: { field: 'rows', nodeId: TUTORIAL_TABLE_ID, path: '' },
    })
    click(
      dialog('collection', { title: 'bill.items' }),
      trans('designer.tutorialPlayback.collectionHint'),
    )
    scene.updateUi({
      binding: { field: 'rows', nodeId: TUTORIAL_TABLE_ID, path: 'bill.items' },
    })
    add(
      'input',
      dialog('id', { id: 'replace' }),
      trans('designer.tutorialPlayback.clickTitle'),
      trans('designer.fieldTable.replaceStaticDataWarning'),
      {
        inputs: [
          { target: dialog('id', { id: 'replace' }) },
          { target: dialog('id', { id: 'confirm-replace' }) },
          { target: dialog('id', { id: 'bind-rows-only' }) },
        ],
      },
    )
    scene.remember((ctx) => {
      const store = ctx.store()
      const node = store.element.get(TUTORIAL_TABLE_ID)
      store.element.update(TUTORIAL_TABLE_ID, {
        bindings: { rows: 'bill.items' },
        props: {
          ...suspendStaticBody(
            asTableProps(node?.props ?? {}),
            node?.width ?? drawing.width,
          ),
        },
      })
    })
    scene.updateUi({ binding: undefined, section: undefined })
    selectWorkspaceGroup(trans('designer.tableWorkspace.structure'))
    const columnInputs: NonNullable<TutorialOperation['inputs']> = []
    tutorialTableColumns.forEach((column, index) => {
      columnInputs.push(
        {
          target: {
            ...dialog('header-cell', { col: index, row: 0 }),
            input: true,
          },
          value: label(column.key),
        },
        {
          target: dialog('column-button', { index }),
        },
        { target: dialog('open-column') },
        {
          target: { ...dialog('field-table-input'), input: true },
          value: column.bind,
        },
        { target: dialog('subpage-back') },
      )
    })
    add(
      'input',
      dialog('table-structure'),
      trans('designer.tutorialPlayback.columnsTitle'),
      trans('designer.tutorialPlayback.columnsHint'),
      { inputs: columnInputs },
    )
    tutorialTableColumns.forEach((column, index) => {
      rememberTableColumn(index, {
        bind: column.bind,
        title: label(column.key),
      })
    })
    scene.updateUi({ column: tutorialTableColumns.length - 1 })
    confirmElementSettings('designer.elementWorkspace.save')
  }

  function rememberTableColumn(
    index: number,
    patch: Partial<TableColumn>,
  ): void {
    scene.remember((ctx) => {
      const store = ctx.store()
      const node = store.element.find(TUTORIAL_TABLE_ID)?.node
      if (!node) {
        return
      }

      const columns = (node.props.columns as TableColumn[]).map(
        (column, position) => {
          return position === index ? { ...column, ...patch } : { ...column }
        },
      )
      store.element.updateProps(node.id, { columns })
    })
  }

  function captureSourceUi(
    tab: 'basic' | 'sample' | 'schema',
    replacement = false,
    saved = false,
  ): void {
    scene.updateUi({
      dataSource: {
        draft: cloneDeep(sourceDraft),
        replacement,
        sampleJson,
        saved,
        tab,
      },
      values: undefined,
    })
  }

  begin()
  inspect(
    { id: 'designer.menu' },
    trans('designer.tutorialPlayback.welcomeHint'),
  )
  begin()
  click(menu('page'), trans('designer.tutorialPlayback.pageMenuHint'))
  scene.updateUi({ menu: trans('designer.types.page') })
  click(commandTarget('file.pageSetup'))
  scene.updateUi({
    dialog: { name: 'page', pageId: '$active' },
    menu: undefined,
  })
  field('name', label('title'), 'designer.pageDialog.nameLabel')
  setFields(
    [
      ['width', course.width],
      ['height', course.height],
    ],
    trans('designer.tutorialPlayback.pageSizeTitle'),
    trans('designer.tutorialPlayback.pageSizeHint'),
  )
  setFields(
    [
      ['marginTop', 30],
      ['marginRight', 12],
      ['marginBottom', 18],
      ['marginLeft', 18],
    ],
    trans('designer.tutorialPlayback.marginsTitle'),
    trans('designer.tutorialPlayback.marginsHint'),
  )
  click(
    dialog('id', { id: 'apply' }),
    trans('designer.tutorialPlayback.confirmHint'),
  )
  scene.remember((ctx) => {
    const store = ctx.store()
    store.page.update(store.page.activeId, {
      height: course.height,
      margins: { bottom: 18, left: 18, right: 12, top: 30 },
      name: label('title'),
      width: course.width,
    })
  })
  scene.closeUi()
  formValues = {}

  begin()
  click(
    { id: 'pages.templates-tab' },
    trans('designer.tutorialPlayback.templatesTabHint'),
  )
  click(
    { id: 'pages.new-template' },
    trans('designer.tutorialPlayback.newTemplateHint'),
  )
  scene.remember((ctx) =>
    ctx.store().template.create({ id: 'tutorial-template' }),
  )
  begin()
  context(
    { id: 'template.row', params: { id: 'tutorial-template' } },
    trans('designer.tutorialPlayback.templateMenuHint'),
    ['template.enterEdit', 'template.applyRange'],
    ['tutorial-template'],
  )
  click(commandTarget('template.enterEdit'))
  scene.remember((ctx) => ctx.store().template.enterEdit('tutorial-template'))
  scene.closeUi()
  for (const entry of operations.slice(-2)) {
    entry.provides = 'template-edit'
  }
  requires = 'template-edit'
  input(
    { id: 'template.control-input', params: { name: 'template-name' } },
    label('templateName'),
    trans('designer.templateBanner.nameLabel'),
    () =>
      scene.remember((ctx) =>
        ctx.store().template.rename('tutorial-template', label('templateName')),
      ),
  )
  click({ id: 'template.control', params: { name: 'facing-pages' } })
  scene.remember((ctx) =>
    ctx.store().template.update('tutorial-template', { facingPages: true }),
  )
  textElement(
    'tutorial-title-odd',
    { height: 12, width: course.width - 30, x: 18, y: 9 },
    label('title'),
    20,
  )
  begin()
  click({ id: 'template.control', params: { name: 'template-done' } })
  scene.remember((ctx) => ctx.store().template.exitEdit())
  requires = undefined
  begin()
  context(
    { id: 'template.row', params: { id: 'tutorial-template' } },
    trans('designer.tutorialPlayback.templateMenuHint'),
    ['template.enterEdit', 'template.applyRange'],
    ['tutorial-template'],
  )
  click(commandTarget('template.applyRange'))
  scene.updateUi({
    dialog: {
      applyTemplateTemplateId: 'tutorial-template',
      name: 'apply-template',
    },
  })
  setFields(
    [
      ['startPage', 1],
      ['endPage', 1],
    ],
    trans('designer.tutorialPlayback.pageRangeTitle'),
    trans('designer.tutorialPlayback.pageRangeHint'),
  )
  click(dialog('id', { id: 'apply' }))
  scene.remember((ctx) =>
    ctx
      .store()
      .template.applyToPages(
        [ctx.store().page.list[0].id],
        'tutorial-template',
      ),
  )
  scene.closeUi()
  formValues = {}

  begin()
  click(menu('data'))
  scene.updateUi({ menu: trans('designer.types.data') })
  click(commandTarget('data.manage'))
  scene.updateUi({ dialog: { name: 'datasource' }, menu: undefined })
  click(
    dialog('button', {
      text: trans('designer.dataSourceDialog.createSourceButton'),
    }),
  )
  captureSourceUi('basic')
  field('key', 'bill', 'designer.dataSourceDialog.keyLabel')
  sourceDraft.key = 'bill'
  captureSourceUi('basic')
  field('label', label('title'), 'designer.dataSourceDialog.nameLabel')
  sourceDraft.label = label('title')
  captureSourceUi('basic')
  tab(trans('designer.dataSourceDialog.sampleTab'))
  captureSourceUi('sample')
  const items = Array.from({ length: course.itemCount }, (_item, index) => {
    return {
      amount: (index + 1) * 10,
      name: `${label('itemName')} ${index + 1}`,
      quantity: index + 1,
    }
  })
  input(
    dialog('textarea'),
    JSON.stringify(
      {
        date: '2026-11-08',
        items,
        number: `${course.id.toUpperCase()}-001`,
        partner: label('samplePartner'),
        total: items.reduce((sum, item) => sum + item.amount, 0),
      },
      null,
      2,
    ),
    trans('designer.dataSourceDialog.sampleDataLabel'),
    undefined,
    trans('designer.tutorialPlayback.sampleInputPurpose'),
  )
  sampleJson = operations.at(-1)?.value ?? ''
  captureSourceUi('sample')
  click(
    dialog('button', {
      text: trans('designer.dataSourceDialog.generateSchemaButton'),
    }),
    trans('designer.tutorialPlayback.inferSchemaHint'),
  )
  captureSourceUi('sample', true)
  click(dialog('footer-primary'))
  Object.assign(sourceDraft, inferSourceSchema(JSON.parse(sampleJson)))
  captureSourceUi('schema')
  click(dialog('id', { id: 'save' }))
  const savedSource = cloneDeep({
    ...sourceDraft,
    sampleData: JSON.parse(sampleJson),
  })
  scene.remember((ctx) => ctx.store().dataSource.upsert(cloneDeep(savedSource)))
  captureSourceUi('schema', false, true)
  click(dialog('id', { id: 'close' }))
  scene.closeUi()
  formValues = {}

  textElement(
    'tutorial-number',
    { y: 33 },
    trans('designer.tutorial.documentNumber', {
      date: '{{ bill.date }}',
      number: '{{ bill.number }}',
    }),
  )
  tableElement()
  textElement(
    'tutorial-total',
    { y: 77 },
    trans('designer.tutorial.documentTotal', {
      amount: '{{ bill.total | currency }}',
    }),
  )
  textElement('tutorial-signature', { y: 88 }, label('signature'))
  begin()
  add(
    'command',
    { id: 'canvas.element', params: { id: 'tutorial-total' } },
    trans('designer.tutorialPlayback.selectTitle'),
    trans('designer.tutorialPlayback.followSelectHint'),
    {
      args: () => [['tutorial-total', 'tutorial-signature']],
      command: 'selection.set',
    },
  )
  scene.remember((ctx) =>
    ctx.store().selection.set(['tutorial-total', 'tutorial-signature']),
  )
  context(
    { id: 'canvas.element', params: { id: 'tutorial-total' } },
    trans('designer.tutorialPlayback.followMenuHint'),
    ['data.createFollow'],
  )
  click(commandTarget('data.createFollow'))
  scene.updateUi({ dialog: { name: 'follow' }, values: {} })
  field(
    'name',
    trans('designer.tutorial.documentSummary'),
    'designer.followBlock.nameLabel',
  )
  option(dialog('select-field', { key: 'target' }), label('detailsName'))
  field('gap', 5, 'designer.followBlock.gapLabel')
  click(dialog('id', { id: 'confirm' }))
  scene.remember((ctx) => {
    const store = ctx.store()
    store.followBlock.create(
      store.page.list[0].id,
      ['tutorial-total', 'tutorial-signature'],
      { id: TUTORIAL_TABLE_ID, kind: 'element' },
      5,
      trans('designer.tutorial.documentSummary'),
    )
  })
  scene.closeUi()
  formValues = {}
  begin()
  click(menu('page'))
  scene.updateUi({ menu: trans('designer.types.page') })
  click(commandTarget('page.add'))
  scene.updateUi({ dialog: { name: 'page' }, menu: undefined })
  field('name', label('attachmentTitle'), 'designer.pageDialog.nameLabel')
  click(dialog('id', { id: 'apply' }))
  scene.remember((ctx) =>
    ctx.store().page.add(210, 297, label('attachmentTitle')),
  )
  scene.closeUi()
  formValues = {}
  begin()
  context(
    { id: 'template.row', params: { id: 'tutorial-template' } },
    trans('designer.tutorialPlayback.templateMenuHint'),
    ['template.enterEdit', 'template.applyRange'],
    ['tutorial-template'],
  )
  click(commandTarget('template.applyRange'))
  scene.updateUi({
    dialog: {
      applyTemplateTemplateId: 'tutorial-template',
      name: 'apply-template',
    },
  })
  setFields(
    [
      ['startPage', 2],
      ['endPage', 2],
    ],
    trans('designer.tutorialPlayback.pageRangeTitle'),
    trans('designer.tutorialPlayback.pageRangeHint'),
  )
  click(dialog('id', { id: 'apply' }))
  scene.remember((ctx) =>
    ctx
      .store()
      .template.applyToPages(
        [ctx.store().page.list[1].id],
        'tutorial-template',
      ),
  )
  scene.closeUi()
  formValues = {}
  textElement(
    'tutorial-attachment-title',
    { height: 12, y: 35 },
    label('attachmentTitle'),
    16,
  )
  textElement(
    'tutorial-attachment-body',
    { height: 40, y: 61 },
    label('attachmentBody'),
  )
  begin()
  click(menu('file'))
  scene.updateUi({ menu: trans('designer.types.file') })
  click(commandTarget('export.preview'))
  scene.updateUi({ dialog: { name: 'preview' }, menu: undefined })
  inspect(dialog('root'), trans('designer.tutorialPlayback.printPreviewHint'))
  closeDialog()
  begin()
  inspect(
    { id: 'designer.canvas' },
    trans('designer.tutorialPlayback.completeHint'),
  )
  return operations
}

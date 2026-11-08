import type { ElementNode, PrintDocument } from '@/core/types'

import {
  createBlankTemplate,
  createPage,
  DOCUMENT_VERSION,
  getTemplatePages,
  NO_TEMPLATE_ID,
} from '@/core/document-model'
import { trans } from '@/locales/runtime'

import type { TutorialDefinition, TutorialEditor, TutorialStep } from './types'

export const builtinTutorials: TutorialDefinition[] = [
  { height: 297, id: 'delivery', itemCount: 28, width: 210 },
  { height: 148, id: 'purchase', itemCount: 20, width: 210 },
  { height: 210, id: 'expense', itemCount: 22, width: 148 },
]

export function createTutorialDocument(): PrintDocument {
  const page = createPage()
  page.templateId = NO_TEMPLATE_ID
  return {
    dataSources: [],
    name: trans('designer.tutorial.practiceName'),
    pages: [page],
    templates: [createBlankTemplate()],
    version: DOCUMENT_VERSION,
  }
}

export function tutorialCourseLabel(id: string, key: string): string {
  const courseKey = id[0].toUpperCase() + id.slice(1)
  const fieldKey = key[0].toUpperCase() + key.slice(1)
  return trans(`designer.tutorial.courses${courseKey}${fieldKey}`)
}

function label(course: TutorialDefinition, key: string): string {
  return tutorialCourseLabel(course.id, key)
}

function addText(
  editor: TutorialEditor,
  pageId: string,
  text: string,
  x: number,
  y: number,
  width: number,
  options: Partial<ElementNode> = {},
): ElementNode {
  const node = editor.element.add(
    'text',
    {
      height: 8,
      name: text,
      ...options,
      props: {
        autoHeight: false,
        fontSize: 10,
        padding: 1,
        text,
        ...options.props,
      },
      width,
      x,
      y,
    },
    pageId,
  )
  if (!node) {
    throw new Error(`Tutorial page missing: ${pageId}`)
  }
  return node
}

function setPageLayout(
  editor: TutorialEditor,
  course: TutorialDefinition,
): void {
  editor.page.update(editor.document.data.pages[0].id, {
    height: course.height,
    margins: { bottom: 18, left: 18, right: 12, top: 30 },
    name: label(course, 'title'),
    templateId: NO_TEMPLATE_ID,
    width: course.width,
  })
}

function createPageTemplate(
  editor: TutorialEditor,
  course: TutorialDefinition,
): void {
  const template = editor.template.create({
    id: 'tutorial-template',
    name: label(course, 'templateName'),
  })
  editor.template.update(template.id, { facingPages: true })
  for (const page of getTemplatePages(template)) {
    const pageId = page.id
    const isOddPage = page.id === template.page.id
    const left = isOddPage ? 18 : 12
    const right = isOddPage ? 12 : 18

    editor.template.updatePage(pageId, {
      margins: { bottom: 18, left, right, top: 30 },
    })
    addText(
      editor,
      pageId,
      label(course, 'title'),
      left,
      9,
      course.width - 30,
      {
        height: 12,
        props: { color: '#1d4ed8', fontSize: 20, fontWeight: '700' },
      },
    )
    addText(
      editor,
      pageId,
      trans('designer.tutorial.documentFooter'),
      left,
      course.height - 13,
      course.width - 30,
      {
        height: 6,
        props: { color: '#64748b', fontSize: 8, textAlign: 'right' },
      },
    )
  }
  editor.template.applyToPages([editor.document.data.pages[0].id], template.id)
  editor.template.enterEdit(template.id)
}

function createDataAndHeader(
  editor: TutorialEditor,
  course: TutorialDefinition,
): void {
  editor.template.exitEdit()
  const page = editor.document.data.pages[0]
  editor.page.setActive(page.id)
  const items = Array.from({ length: course.itemCount }, (_value, index) => {
    return {
      amount: (index + 1) * 10,
      name: `${label(course, 'itemName')} ${index + 1}`,
      quantity: index + 1,
    }
  })
  editor.dataSource.upsert({
    key: 'bill',
    label: label(course, 'title'),
    sampleData: {
      date: '2026-11-08',
      items,
      number: `${course.id.toUpperCase()}-001`,
      partner: label(course, 'samplePartner'),
      total: items.reduce((total, item) => total + item.amount, 0),
    },
    schema: [
      { name: 'number', type: 'string' },
      { name: 'date', type: 'string' },
      { name: 'partner', type: 'string' },
      { name: 'total', type: 'number' },
      {
        children: [
          { name: 'name', type: 'string' },
          { name: 'quantity', type: 'number' },
          { name: 'amount', type: 'number' },
        ],
        name: 'items',
        type: 'array',
      },
    ],
  })
  addText(
    editor,
    page.id,
    trans('designer.tutorial.documentNumber', {
      date: '{{ bill.date }}',
      number: '{{ bill.number }}',
    }),
    18,
    33,
    course.width - 30,
  )
  addText(
    editor,
    page.id,
    `${label(course, 'partnerLabel')}：{{ bill.partner }}`,
    18,
    41,
    course.width - 30,
  )
  addText(
    editor,
    page.id,
    label(course, 'columns'),
    18,
    50,
    course.width - 36,
    {
      props: { background: '#dbeafe', fontWeight: '700' },
    },
  )
}

function createRepeatingDetails(
  editor: TutorialEditor,
  course: TutorialDefinition,
): void {
  const page = editor.document.data.pages[0]
  const width = course.width - 36
  const columns = [
    { text: '{{ name }}', width: width * 0.5, x: 18 },
    { text: '{{ quantity }}', width: width * 0.2, x: 18 + width * 0.5 },
    {
      text: '{{ amount | currency }}',
      width: width * 0.3,
      x: 18 + width * 0.7,
    },
  ]
  const members = columns.map((column) => {
    return addText(editor, page.id, column.text, column.x, 60, column.width, {
      props: { background: '#f8fafc' },
    })
  })
  const group = editor.repeatGroup.create(
    page.id,
    members.map((node) => node.id),
    {
      collection: 'bill.items',
      columns: 1,
      direction: 'vertical',
      gapY: 2,
      id: 'tutorial-details',
      name: label(course, 'detailsName'),
      positionMode: 'fixed',
    },
  )
  if (!group) {
    throw new Error('Tutorial repeat group could not be created')
  }
}

function createFollowingSummary(
  editor: TutorialEditor,
  course: TutorialDefinition,
): void {
  const page = editor.document.data.pages[0]
  const total = addText(
    editor,
    page.id,
    trans('designer.tutorial.documentTotal', {
      amount: '{{ bill.total | currency }}',
    }),
    18,
    73,
    course.width - 36,
    {
      props: { fontWeight: '700', textAlign: 'right' },
    },
  )
  const signature = addText(
    editor,
    page.id,
    label(course, 'signature'),
    18,
    84,
    course.width - 36,
  )
  const follow = editor.followBlock.create(
    page.id,
    [total.id, signature.id],
    { id: 'tutorial-details', kind: 'repeatGroup' },
    5,
    trans('designer.tutorial.documentSummary'),
  )
  if (!follow) {
    throw new Error('Tutorial follow block could not be created')
  }
}

function createSecondPage(
  editor: TutorialEditor,
  course: TutorialDefinition,
): void {
  const page = editor.page.add(
    course.width,
    course.height,
    label(course, 'attachmentTitle'),
    {
      templateId: 'tutorial-template',
    },
  )
  addText(
    editor,
    page.id,
    label(course, 'attachmentTitle'),
    18,
    35,
    course.width - 36,
    {
      height: 12,
      props: { fontSize: 16, fontWeight: '700' },
    },
  )
  addText(
    editor,
    page.id,
    trans('designer.tutorial.documentNumber', {
      date: '{{ bill.date }}',
      number: '{{ bill.number }}',
    }),
    18,
    49,
    course.width - 36,
  )
  addText(
    editor,
    page.id,
    label(course, 'attachmentBody'),
    18,
    61,
    course.width - 36,
    {
      height: 40,
      props: { lineHeight: 1.8 },
    },
  )
  addText(
    editor,
    page.id,
    label(course, 'signature'),
    18,
    105,
    course.width - 36,
  )
}

function enableDataPreview(editor: TutorialEditor): void {
  editor.view.updateSettings({ previewWithData: true })
}

export const tutorialSteps: TutorialStep[] = [
  { id: 'welcome', target: 'menu' },
  { apply: setPageLayout, id: 'page', target: 'canvas' },
  { apply: createPageTemplate, id: 'template', target: 'canvas' },
  { apply: createDataAndHeader, id: 'data', target: 'canvas' },
  { apply: createRepeatingDetails, id: 'repeat', target: 'canvas' },
  { apply: createFollowingSummary, id: 'follow', target: 'canvas' },
  { apply: createSecondPage, id: 'pages', target: 'canvas' },
  { apply: enableDataPreview, id: 'preview', target: 'canvas' },
]

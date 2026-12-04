import scenes from '../examples/scenes.json'
import tutorials from '../examples/tutorials.json'

export interface EditorExample {
  id: string
  label: string
  files: Record<string, string>
  scene?: boolean
}

interface TutorialExample {
  id: string
  label: string
  template: string
  helpers?: string[]
}

const sources = import.meta.glob<string>(
  [
    '../examples/**/*.ts',
    '../examples/*/template.json',
    '../examples/tutorials/*/template.json',
  ],
  {
    eager: true,
    import: 'default',
    query: '?raw',
  },
)

function source(path: string): string {
  const content = sources[`../examples/${path}`]
  if (content === undefined) throw new Error(`示例缺少文件：${path}`)
  return content
}

function entry(path: string, templateFolder?: string) {
  let code = source(`${path}/main.ts`).replaceAll("'../render'", "'./render'")
  if (templateFolder) {
    code = code
      .replaceAll("'../../render'", "'./render'")
      .replaceAll("'../../designer'", "'./designer'")
      .replaceAll(`'../../${templateFolder}/`, "'./")
  }
  return code
}

export const defaultExampleId = 'shipping-label'
export const sceneExamples: EditorExample[] = scenes.map(({ id, label }) => ({
  id,
  label,
  scene: true,
  files: {
    'main.ts': entry(id),
    'template.json': source(`${id}/template.json`),
    'data.ts': source(`${id}/data.ts`),
    'render.ts': source('render.ts'),
  },
}))

function loadTutorial({
  id,
  label,
  template,
  helpers = [],
}: TutorialExample): EditorExample {
  const path = `tutorials/${id}`
  const files: Record<string, string> = {
    'main.ts': entry(path, template),
    'template.json': source(`${template}/template.json`),
  }
  for (const helper of helpers) {
    files[`${helper}.ts`] = source(
      helper === 'data' ? `${template}/data.ts` : `${helper}.ts`,
    )
  }
  return { id, label, files }
}

const editorExamples: EditorExample[] = [
  ...sceneExamples,
  ...tutorials.map(loadTutorial),
  {
    id: 'quality-label',
    label: '代码构造模板 · 工厂质检标签',
    files: {
      'main.ts': entry('quality-label'),
      'render.ts': source('render.ts'),
    },
  },
]

export function findEditorExample(id: string) {
  return editorExamples.find((item) => item.id === id)
}

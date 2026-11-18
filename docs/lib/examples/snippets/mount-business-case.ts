import type { DataSourceField, Designer } from '@printstack/print-studio'

import { createDesigner } from '@printstack/print-studio'

type FieldType = 'number' | 'string'
type Fields = Record<string, FieldType>
type Shapes = Record<string, FieldType | Fields | [Fields]>

function createFields(shape: Fields): DataSourceField[] {
  return Object.entries(shape).map(([name, type]) => {
    return { name, type }
  })
}

export async function mountBusinessCase(
  build: (studio: Designer) => void,
  input: Record<string, unknown>,
  shapes: Shapes,
  el = document.body,
): Promise<Designer> {
  const studio = createDesigner({ storage: false })
  try {
    build(studio)
    for (const [key, shape] of Object.entries(shapes)) {
      let schema: DataSourceField[]
      if (typeof shape === 'string') {
        schema = [{ name: 'value', type: shape }]
      } else if (Array.isArray(shape)) {
        schema = [
          { children: createFields(shape[0]), name: 'items', type: 'array' },
        ]
      } else {
        schema = createFields(shape)
      }
      studio.dataSource.upsert({
        key,
        label: key,
        rootValue: typeof shape === 'string' || Array.isArray(shape),
        sampleData: input[key],
        schema,
      })
    }
    await studio.mount({ el, settings: { previewWithData: true } })
    return studio
  } catch (error) {
    studio.dispose()
    throw error
  }
}

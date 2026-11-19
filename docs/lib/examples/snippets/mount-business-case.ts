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
      let type: FieldType | 'array' | 'object'
      let schema: DataSourceField[] | undefined
      if (typeof shape === 'string') {
        type = shape
      } else if (Array.isArray(shape)) {
        type = 'array'
        schema = createFields(shape[0])
      } else {
        type = 'object'
        schema = createFields(shape)
      }
      studio.dataSource.upsert({
        key,
        label: key,
        sampleData: input[key],
        schema,
        type,
      })
    }
    await studio.mount({ el, settings: { previewWithData: true } })
    return studio
  } catch (error) {
    studio.dispose()
    throw error
  }
}

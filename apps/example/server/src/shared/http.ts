export interface Page<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export interface PageQuery {
  page: number
  pageSize: number
}

export function parseJsonBody(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, '请求体必须为对象')
  }
  return body as Record<string, unknown>
}

export function parsePage(query: Record<string, unknown>): PageQuery {
  const parse = (value: unknown, fallback: number, max: number) => {
    if (value === undefined || value === '') return fallback
    if (typeof value !== 'string' || !/^\d+$/.test(value))
      throw new HttpError(400, '分页参数必须为正整数')
    const number = Number(value)
    if (!Number.isSafeInteger(number) || number < 1 || number > max)
      throw new HttpError(400, '分页参数超出范围')
    return number
  }
  return {
    page: parse(query.page, 1, 100000),
    pageSize: parse(query.pageSize, 20, 100),
  }
}

export function paginate<T>(
  items: T[],
  { page, pageSize }: PageQuery,
): Page<T> {
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: items.length,
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function stringQuery(value: unknown): string | undefined {
  if (value === undefined || value === '') return undefined
  if (typeof value !== 'string')
    throw new HttpError(400, '查询参数必须为字符串')
  return value.trim() || undefined
}

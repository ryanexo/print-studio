export async function resourceToDataUrl(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  if (url.startsWith('data:')) {
    return url
  }
  const response = await fetch(url, { signal })
  if (!response.ok) {
    throw new Error(`Resource request failed: ${response.status} ${url}`)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  signal?.throwIfAborted()
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  const mime =
    response.headers.get('content-type')?.split(';')[0] ||
    'application/octet-stream'
  return `data:${mime};base64,${btoa(binary)}`
}

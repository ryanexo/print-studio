export function readFile(
  file: File,
  format: 'dataUrl' | 'text',
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(String(reader.result))
    }
    reader.onerror = () => {
      reject(reader.error)
    }
    reader.onabort = () => {
      reject(new DOMException('File read aborted', 'AbortError'))
    }

    if (format === 'dataUrl') {
      reader.readAsDataURL(file)
    } else {
      reader.readAsText(file)
    }
  })
}

export function pickFile(accept: string): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => {
      resolve(input.files?.[0])
    }
    input.oncancel = () => {
      resolve(undefined)
    }

    input.click()
  })
}

export const isTauri = '__TAURI_INTERNALS__' in window

export interface FileType {
  name: string
  extension: string
}

export const STL: FileType = { name: 'STL model', extension: 'stl' }
export const JSON_FILE: FileType = { name: 'Box parameters', extension: 'json' }

/**
 * Ask where to save, then write the file. Returns the saved path (or file name in a browser), or
 * null when the user cancelled.
 */
export async function saveFile(suggestedName: string, type: FileType, bytes: Uint8Array): Promise<string | null> {
  const name = `${suggestedName}.${type.extension}`
  if (!isTauri) {
    // A browser cannot ask for a location, so it downloads the file.
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes as BlobPart]))
    link.download = name
    link.click()
    URL.revokeObjectURL(link.href)
    return name
  }
  const { save } = await import('@tauri-apps/plugin-dialog')
  const { writeFile } = await import('@tauri-apps/plugin-fs')
  let path = await save({ defaultPath: name, filters: [{ name: type.name, extensions: [type.extension] }] })
  if (!path) return null
  if (!path.toLowerCase().endsWith(`.${type.extension}`)) path = `${path}.${type.extension}`
  await writeFile(path, bytes)
  return path
}

/**
 * Ask for a JSON file and read it. Null when cancelled. The page's own file picker does this in the
 * desktop app as well, so the app needs no permission to read files.
 */
export async function openJson(): Promise<{ name: string; text: string } | null> {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  const file = await new Promise<File | null>((resolve) => {
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
  return file && { name: file.name, text: await file.text() }
}

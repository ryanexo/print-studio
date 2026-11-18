/** 极简 IndexedDB 键值存储：按示例 id 持久化编辑器项目文件。 */
const DB_NAME = 'print-studio-playground'
const STORE_NAME = 'editor-projects'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode)
        const request = run(tx.objectStore(STORE_NAME))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
        tx.oncomplete = () => db.close()
      }),
  )
}

export interface StoredProject {
  files: Record<string, string>
  activeFile: string
  savedAt: number
}

export async function loadProject(key: string): Promise<StoredProject | null> {
  try {
    const value = await withStore<StoredProject | undefined>(
      'readonly',
      (store) => store.get(key) as IDBRequest<StoredProject | undefined>,
    )
    return value ?? null
  } catch {
    // 存储不可用（隐私模式等）时降级为内存态
    return null
  }
}

export async function saveProject(
  key: string,
  project: StoredProject,
): Promise<void> {
  try {
    await withStore(
      'readwrite',
      (store) => store.put(project, key) as IDBRequest<IDBValidKey>,
    )
  } catch {
    // 忽略持久化失败，编辑器仍可正常使用
  }
}

export async function deleteProject(key: string): Promise<void> {
  try {
    await withStore(
      'readwrite',
      (store) => store.delete(key) as unknown as IDBRequest<undefined>,
    )
  } catch {
    // 同上
  }
}

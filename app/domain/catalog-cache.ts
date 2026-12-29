import { shallowRef, ref } from 'vue'
import { parseCatalog, type Catalog } from './catalog'

const cacheKey = 'naruto-spiritism.catalog.v1'
type Cache = Pick<Storage, 'getItem' | 'setItem'>

function readCatalog(storage: () => Cache): Catalog | null {
  try {
    const raw = storage().getItem(cacheKey)
    return raw ? parseCatalog(JSON.parse(raw)) : null
  } catch {
    // Corrupt, incompatible or inaccessible browser storage is a cache miss.
    return null
  }
}

export function createCatalogStore(fetchCatalog: () => Promise<unknown>, storage: () => Cache) {
  const catalog = shallowRef(readCatalog(storage))
  const catalogLoading = ref(false)
  const catalogError = ref('')
  let request: Promise<void> | null = null

  function loadCatalog() {
    if (request) return request
    catalogLoading.value = true
    catalogError.value = ''
    request = fetchCatalog()
      .then((data) => {
        const next = parseCatalog(data)
        const serialized = JSON.stringify(next)
        // Keep a running practice session intact when the catalog hasn't changed.
        if (serialized === JSON.stringify(catalog.value)) return
        catalog.value = next
        try {
          storage().setItem(cacheKey, serialized)
        } catch {
          // A full or disabled cache doesn't invalidate a successful refresh.
        }
      })
      .catch((error: unknown) => {
        catalogError.value = `目录读取失败：${error instanceof Error ? error.message : String(error)}`
      })
      .finally(() => {
        request = null
        catalogLoading.value = false
      })
    return request
  }

  return { catalog, catalogLoading, catalogError, loadCatalog }
}

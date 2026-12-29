import { describe, expect, it, vi } from 'vitest'
import { parseCatalog } from '../../app/domain/catalog'
import { createCatalogStore } from '../../app/domain/catalog-cache'
import { JUTSUS, SEALS } from '../../supabase/seed/catalog'
import { NINJAS } from '../../supabase/seed/ninjas'
import { clearLegacyStorage, safeReturnPath } from '../../app/domain/auth'

const fixture = () =>
  structuredClone({ seals: [...SEALS], jutsus: [...JUTSUS], ninjas: [...NINJAS] })
describe('public catalog cache', () => {
  it('renders validated cache immediately, shares one refresh and only stores public fields', async () => {
    const old = fixture()
    const next = fixture()
    next.jutsus[0]!.name = '新忍术'
    const storage = { getItem: () => JSON.stringify(old), setItem: vi.fn() }
    const fetchCatalog = vi.fn(async () => ({ ...next, userId: 'private' }))
    const store = createCatalogStore(fetchCatalog, () => storage)
    const refresh = store.loadCatalog()
    expect(store.catalog.value).toEqual(parseCatalog(old))
    expect(store.catalogLoading.value).toBe(true)
    expect(store.loadCatalog()).toBe(refresh)
    await refresh
    expect(fetchCatalog).toHaveBeenCalledTimes(1)
    expect(store.catalog.value).toEqual(parseCatalog(next))
    expect(storage.setItem).toHaveBeenCalledWith(
      'naruto-spiritism.catalog.v1',
      JSON.stringify(parseCatalog(next)),
    )
    expect(store.catalogLoading.value).toBe(false)
  })
  it('keeps the same catalog through invalid responses, outages and an unchanged retry', async () => {
    const storage = { getItem: () => JSON.stringify(fixture()), setItem: vi.fn() }
    const fetchCatalog = vi
      .fn()
      .mockRejectedValueOnce(Error('offline'))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(fixture())
    const store = createCatalogStore(fetchCatalog, () => storage)
    const initial = store.catalog.value
    for (let i = 0; i < 2; i++) {
      await store.loadCatalog()
      expect(store.catalogError.value).toBeTruthy()
      expect(store.catalog.value).toBe(initial)
    }
    await store.loadCatalog()
    expect(store.catalogError.value).toBe('')
    expect(store.catalog.value).toBe(initial)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it.each(['{broken', '{}', null])(
    'rejects bad cache %s and tolerates failed writes',
    async (raw) => {
      const store = createCatalogStore(
        async () => fixture(),
        () => ({
          getItem: () => raw,
          setItem() {
            throw Error('quota')
          },
        }),
      )
      expect(store.catalog.value).toBeNull()
      await store.loadCatalog()
      expect(store.catalog.value).toEqual(parseCatalog(fixture()))
      expect(store.catalogError.value).toBe('')
    },
  )
  it('can retry a cold start with browser storage disabled', async () => {
    const fetchCatalog = vi
      .fn()
      .mockRejectedValueOnce(Error('offline'))
      .mockResolvedValueOnce(fixture())
    const store = createCatalogStore(fetchCatalog, () => {
      throw Error('disabled')
    })
    await store.loadCatalog()
    expect(store.catalog.value).toBeNull()
    expect(store.catalogError.value).toContain('offline')
    await store.loadCatalog()
    expect(store.catalog.value).toEqual(parseCatalog(fixture()))
    expect(store.catalogError.value).toBe('')
  })
})
describe('cloud catalog boundary', () => {
  it('accepts a database-defined jutsu and keeps repeated sequence steps', () => {
    const data = fixture()
    data.jutsus.push({ ...data.jutsus[0]!, id: 'new-jutsu', sequence: ['tiger', 'tiger'] })
    expect(parseCatalog(data).jutsus.at(-1)?.sequence).toEqual(['tiger', 'tiger'])
  })
  it('rejects missing model seals and invalid ninja references', () => {
    const missing = fixture()
    missing.seals.pop()
    expect(() => parseCatalog(missing)).toThrow()
    const broken = fixture()
    broken.ninjas[1]!.unlock = { kind: 'first-cast', jutsuId: 'missing' }
    expect(() => parseCatalog(broken)).toThrow()
  })
  it('rejects unknown effects and invalid sequences before practice starts', () => {
    const data = fixture()
    Object.assign(data.jutsus[0]!, { effect: 'unknown' })
    expect(() => parseCatalog(data)).toThrow()
    Object.assign(data.jutsus[0]!, { effect: null, sequence: [] })
    expect(() => parseCatalog(data)).toThrow()
  })
})
describe('legacy deletion and OAuth return path', () => {
  it('deletes only the three old keys and continues when one removal fails', () => {
    const removed: string[] = []
    clearLegacyStorage({
      removeItem: (key) => {
        removed.push(key)
        if (key.includes('progress')) throw Error('unavailable')
      },
    })
    expect(removed).toEqual([
      'naruto-spiritism.progress.v1',
      'naruto-spiritism.companion.v1',
      'naruto-spiritism.ninja-unlocks.v1',
    ])
  })
  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/auth/callback',
    '/login',
    '/%2f%2fevil.example',
  ])('rejects unsafe return path %s', (path) => {
    expect(safeReturnPath(path)).toBe('/')
  })
  it('preserves a normal gallery or practice query', () => {
    expect(safeReturnPath('/gallery?tab=ninjas')).toBe('/gallery?tab=ninjas')
    expect(safeReturnPath('/?jutsu=fireball')).toBe('/?jutsu=fireball')
  })
})

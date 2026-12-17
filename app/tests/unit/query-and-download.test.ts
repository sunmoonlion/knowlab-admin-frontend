import { describe, expect, it } from 'vitest'
import { assertSameOriginDownloadPath } from '@/lib/download'
import { normalizePageQuery, pageQueryKey } from '@/lib/query'

describe('common data adapters', () => {
  it('normalizes pagination and creates scope-stable query keys', () => {
    const query = normalizePageQuery({
      page: -2,
      pageSize: 500,
      search: '  governance  ',
      direction: 'desc',
    })
    expect(query).toEqual({
      page: 1,
      pageSize: 200,
      search: 'governance',
      sort: undefined,
      direction: 'desc',
    })
    expect(pageQueryKey('policies', 'tenant-a', query)).toEqual([
      'admin',
      'policies',
      'tenant-a',
      query,
    ])
  })

  it.each(['https://evil.example/file', '//evil.example/file', String.raw`\api\file`])(
    'rejects unsafe download paths: %s',
    (path) => expect(() => assertSameOriginDownloadPath(path)).toThrow(),
  )
})

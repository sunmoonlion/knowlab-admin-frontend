import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NameView } from '@/components/knowbots/name-view'
import { AssignmentQueue } from '@/components/knowbots/assignment-queue'
import { CSRF, REQUEST, TEST, renderWith } from './knowbot-fixtures'

vi.mock('@/i18n/navigation', async () => (await import('./knowbot-fixtures')).linkMock())

const row = {
  item_id: TEST,
  request_id: REQUEST,
  stage: 'acceptance',
  kind: 'incubate',
  source_revision: 1,
  revision: 0,
  assigned: false,
  deadline: null,
}

function reply(data: object, status = 200) {
  return Response.json(
    { contract_version: 1, next: null, verification_pending: false, ...data },
    { status },
  )
}

afterEach(() => vi.unstubAllGlobals())

it('opens on assigned items and retries a lost receipt with the original operation ID', async () => {
  const writes: { operation_id: string; item_id: string; revision: number }[] = []
  const api = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const message = JSON.parse(String(init.body))
      writes.push(message)
      expect(new Headers(init.headers).get('X-CSRF-Token')).toBe(CSRF)
      if (writes.length === 1) throw new Error('connection lost')
      return reply({ operation_id: message.operation_id, revision: 1 })
    }
    if (url.includes('view=available')) return reply({ items: [row] })
    return reply({
      items:
        writes.length === 2
          ? [{ ...row, revision: 1, assigned: true, target: REQUEST + ':1' }]
          : [],
    })
  })
  vi.stubGlobal('fetch', api)
  renderWith(<AssignmentQueue csrfToken={CSRF} column="acceptance" />)
  expect(await screen.findByText('当前岗位在此范围内没有事项。')).toBeInTheDocument()
  fireEvent.click(screen.getByText('可领取'))
  await screen.findByText(REQUEST)
  expect(writes).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: '领取' }))
  await screen.findByText(/未收到办理回执/)
  fireEvent.click(screen.getByRole('button', { name: '领取' }))
  expect(await screen.findByRole('link', { name: '打开事项' })).toHaveAttribute(
    'href',
    '/acceptance?item=' + encodeURIComponent(REQUEST + ':1') + '&item_id=' + TEST,
  )
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
  expect(writes[0]).toMatchObject({ revision: 0, item_id: TEST, action: 'claim' })
})

it('supervisors see summaries and cannot claim or open the original', async () => {
  const api = vi.fn(async () => reply({ items: [{ ...row, assigned: true, revision: 1 }] }))
  vi.stubGlobal('fetch', api)
  renderWith(<AssignmentQueue supervise csrfToken={CSRF} />)
  expect(await screen.findByRole('button', { name: '收回分派' })).toBeDisabled()
  expect(screen.queryByRole('link')).toBeNull()
  expect(screen.queryByRole('button', { name: '领取' })).toBeNull()
  fireEvent.change(screen.getByLabelText('交接原因'), { target: { value: '换班' } })
  expect(screen.getByRole('button', { name: '收回分派' })).toBeEnabled()
  api.mockImplementation(async () => reply({ code: 'forbidden' }, 403))
  fireEvent.click(screen.getByRole('button', { name: '重新查询' }))
  await waitFor(() => expect(screen.queryByText(REQUEST)).toBeNull())
})

it('keeps filters on a stale page and rechecks from the first visible row', async () => {
  const queries: URLSearchParams[] = []
  const api = vi.fn(async (url: string) => {
    const q = new URL(url, 'https://example.invalid').searchParams
    queries.push(q)
    if (q.has('after')) return reply({ code: 'assignment_changed' }, 409)
    return reply({ items: [row], next: TEST })
  })
  vi.stubGlobal('fetch', api)
  renderWith(<AssignmentQueue csrfToken={CSRF} column="acceptance" />)
  await screen.findByText(REQUEST)
  fireEvent.change(screen.getByLabelText('全部类型'), { target: { value: 'incubate' } })
  fireEvent.change(screen.getByLabelText('全部期限'), { target: { value: 'dated' } })
  fireEvent.click(await screen.findByRole('button', { name: '下一页' }))
  await screen.findByRole('alert')
  expect(queries.at(-1)?.get('after')).toBe(TEST)
  expect(screen.queryByText(REQUEST)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '重新查询' }))
  await screen.findByText(REQUEST)
  expect(Object.fromEntries(queries.at(-1)!)).toEqual({
    view: 'mine',
    column: 'acceptance',
    kind: 'incubate',
    due: 'dated',
  })
})

it('an old application link with multiple assignments offers a read-only choice', async () => {
  const api = vi.fn(async (url: string, init: RequestInit) => {
    expect(init.method).toBe('GET')
    if (url.includes('knowbot-requests')) return reply({ code: 'assignment_changed' }, 409)
    expect(url).toContain('request_id=' + REQUEST)
    return reply({
      items: [TEST, REQUEST].map((item_id) => ({
        ...row,
        item_id,
        assigned: true,
        target: REQUEST + ':1',
      })),
    })
  })
  vi.stubGlobal('fetch', api)
  renderWith(<NameView requestId={REQUEST} />)
  const links = await screen.findAllByRole('link', { name: '打开事项' })
  expect(links.map((a) => a.getAttribute('href'))).toEqual(
    [TEST, REQUEST].map((x) => '/names/' + REQUEST + '?item_id=' + x),
  )
  expect(screen.queryByRole('button', { name: '领取' })).toBeNull()
  expect(screen.queryByRole('button', { name: '退回队列' })).toBeNull()
  expect(api).toHaveBeenCalledTimes(2)
})

it('clears a previously listed title and distinguishes pending verification from an empty queue', async () => {
  const api = vi.fn(async () =>
    reply({ items: [{ ...row, title: '已授权标题', assigned: true, target: REQUEST + ':1' }] }),
  )
  vi.stubGlobal('fetch', api)
  renderWith(<AssignmentQueue csrfToken={CSRF} />)
  await screen.findByText(/已授权标题/)
  api.mockImplementation(async () => reply({ items: [], verification_pending: true }))
  fireEvent.click(screen.getByRole('button', { name: '重新查询' }))
  await screen.findByText(/经办资格尚待核实/)
  expect(screen.queryByText('当前岗位在此范围内没有事项。')).toBeNull()
  expect(screen.queryByText(/已授权标题/)).toBeNull()
  expect(screen.queryByRole('link')).toBeNull()
})

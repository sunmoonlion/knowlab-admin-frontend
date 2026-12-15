'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import type { Assignment } from '@/contracts/knowbots'
import { Link } from '@/i18n/navigation'
import { ApiClientError } from '@/lib/api/client'
import { randomUUID } from '@/lib/browser/random-uuid'
import {
  assignments,
  assignedDetail,
  changeAssignment,
  draftAction,
  type QueueView,
} from '@/lib/knowbots/client'
import { Rules } from './reference'
import { KEY } from './shared'

type Props = {
  csrfToken: string
  column?: Assignment['stage']
  supervise?: boolean
  locate?: string
}
const kinds = ['incubate', 'test', 'rules', 'return', 'review', 'retry'] as const
const label = (kind: Assignment['kind']) =>
  kind === 'return' ? 'handback' : kind === 'retry' ? 'retryDelivery' : kind

export function AssignmentQueue({ csrfToken, column, supervise, locate }: Props) {
  const t = useTranslations('knowbots.queue')
  const nav = useTranslations('nav')
  const format = useFormatter()
  const client = useQueryClient()
  const [view, setView] = useState<QueueView>(supervise ? 'supervise' : 'mine')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ kind: '', due: '', assigned: '', request_id: '' })
  const [pages, setPages] = useState<string[]>([])
  const params = { ...filters, request_id: locate ?? filters.request_id, after: pages.at(-1) }
  const [message, setMessage] = useState('')
  const queue = useQuery({
    queryKey: [...KEY, 'assignments', view, column, params],
    queryFn: () => assignments(view, column, params),
    refetchInterval: 15000,
    retry: false,
    gcTime: 0,
  })
  const rows = queue.isError ? [] : (queue.data?.items ?? [])
  const verificationPending = queue.isSuccess && queue.data.verification_pending
  const next = !queue.isError && queue.data?.next
  const expired = queue.error instanceof ApiClientError && queue.error.status === 409
  const refresh = () => client.invalidateQueries({ queryKey: KEY })
  const onDone = async () => {
    setMessage(t('done'))
    if (!supervise) setView('mine')
    setPages([])
    await refresh()
  }
  const onError = async (error: unknown) => {
    setMessage(
      error instanceof ApiClientError && [403, 404, 409].includes(error.status)
        ? t('changed')
        : t('failed'),
    )
    await refresh()
  }
  const tabs: QueueView[] = locate ? [] : supervise ? ['supervise'] : ['mine', 'available']
  return (
    <section aria-label={t(view)} className="bg-card mt-5 min-w-0 rounded-xl border p-4 text-sm">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const request_id = search.trim()
          if (expired || filters.request_id !== request_id) {
            setPages([])
            setFilters({ ...filters, request_id })
          } else void queue.refetch()
        }}
      >
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab}
            aria-pressed={view === tab}
            className="aria-pressed:bg-primary aria-pressed:text-primary-foreground rounded-md px-3 py-2 font-medium"
            onClick={() => {
              setView(tab)
              setPages([])
              setMessage('')
            }}
          >
            {t(tab)}
          </button>
        ))}
        {!locate && (
          <input
            className="min-w-0 grow rounded-md border px-3 py-2"
            type="search"
            aria-label={t('search')}
            placeholder={t('search')}
            pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <select
          aria-label={t('kind')}
          className="max-w-full rounded-md border px-2 py-2"
          value={filters.kind}
          onChange={(e) => {
            setFilters({ ...filters, kind: e.target.value })
            setPages([])
          }}
        >
          <option value="">{t('kind')}</option>
          {kinds.map((kind) => (
            <option value={kind} key={kind}>
              {t(label(kind))}
            </option>
          ))}
        </select>
        <select
          aria-label={t('due')}
          className="max-w-full rounded-md border px-2 py-2"
          value={filters.due}
          onChange={(e) => {
            setFilters({ ...filters, due: e.target.value })
            setPages([])
          }}
        >
          <option value="">{t('due')}</option>
          <option value="dated">{t('dated')}</option>
          <option value="undated">{t('noDeadline')}</option>
        </select>
        {supervise && (
          <select
            aria-label={t('status')}
            className="max-w-full rounded-md border px-2 py-2"
            value={filters.assigned}
            onChange={(e) => {
              setFilters({ ...filters, assigned: e.target.value })
              setPages([])
            }}
          >
            <option value="">{t('status')}</option>
            <option value="true">{t('assigned')}</option>
            <option value="false">{t('unassigned')}</option>
          </select>
        )}
        <button className="secondary-button" type="submit">
          {t('retry')}
        </button>
      </form>
      <p role="status" className="text-muted-foreground mt-2">
        {message}
      </p>
      {verificationPending && (
        <p role="status" className="my-2">
          {t('verificationPending')}
        </p>
      )}
      {queue.isError ? (
        <p role="alert">{t(expired ? 'changed' : 'error')}</p>
      ) : queue.isPending ? (
        <p>…</p>
      ) : !rows.length ? (
        verificationPending ? null : (
          <p className="text-muted-foreground">{t('empty')}</p>
        )
      ) : (
        <ol className="divide-y">
          {rows.map((row) => (
            <li
              key={row.item_id + ':' + row.revision}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <strong>
                  {nav(row.stage)} · {t(label(row.kind))}
                  {row.title && <span className="break-all"> · {row.title}</span>}
                </strong>
                <div className="my-1 font-mono text-xs break-all">{row.request_id}</div>
                <span className="text-muted-foreground">
                  {t('revision', { version: row.source_revision })} ·{' '}
                  {row.deadline
                    ? t('deadline', {
                        date: format.dateTime(new Date(row.deadline), {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        }),
                      })
                    : t('noDeadline')}{' '}
                  · {t(row.assigned ? 'assigned' : 'unassigned')}
                </span>
              </div>
              {view === 'mine' && row.target && (row.kind !== 'rules' || locate) ? (
                <Link
                  className="underline underline-offset-2"
                  href={
                    locate
                      ? { pathname: '/names/' + row.request_id, query: { item_id: row.item_id } }
                      : {
                          pathname: '/' + row.stage,
                          query: { item: row.target, item_id: row.item_id },
                        }
                  }
                >
                  {t('open')}
                </Link>
              ) : null}
              {!locate && view === 'mine' && row.kind === 'rules' ? (
                <RuleCheck row={row} csrfToken={csrfToken} onDone={onDone} onError={onError} />
              ) : null}
              {locate || (view === 'supervise' && !row.assigned) ? null : (
                <Change
                  row={row}
                  view={view}
                  csrfToken={csrfToken}
                  onDone={onDone}
                  onError={onError}
                />
              )}
            </li>
          ))}
        </ol>
      )}
      {pages.length || next ? (
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={!pages.length}
            onClick={() => setPages(pages.slice(0, -1))}
          >
            {t('previous')}
          </button>
          {pages.length + 1}
          <button type="button" disabled={!next} onClick={() => next && setPages([...pages, next])}>
            {t('next')}
          </button>
        </div>
      ) : null}
    </section>
  )
}

type ActionProps = {
  row: Assignment
  csrfToken: string
  onDone: () => Promise<void>
  onError: (error: unknown) => Promise<void>
}

function Change({ row, view, csrfToken, onDone, onError }: ActionProps & { view: QueueView }) {
  const t = useTranslations('knowbots.queue')
  const action = view === 'available' ? 'claim' : view === 'supervise' ? 'recall' : 'release'
  const [reason, setReason] = useState('')
  const operation = useRef<string | null>(null)
  const submit = useMutation({
    mutationFn: () =>
      changeAssignment(row, action, (operation.current ??= randomUUID()), reason.trim(), csrfToken),
    onSuccess: onDone,
    onError,
    retry: false,
  })
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {action !== 'claim' && (
        <input
          aria-label={t('reason')}
          placeholder={t('reason')}
          className="min-w-0 rounded-md border px-2 py-1"
          maxLength={300}
          disabled={submit.isPending}
          value={reason}
          onChange={(e) => {
            operation.current = null
            setReason(e.target.value)
          }}
        />
      )}
      <button
        type="button"
        className={action === 'claim' ? 'primary-button' : 'secondary-button'}
        disabled={submit.isPending || (action !== 'claim' && !reason.trim())}
        onClick={() => submit.mutate()}
      >
        {t(action)}
      </button>
    </div>
  )
}

function RuleCheck({ row, csrfToken, onDone, onError }: ActionProps) {
  const t = useTranslations('knowbots')
  const [open, setOpen] = useState(false)
  const detail = useQuery({
    queryKey: [...KEY, 'rules', row.item_id, row.revision],
    queryFn: () => assignedDetail(row),
    enabled: open,
    gcTime: 0,
    refetchInterval: 15000,
    retry: false,
  })
  const draft = detail.data?.drafts.find((d) => d.draft_id === row.target)
  const check = useMutation({
    mutationFn: () => draftAction(row.target!, 'rules-review', csrfToken),
    onSuccess: onDone,
    onError,
    retry: false,
  })
  if (!open)
    return (
      <button className="secondary-button" type="button" onClick={() => setOpen(true)}>
        {t('queue.rules')}
      </button>
    )
  if (detail.isPending) return <p>{t('loading')}</p>
  if (detail.isError || !draft) return <p role="alert">{t('queue.changed')}</p>
  return (
    <div className="w-full space-y-3 break-words">
      <p>{t('queue.reviewHint')}</p>
      <Rules draft={draft} />
      <button
        className="primary-button"
        type="button"
        disabled={check.isPending || !draft.rule_sources.length}
        onClick={() => check.mutate()}
      >
        {t('review')}
      </button>
    </div>
  )
}

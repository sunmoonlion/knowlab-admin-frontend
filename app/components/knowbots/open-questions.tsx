'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import type { Question } from '@/contracts/knowbots'
import { ApiClientError } from '@/lib/api/client'
import {
  answerQuestion,
  questionTake,
  questionToUser,
  type AnswerInput,
} from '@/lib/knowbots/client'

const FIELD = 'mt-1 w-full rounded-md border px-3 py-2 text-sm'
const KEY = ['admin', 'knowbots'] as const

// 执行许可和资料确认仅显示等待进度，普通跑法问题可以说明原因后接手。
export function OpenQuestions({
  questions,
  csrfToken,
}: {
  questions: Question[]
  csrfToken: string
}) {
  const t = useTranslations('knowbots.questions')
  const client = useQueryClient()
  const [failed, setFailed] = useState<string | null>(null)
  const [delivery, setDelivery] = useState<boolean | null>(null)
  const done = () => {
    setFailed(null)
    return client.invalidateQueries({ queryKey: KEY })
  }
  const onError = (error: unknown) =>
    setFailed(
      t('failed', { code: error instanceof ApiClientError ? error.problem.code : 'unexpected' }),
    )
  const answer = useMutation({
    mutationFn: ({ id, value }: { id: string; value: AnswerInput }) =>
      answerQuestion(id, value, csrfToken),
    onSuccess: (sent) => {
      setDelivery(sent)
      return done()
    },
    onError,
  })
  const route = useMutation({
    mutationFn: (id: string) => questionToUser(id, csrfToken),
    onSuccess: done,
    onError,
  })
  const take = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      questionTake(id, reason, csrfToken),
    onSuccess: done,
    onError,
  })

  if (questions.length === 0 && delivery === null) return null
  return (
    <section aria-label={t('title')} className="space-y-3">
      <h3 className="font-medium">
        {t('title')} · {questions.length}
      </h3>
      <p className="text-muted-foreground text-sm">{t('intro')}</p>
      {delivery !== null ? <p role="status">{t(delivery ? 'sent' : 'saved')}</p> : null}
      {failed ? (
        <p className="text-destructive text-sm" role="alert">
          {failed}
        </p>
      ) : null}
      {questions.map((q) => (
        <QuestionCard
          key={q.question_id}
          question={q}
          busy={answer.isPending || route.isPending || take.isPending}
          onAnswer={(value) => answer.mutate({ id: q.question_id, value })}
          onToUser={() => route.mutate(q.question_id)}
          onTake={(reason) => take.mutate({ id: q.question_id, reason })}
        />
      ))}
    </section>
  )
}

type CardProps = {
  question: Question
  busy: boolean
  onAnswer: (value: AnswerInput) => void
  onToUser: () => void
  onTake: (reason: string) => void
}

function QuestionCard({ question: q, busy, onAnswer, onToUser, onTake }: CardProps) {
  const t = useTranslations('knowbots.questions')
  const [text, setText] = useState('')
  const [reason, setReason] = useState('')
  return (
    <article className="rounded-xl border border-amber-300 p-4 text-sm">
      <p className="text-muted-foreground">
        {t(`kind.${q.kind}`)} · {q.title} · {t('where', { case: q.case_id, label: q.label })}
      </p>
      {q.kind === 'tool_approval' ? (
        <p className="mt-1">{t('authorPermission')}</p>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-wrap">{q.text}</p>
          {q.last_error ? <p className="text-destructive">{q.last_error}</p> : null}
          {q.awaiting_delivery ? (
            <p>{t('pending')}</p>
          ) : q.kind === 'data' ? (
            <p>{t('withUser')}</p>
          ) : q.route === 'user' ? (
            <div className="mt-2 space-y-2">
              <p className="text-muted-foreground">{t('withUser')}</p>
              <label className="block">
                {t('takeReason')}
                <input
                  className={FIELD}
                  maxLength={200}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="secondary-button"
                disabled={busy || !reason.trim()}
                onClick={() => onTake(reason.trim())}
              >
                {t('take')}
              </button>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              {q.route_reason ? (
                <p className="text-muted-foreground">{t('taken', { reason: q.route_reason })}</p>
              ) : null}
              {q.options.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {q.options.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => onAnswer({ option_id: o.id })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {q.allow_free_text ? (
                <label className="block">
                  {t('ownWords')}
                  <textarea
                    className={FIELD}
                    rows={2}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
              ) : null}
              <div className="flex gap-2">
                {q.allow_free_text ? (
                  <button
                    type="button"
                    className="primary-button"
                    disabled={busy || !text.trim()}
                    onClick={() => onAnswer({ text: text.trim() })}
                  >
                    {t('answer')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={onToUser}
                >
                  {t('toUser')}
                </button>
              </div>
              <p className="text-muted-foreground text-xs">{t('judgementHint')}</p>
            </div>
          )}
        </>
      )}
    </article>
  )
}

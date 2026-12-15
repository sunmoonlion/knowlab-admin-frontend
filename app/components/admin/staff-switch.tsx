'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { LogoutButton } from '@/components/auth/logout-button'
import policy from '@/lib/staff-policy.json'
import type { BrowserSession } from '@/contracts/auth'

const endpoint = '/api/auth/admin/staff'
const channelName = policy.app + '-staff'
const role = z.string().refine((value) => Object.hasOwn(policy.roles, value))
const choices = z.object({
  assigned: z.array(role),
  current: role.nullable(),
  version: z.literal(policy.version),
  csrf_token: z.string(),
})
const Switch = createContext<ReactNode>(null)

export function StaffSwitch() {
  return useContext(Switch)
}

export function StaffGate({
  locale,
  session,
  children,
}: {
  locale: string
  session: BrowserSession
  children: ReactNode
}) {
  const [jobs, setJobs] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  const zh = locale.startsWith('zh')
  const current = session.user.roles[0] ?? null
  const token = session.csrf_token
  const home = '/' + locale + '/dashboard'
  useEffect(() => {
    let active = true
    let seq = 0
    function reset() {
      active = false
      setJobs(null)
      window.location.replace(home)
    }
    async function check() {
      if (!active || document.hidden) return
      const request = ++seq
      try {
        const res = await fetch(endpoint, {
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        })
        if (!active || request !== seq) return
        if (res.status === 401) {
          window.location.replace('/' + locale + '/login')
          return
        }
        if (!res.ok) throw Error()
        const state = choices.parse(await res.json())
        if (!active || request !== seq) return
        if (state.csrf_token !== token || state.current !== current) {
          reset()
          return
        }
        setJobs(state.assigned)
      } catch {
        if (active && request === seq) {
          active = false
          setFailed(true)
        }
      }
    }
    const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName) : null
    if (bus) bus.onmessage = reset
    const timer = setInterval(check, 30000)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    void check()
    return () => {
      active = false
      bus?.close()
      clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [token, current, home, locale])
  async function select(job: string) {
    if (!job || pending || job === current) return
    setPending(true)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ role: job, version: policy.version }),
        signal: AbortSignal.timeout(10000),
      })
      if (res.status !== 204) throw Error()
      if (typeof BroadcastChannel === 'function') {
        const bus = new BroadcastChannel(channelName)
        bus.postMessage('changed')
        bus.close()
      }
      window.location.replace(home)
    } catch {
      setFailed(true)
    }
  }
  const logout = (
    <LogoutButton
      locale={locale}
      csrfToken={token}
      label={zh ? '退出' : 'Sign out'}
      errorLabel={zh ? '退出失败' : 'Sign out failed'}
    />
  )
  if (failed)
    return (
      <main className="mx-auto mt-16 max-w-md space-y-4 p-6" role="alert">
        {zh ? '无法确认当前岗位，请重新核对。' : 'Cannot verify current assignment.'}
        <button className="secondary-button" onClick={() => window.location.replace(home)}>
          {zh ? '重新核对' : 'Check again'}
        </button>
        {logout}
      </main>
    )
  if (!jobs || pending)
    return (
      <p className="p-6 text-sm" role="status">
        {zh ? '正在核对岗位…' : 'Verifying assignment…'}
      </p>
    )
  const picker = (
    <label className="flex min-w-0 items-center gap-2 text-sm">
      <span className={current ? 'sr-only lg:not-sr-only' : ''}>
        {zh ? '当前岗位' : 'Current assignment'}
      </span>
      <select
        className="bg-background min-h-10 max-w-[44vw] min-w-0 rounded-md border px-2"
        value={current ?? ''}
        onChange={(event) => void select(event.target.value)}
      >
        {!current && (
          <option value="" disabled>
            {zh ? '请选择岗位' : 'Choose assignment'}
          </option>
        )}
        {jobs.map((job) => (
          <option key={job} value={job}>
            {zh ? policy.roles[job as keyof typeof policy.roles] : job}
          </option>
        ))}
      </select>
    </label>
  )
  if (!current)
    return (
      <main className="bg-card mx-auto mt-16 max-w-md space-y-5 rounded-xl border p-6 shadow-sm">
        <h1 className="text-xl font-semibold">{zh ? '经办岗位' : 'Staff assignment'}</h1>
        <p className="text-muted-foreground text-sm break-all">
          {session.user.display_name ?? session.user.actor_id}
        </p>
        {jobs.length ? (
          picker
        ) : (
          <p>
            {zh
              ? '暂无可办业务，请联系岗位管理员。'
              : 'No assignments. Contact your administrator.'}
          </p>
        )}
        {logout}
      </main>
    )
  return <Switch.Provider value={picker}>{children}</Switch.Provider>
}

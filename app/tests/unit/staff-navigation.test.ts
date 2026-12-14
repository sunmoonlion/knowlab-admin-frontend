import { expect, it } from 'vitest'
import { filterNavigationByRoles } from '@/lib/navigation'
import policy from '@/lib/staff-policy.json'

it('shows exactly the assigned business pages, including after revocation', () => {
  for (const role of [...Object.keys(policy.roles), 'another.manager']) {
    const visible = filterNavigationByRoles([role]).map((item) => item.key)
    for (const [page, jobs] of Object.entries(policy.pages)) {
      expect(visible.includes(page)).toBe(jobs.includes(role))
    }
  }
})

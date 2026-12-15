import policy from './staff-policy.json'

export function rolesForPage(page: keyof typeof policy.pages): readonly string[] {
  return policy.pages[page]
}

export function canPerform(roles: readonly string[], action: keyof typeof policy.actions) {
  const allowed: readonly string[] = policy.actions[action]
  return roles.length === 1 && allowed.includes(roles[0])
}

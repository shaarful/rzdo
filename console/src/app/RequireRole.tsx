import type { ReactNode } from 'react'

import { type Role, hasRole, signInUrl, useMe } from '../features/auth/useMe.ts'

/** Shows the page only to users with this role (or a higher one). The API checks again. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { data: me, isPending } = useMe()

  if (isPending) return <p className="muted">Loading…</p>
  if (!me?.authenticated) {
    // Sign-in is Django's page; it sends the user back here afterwards.
    window.location.assign(signInUrl())
    return null
  }
  if (!hasRole(me, role)) return <p>You do not have access to this page.</p>
  return children
}

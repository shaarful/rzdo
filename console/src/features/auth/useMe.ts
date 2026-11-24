import { useQuery } from '@tanstack/react-query'

import { api } from '../../api/client.ts'
import type { components } from '../../api/schema'

// Generated from the engine's OpenAPI schema: npm run gen:api (see README).
export type Me = components['schemas']['Me']
export type Role = components['schemas']['RoleEnum']

// Highest first, as in engine/accounts/roles.py.
const ROLES: Role[] = ['Admin', 'Moderator', 'User']

/** Who is signed in, from GET /api/v1/me/. */
export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me/') })
}

export function hasRole(me: Me | undefined, role: Role): boolean {
  if (!me?.role) return false
  return ROLES.indexOf(me.role) <= ROLES.indexOf(role)
}

/** Django's sign-in page (allauth), returning to the current page afterwards. */
export function signInUrl(next = window.location.pathname): string {
  return `/accounts/login/?next=${encodeURIComponent(next)}`
}

export function signOutUrl(): string {
  return '/accounts/logout/'
}

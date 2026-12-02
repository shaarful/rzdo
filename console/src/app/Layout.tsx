import { NavLink, Outlet } from 'react-router'

import { hasRole, signInUrl, signOutUrl, useMe } from '../features/auth/useMe.ts'
import { useModerationSummary } from '../features/moderation/api.ts'

export function Layout() {
  const { data: me } = useMe()
  const isModerator = hasRole(me, 'Moderator')
  // FR-16 in-app notification: the number of events waiting, refreshed every 30 seconds.
  const { data: summary } = useModerationSummary(isModerator)
  const waiting = summary ? summary.pending + summary.escalated : 0

  return (
    <div className="shell">
      <header className="topbar">
        <span className="brand">RZDO-EWS</span>
        <nav>
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          {isModerator && (
            <NavLink to="/moderation">
              Moderation
              {waiting > 0 && (
                <span className="badge" title={`${waiting} events waiting for review`}>
                  {waiting}
                </span>
              )}
            </NavLink>
          )}
          {hasRole(me, 'Admin') && <a href="/admin/">Admin</a>}
        </nav>
        <div className="account">
          {me?.authenticated ? (
            <>
              <span>{me.name}</span>
              <a href={signOutUrl()}>Sign out</a>
            </>
          ) : (
            <a href={signInUrl()}>Sign in</a>
          )}
        </div>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  )
}

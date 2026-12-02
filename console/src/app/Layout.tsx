import { Link, NavLink, Outlet } from 'react-router'

import { hasRole, signInUrl, signOutUrl, useMe } from '../features/auth/useMe.ts'
import { HelpWidget } from '../features/cms/HelpWidget.tsx'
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
        <Link to="/" className="brand">
          RZDO-EWS
        </Link>
        <nav>
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/reports">Reports</NavLink>
          <NavLink to="/newsletters">Newsletters</NavLink>
          <NavLink to="/news">News</NavLink>
          <NavLink to="/help">Help</NavLink>
          {isModerator && (
            <NavLink to="/moderation" end>
              Moderation
              {waiting > 0 && (
                <span className="badge" title={`${waiting} events waiting for review`}>
                  {waiting}
                </span>
              )}
            </NavLink>
          )}
          {isModerator && <NavLink to="/moderation/newsletters">Write newsletter</NavLink>}
          {hasRole(me, 'Admin') && <a href="/admin/">Admin</a>}
        </nav>
        <div className="account">
          {me?.authenticated ? (
            <>
              <NavLink to="/account">{me.name}</NavLink>
              <a href={signOutUrl()}>Sign out</a>
            </>
          ) : (
            <>
              <NavLink to="/account">Email alerts</NavLink>
              <a href={signInUrl()}>Sign in</a>
            </>
          )}
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <HelpWidget />
    </div>
  )
}

import { NavLink, Outlet } from 'react-router'

import { hasRole, signInUrl, signOutUrl, useMe } from '../features/auth/useMe.ts'

export function Layout() {
  const { data: me } = useMe()

  return (
    <div className="shell">
      <header className="topbar">
        <span className="brand">RZDO-EWS</span>
        <nav>
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          {hasRole(me, 'Moderator') && <NavLink to="/moderation">Moderation</NavLink>}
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

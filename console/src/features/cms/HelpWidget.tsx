import { useState } from 'react'
import { Link, useLocation } from 'react-router'

import { useHelp, useHelpList } from './api.ts'

/** The contextual help button on every page: articles chosen for the current page (§3.7). */
export function HelpWidget() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState<string | null>(null)
  const { data } = useHelpList({ page: pathname }, open)

  return (
    <div className="help-widget">
      {open && (
        <div className="help-panel" role="dialog" aria-label="Help for this page">
          <div className="help-panel-head">
            <strong>{reading ? <button type="button" className="link-button" onClick={() => setReading(null)}>← Help</button> : 'Help for this page'}</strong>
            <button type="button" className="close" aria-label="Close help" onClick={() => setOpen(false)}>
              ×
            </button>
          </div>
          {reading ? (
            <HelpBody slug={reading} />
          ) : (
            <>
              {data && data.length === 0 && <p className="muted small">No help written for this page yet.</p>}
              <ul className="plain-list">
                {data?.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="link-button" onClick={() => setReading(item.slug)}>
                      {item.title}
                    </button>
                  </li>
                ))}
              </ul>
              <Link to="/help" onClick={() => setOpen(false)}>
                Open the help centre
              </Link>
            </>
          )}
        </div>
      )}
      <button
        type="button"
        className="help-button"
        aria-expanded={open}
        aria-label="Help"
        title="Help for this page"
        onClick={() => setOpen(!open)}
      >
        ?
      </button>
    </div>
  )
}

function HelpBody({ slug }: { slug: string }) {
  const { data } = useHelp(slug)
  if (!data) return <p className="muted">Loading…</p>
  return (
    <div className="help-body">
      <h3>{data.title}</h3>
      <div className="prose small" dangerouslySetInnerHTML={{ __html: data.body_html }} />
      <Link to={`/help/${slug}`}>Open in the help centre</Link>
    </div>
  )
}

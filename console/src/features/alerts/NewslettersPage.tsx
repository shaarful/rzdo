import { Link, useParams } from 'react-router'

import { formatDate } from '../../shared/format.ts'
import { useNewsletter, useNewsletterArchive } from './api.ts'

/** The archive of sent newsletters (FR-21), and the "read online" page of each. */
export function NewslettersPage() {
  const { data, isPending } = useNewsletterArchive()
  return (
    <section className="narrow">
      <h1>Newsletters</h1>
      <p className="muted">
        Periodic situation summaries. <Link to="/account">Subscribe by email</Link>.
      </p>
      {isPending && <p className="muted">Loading…</p>}
      {data && data.results.length === 0 && <p className="empty">No newsletters yet.</p>}
      <ul className="plain-list">
        {data?.results.map((item) => (
          <li key={item.id}>
            <Link to={`/newsletters/${item.id}`}>{item.title}</Link>
            <div className="muted small">Sent {formatDate(item.sent_at)}</div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function NewsletterPage() {
  const id = Number(useParams().id)
  const { data, error, isPending } = useNewsletter(id)
  if (isPending) return <p className="muted">Loading…</p>
  if (error) return <p className="error">This newsletter is not available.</p>
  return (
    <article className="narrow">
      <Link to="/newsletters" className="back">
        ← Newsletters
      </Link>
      <h1>{data.title}</h1>
      {/* Built on the server: Django-escaped template plus sanitised Markdown. */}
      <div className="panel" dangerouslySetInnerHTML={{ __html: data.html }} />
    </article>
  )
}

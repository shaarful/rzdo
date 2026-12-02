import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { formatDate } from '../../shared/format.ts'
import { useNews, useNewsList } from './api.ts'

export function NewsListPage() {
  const [archived, setArchived] = useState(false)
  const { data, isPending } = useNewsList(archived)
  return (
    <section className="narrow">
      <h1>News and updates</h1>
      <nav className="tabs">
        <button type="button" className={archived ? 'tab' : 'tab active'} onClick={() => setArchived(false)}>
          Current
        </button>
        <button type="button" className={archived ? 'tab active' : 'tab'} onClick={() => setArchived(true)}>
          Archive
        </button>
      </nav>
      {isPending && <p className="muted">Loading…</p>}
      {data && data.results.length === 0 && <p className="empty">Nothing here yet.</p>}
      <ul className="plain-list">
        {data?.results.map((item) => (
          <li key={item.id}>
            <span className={`news-kind ${item.kind}`}>{item.kind === 'status' ? 'System status' : 'News'}</span>{' '}
            <Link to={`/news/${item.slug}`}>{item.title}</Link>
            <div className="muted small">{formatDate(item.published_at)}</div>
            {item.summary && <div>{item.summary}</div>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function NewsPage() {
  const slug = useParams().slug ?? ''
  const { data, isPending, error } = useNews(slug)
  if (isPending) return <p className="muted">Loading…</p>
  if (error) return <p className="error">This article is not available.</p>
  return (
    <article className="narrow">
      <Link to="/news" className="back">
        ← News
      </Link>
      <h1>{data.title}</h1>
      <p className="muted small">
        {data.status === 'archived' && 'Archived · '}
        {formatDate(data.published_at)}
      </p>
      {data.image_url && <img src={data.image_url} alt={data.image_alt} className="news-image" />}
      {/* Markdown rendered and sanitised by the engine. */}
      <div className="prose" dangerouslySetInnerHTML={{ __html: data.body_html }} />
    </article>
  )
}

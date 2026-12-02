import { Link } from 'react-router'

import { formatDate } from '../../shared/format.ts'
import { useNewsList } from './api.ts'

/** News and status updates on the dashboard landing page (SRS §3.7). */
export function LatestNews() {
  const { data } = useNewsList()
  const items = data?.results.slice(0, 3) ?? []
  if (items.length === 0) return null
  return (
    <div className="news-strip">
      {items.map((item) => (
        <Link key={item.id} to={`/news/${item.slug}`} className={`news-card ${item.kind}`}>
          <span className="news-kind">{item.kind === 'status' ? 'System status' : 'News'}</span>
          <strong>{item.title}</strong>
          {item.summary && <span className="small">{item.summary}</span>}
          <span className="muted small">{formatDate(item.published_at)}</span>
        </Link>
      ))}
      <Link to="/news" className="small news-all">
        All news →
      </Link>
    </div>
  )
}

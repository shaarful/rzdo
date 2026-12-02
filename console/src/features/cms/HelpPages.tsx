import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { CATEGORY_LABELS, type HelpItem, useHelp, useHelpList } from './api.ts'

/** The in-app help centre: searchable FAQ, guides and tutorials (SRS §3.7). */
export function HelpCentrePage() {
  const [search, setSearch] = useState('')
  const { data } = useHelpList({ q: search.trim() || undefined })
  const groups = new Map<string, HelpItem[]>()
  for (const item of data ?? []) groups.set(item.category, [...(groups.get(item.category) ?? []), item])

  return (
    <section className="narrow">
      <h1>Help centre</h1>
      <input
        type="search"
        className="help-search"
        placeholder="Search the help centre"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="Search the help centre"
      />
      {data && data.length === 0 && <p className="empty">Nothing found. Try other words.</p>}
      {[...groups.entries()].map(([category, items]) => (
        <div key={category}>
          <h2>{CATEGORY_LABELS[category] ?? category}</h2>
          <ul className="plain-list">
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/help/${item.slug}`}>{item.title}</Link>
                {item.video_url && <span className="muted small"> · video</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

function videoEmbed(url: string): string | null {
  const youtube = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/)
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`
  const vimeo = url.match(/vimeo\.com\/(\d+)/)
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`
  return null
}

export function HelpArticlePage() {
  const slug = useParams().slug ?? ''
  const { data, isPending, error } = useHelp(slug)
  if (isPending) return <p className="muted">Loading…</p>
  if (error) return <p className="error">This help article is not available.</p>
  const embed = data.video_url ? videoEmbed(data.video_url) : null
  return (
    <article className="narrow">
      <Link to="/help" className="back">
        ← Help centre
      </Link>
      <h1>{data.title}</h1>
      {embed && (
        <iframe
          className="video"
          src={embed}
          title={data.title}
          allow="accelerometer; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      )}
      {data.video_url && !embed && (
        <video className="video" src={data.video_url} controls>
          <a href={data.video_url}>Watch the video</a>
        </video>
      )}
      <div className="prose" dangerouslySetInnerHTML={{ __html: data.body_html }} />
    </article>
  )
}

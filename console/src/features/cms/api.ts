import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api, query } from '../../api/client.ts'
import type { components } from '../../api/schema'

type Schemas = components['schemas']
export type NewsItem = Schemas['NewsList']
export type News = Schemas['News']
export type HelpItem = Schemas['HelpList']
export type Help = Schemas['Help']
type NewsPage = Schemas['PaginatedNewsListList']

export function useNewsList(archived = false) {
  return useQuery({
    queryKey: ['cms', 'news', archived],
    queryFn: () => api<NewsPage>(`/cms/news/${query({ archived: archived ? '1' : undefined })}`),
  })
}

export function useNews(slug: string) {
  return useQuery({ queryKey: ['cms', 'news', slug], queryFn: () => api<News>(`/cms/news/${slug}/`) })
}

export function useHelpList(params: { q?: string; category?: string; page?: string }, enabled = true) {
  return useQuery({
    queryKey: ['cms', 'help', params],
    queryFn: () => api<HelpItem[]>(`/cms/help/${query(params)}`),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useHelp(slug: string) {
  return useQuery({ queryKey: ['cms', 'help', slug], queryFn: () => api<Help>(`/cms/help/${slug}/`) })
}

export const CATEGORY_LABELS: Record<string, string> = {
  faq: 'Frequently asked questions',
  guide: 'Guides',
  tutorial: 'Tutorials',
}

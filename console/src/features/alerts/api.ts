import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, send } from '../../api/client.ts'
import type { components } from '../../api/schema'

type Schemas = components['schemas']
export type Subscription = Schemas['Subscription']
export type Newsletter = Schemas['Newsletter']
export type NewsletterListItem = Schemas['NewsletterList']
export type NewsletterDraft = Schemas['NewsletterDraft']
type Page<T> = { count: number; next?: string | null; previous?: string | null; results: T[] }

export function useSubscription(enabled: boolean) {
  return useQuery({
    queryKey: ['alerts', 'subscription'],
    queryFn: () => api<Subscription>('/alerts/subscription/'),
    enabled,
  })
}

export function useSaveSubscription() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Partial<Subscription>) => send<Subscription>('PATCH', '/alerts/subscription/', body),
    onSuccess: (data) => client.setQueryData(['alerts', 'subscription'], data),
  })
}

export function unsubscribe(token: string, list: string) {
  return send<{ email: string }>('POST', '/alerts/unsubscribe/', { token, list })
}

export function useNewsletterArchive() {
  return useQuery({
    queryKey: ['alerts', 'newsletters'],
    queryFn: () => api<Page<NewsletterListItem>>('/alerts/newsletters/'),
  })
}

export function useNewsletter(id: number) {
  return useQuery({
    queryKey: ['alerts', 'newsletter', id],
    queryFn: () => api<Newsletter>(`/alerts/newsletters/${id}/`),
  })
}

// --- Moderators ---

const MANAGE = '/alerts/newsletters/manage'

export function useDrafts() {
  return useQuery({
    queryKey: ['alerts', 'manage'],
    queryFn: () => api<Page<NewsletterDraft>>(`${MANAGE}/`),
  })
}

export function useDraft(id: number) {
  return useQuery({
    queryKey: ['alerts', 'manage', id],
    queryFn: () => api<NewsletterDraft>(`${MANAGE}/${id}/`),
  })
}

export function usePreview(id: number, version: string) {
  return useQuery({
    queryKey: ['alerts', 'manage', id, 'preview', version],
    queryFn: () => api<{ html: string }>(`${MANAGE}/${id}/preview/`),
  })
}

export function useCreateDraft() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Partial<NewsletterDraft>) => send<NewsletterDraft>('POST', `${MANAGE}/`, body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['alerts'] }),
  })
}

export function useUpdateDraft(id: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Partial<NewsletterDraft>) => send<NewsletterDraft>('PATCH', `${MANAGE}/${id}/`, body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['alerts'] }),
  })
}

export function useSendNewsletter(id: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => send<NewsletterDraft>('POST', `${MANAGE}/${id}/send/`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['alerts'] }),
  })
}

export function useDeleteDraft() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => send<void>('DELETE', `${MANAGE}/${id}/`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['alerts'] }),
  })
}

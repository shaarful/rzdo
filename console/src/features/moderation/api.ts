import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, query, send } from '../../api/client.ts'
import type { components } from '../../api/schema'

type Schemas = components['schemas']
export type EventListItem = Schemas['EventList']
export type EventPage = Schemas['PaginatedEventListList']
export type EventDetail = Schemas['EventDetail']
export type EventFields = Schemas['EventDetailFields']
export type EventEdit = Schemas['PatchedEventEdit']
export type Duplicate = Schemas['Duplicate']
export type AuditEntry = Schemas['AuditEntry']
export type ModerationSummary = Schemas['ModerationSummary']
export type EventStatus = Schemas['EventStatusEnum']
export type EditableField = Schemas['TakeFieldsEnum']

export type Tab = 'pending' | 'escalated' | 'flagged' | 'all'

export interface QueueFilters {
  tab: Tab
  page?: number
  flag?: string
  disease?: string
  country?: string
  date_from?: string
  date_to?: string
  q?: string
  ordering?: string
}

/** The filters live in the URL, so the review page can return to the same view. */
export function filtersFrom(params: URLSearchParams): QueueFilters {
  const value = (key: string) => params.get(key) ?? undefined
  return {
    tab: (value('tab') as Tab) ?? 'pending',
    page: Number(value('page') ?? 1),
    flag: value('flag'),
    disease: value('disease'),
    country: value('country'),
    date_from: value('date_from'),
    date_to: value('date_to'),
    q: value('q'),
    ordering: value('ordering') ?? 'newest',
  }
}

const BASE = '/moderation'

/** Counts for the tabs and the badge (FR-16): polled every 30 seconds. */
export function useModerationSummary(enabled = true) {
  return useQuery({
    queryKey: ['moderation', 'summary'],
    queryFn: () => api<ModerationSummary>(`${BASE}/summary/`),
    refetchInterval: 30_000,
    enabled,
  })
}

export function useQueue(filters: QueueFilters) {
  return useQuery({
    queryKey: ['moderation', 'queue', filters],
    queryFn: () => api<EventPage>(`${BASE}/events/${query({ ...filters })}`),
    placeholderData: keepPreviousData,
  })
}

export function useEvent(id: number) {
  return useQuery({
    queryKey: ['moderation', 'event', id],
    queryFn: () => api<EventDetail>(`${BASE}/events/${id}/`),
  })
}

export function useAudit(id: number) {
  return useQuery({
    queryKey: ['moderation', 'audit', id],
    queryFn: () => api<AuditEntry[]>(`${BASE}/events/${id}/audit/`),
  })
}

export function useDiseaseNames() {
  return useQuery({
    queryKey: ['moderation', 'diseases'],
    queryFn: () => api<string[]>(`${BASE}/diseases/`),
    staleTime: 5 * 60_000,
  })
}

export function nextInQueue(id: number, filters: QueueFilters): Promise<{ id: number | null }> {
  return api(`${BASE}/events/${id}/next/${query({ ...filters, page: undefined })}`)
}

/** Every action returns the event as it now stands; the queue and counts are refreshed. */
function useEventAction<Body>(request: (body: Body) => Promise<EventDetail>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: (event) => {
      client.setQueryData(['moderation', 'event', event.id], event)
      void client.invalidateQueries({ queryKey: ['moderation'] })
    },
  })
}

export function useEditEvent(id: number) {
  return useEventAction((body: EventEdit) => send<EventDetail>('PATCH', `${BASE}/events/${id}/`, body))
}

export type Decision = 'approve' | 'reject' | 'escalate' | 'reopen'

export function useDecide(id: number) {
  return useEventAction(
    ({ decision, version, text }: { decision: Decision; version: number; text: string }) =>
      send<EventDetail>(
        'POST',
        `${BASE}/events/${id}/${decision}/`,
        decision === 'reject' ? { version, reason: text } : { version, note: text },
      ),
  )
}

export interface MergeRequest {
  /** The event that is merged away. */
  id: number
  /** The event that is kept. */
  into: number
  version: number
  take_fields: EditableField[]
  note: string
}

export function useMerge() {
  return useEventAction(({ id, ...body }: MergeRequest) =>
    send<EventDetail>('POST', `${BASE}/events/${id}/merge/`, body),
  )
}

export function useDismissDuplicate() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, note }: { id: number; note: string }) =>
      send<void>('POST', `${BASE}/duplicates/${id}/dismiss/`, { note }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['moderation'] }),
  })
}

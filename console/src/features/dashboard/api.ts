import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api } from '../../api/client.ts'
import type { components } from '../../api/schema'

type Schemas = components['schemas']
export type PublicEvent = Schemas['PublicEvent']
export type EventPage = Schemas['PaginatedPublicEventList']
export type Summary = Schemas['DashboardSummary']
export type EpiCurve = Schemas['EpiCurve']
export type MapPoint = Schemas['MapPoint']
export type FilterOptions = Schemas['FilterOptions']

/** The FR-13 filters. Lists are "any of"; empty means everything. */
export interface DashboardFilters {
  disease: string[]
  host: string[]
  country: string[]
  district: string[]
  location_type: string[]
  source_type: string[]
  date_from: string
  date_to: string
  q: string
}

export const LIST_FILTERS = ['disease', 'host', 'country', 'district', 'location_type', 'source_type'] as const
type ListFilter = (typeof LIST_FILTERS)[number]

export function filtersFrom(params: URLSearchParams): DashboardFilters {
  const list = (name: ListFilter) => params.getAll(name).filter(Boolean)
  return {
    disease: list('disease'),
    host: list('host'),
    country: list('country'),
    district: list('district'),
    location_type: list('location_type'),
    source_type: list('source_type'),
    date_from: params.get('date_from') ?? '',
    date_to: params.get('date_to') ?? '',
    q: params.get('q') ?? '',
  }
}

/** Query string for the API (repeated parameters for lists). */
export function filterQuery(filters: DashboardFilters, extra: Record<string, string> = {}): string {
  const search = new URLSearchParams()
  for (const name of LIST_FILTERS) for (const value of filters[name]) search.append(name, value)
  for (const name of ['date_from', 'date_to', 'q'] as const) if (filters[name]) search.set(name, filters[name])
  for (const [key, value] of Object.entries(extra)) if (value) search.set(key, value)
  const text = search.toString()
  return text ? `?${text}` : ''
}

const BASE = '/analytics'

export function useFilterOptions() {
  return useQuery({
    queryKey: ['analytics', 'options'],
    queryFn: () => api<FilterOptions>(`${BASE}/options/`),
    staleTime: 5 * 60_000,
  })
}

export function useSummary(filters: DashboardFilters) {
  return useQuery({
    queryKey: ['analytics', 'summary', filters],
    queryFn: () => api<Summary>(`${BASE}/summary/${filterQuery(filters)}`),
    placeholderData: keepPreviousData,
  })
}

export function useEpiCurve(filters: DashboardFilters, interval: string) {
  return useQuery({
    queryKey: ['analytics', 'epicurve', filters, interval],
    queryFn: () => api<EpiCurve>(`${BASE}/epicurve/${filterQuery(filters, { interval })}`),
    placeholderData: keepPreviousData,
  })
}

export function useMapPoints(filters: DashboardFilters) {
  return useQuery({
    queryKey: ['analytics', 'map', filters],
    queryFn: () => api<MapPoint[]>(`${BASE}/map/${filterQuery(filters)}`),
    placeholderData: keepPreviousData,
  })
}

export function useEvents(filters: DashboardFilters, page: number, ordering: string) {
  return useQuery({
    queryKey: ['analytics', 'events', filters, page, ordering],
    queryFn: () => api<EventPage>(`${BASE}/events/${filterQuery(filters, { page: String(page), ordering })}`),
    placeholderData: keepPreviousData,
  })
}

/** Download links (FR-14); the browser fetches them directly. */
export function exportUrl(filters: DashboardFilters, format: 'csv' | 'json'): string {
  return `/api/v1${BASE}/export.${format}${filterQuery(filters)}`
}

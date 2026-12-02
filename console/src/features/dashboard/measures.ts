/** What the epi curve counts. */
export type Measure = 'events' | 'confirmed' | 'suspected' | 'deaths'

export const MEASURES: { id: Measure; label: string }[] = [
  { id: 'events', label: 'Events' },
  { id: 'confirmed', label: 'Confirmed cases' },
  { id: 'suspected', label: 'Suspected cases' },
  { id: 'deaths', label: 'Deaths' },
]

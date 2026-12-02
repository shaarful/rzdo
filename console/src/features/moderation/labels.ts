import type { EditableField, EventStatus } from './api.ts'

export const STATUS_LABELS: Record<EventStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  escalated: 'Escalated',
  merged: 'Merged',
  withdrawn: 'Withdrawn',
}

export const FLAG_LABELS: Record<string, string> = {
  possible_duplicate: 'Possible duplicate',
  unknown_disease: 'Unknown disease',
  no_location: 'No location',
  no_date: 'No date',
  large_numbers: 'Large numbers',
  source_updated: 'Article updated',
  snippet_only: 'Snippet only',
}

export const FLAG_HELP: Record<string, string> = {
  possible_duplicate: 'Another event may describe the same outbreak. See Possible duplicates below.',
  unknown_disease: 'The disease the LLM found is not in the disease list. Pick one before approving.',
  no_location: 'No country, or nothing more precise than the country.',
  no_date: 'Neither an event date nor a publication date.',
  large_numbers: 'Case or death counts are unusually high. Check them against the article.',
  source_updated: 'The article was extracted again after this event was reviewed. Compare the two.',
  snippet_only: 'Only the EIOS snippet was available, not the full article.',
}

export const FIELD_LABELS: Record<EditableField, string> = {
  disease: 'Disease',
  host: 'Host',
  affected_population_size: 'Affected population',
  country: 'Country',
  division: 'Division / province',
  district: 'District',
  village: 'Village',
  latitude: 'Latitude',
  longitude: 'Longitude',
  location_type: 'Location type',
  event_date: 'Event date',
  publication_date: 'Publication date',
  confirmed_case_count: 'Confirmed cases',
  suspected_case_count: 'Suspected cases',
  fatality_count: 'Deaths',
  response_action: 'Response action',
  responding_authority: 'Responding authority',
  summary: 'Summary',
}

/** The keys of the LLM's FR-09 record, for each editable field. */
export const RECORD_KEYS: Partial<Record<EditableField, string>> = { disease: 'disease_name' }

export const LOCATION_TYPES = [
  ['', '—'],
  ['community', 'Community'],
  ['farm', 'Farm'],
  ['market', 'Market'],
  ['slaughterhouse', 'Slaughterhouse'],
  ['wildlife_habitat', 'Wildlife habitat'],
] as const
